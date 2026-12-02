package main

import (
	"bufio"
	"fmt"
	"log"
	"math"
	"os"
	"path/filepath"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"

	"golang.org/x/sys/unix"
)

const (
	sensorMuestrasMax      = 5
	sensorConfirmaciones   = 2
	sensorFueraRangoCM     = 400.0
	sensorDistanciaMaxCM   = 10000.0
	sensorStaleMs          = 5000
	sensorLoopEspera       = 3 * time.Second
	sensorReintentoEspera  = 2 * time.Second
	sensorDesconocidoCM    = 9999.0
)

type lecturaPuerto struct {
	Puerto        string
	Dispositivo   string
	DistanciaCM   float64
	DistanciaRaw  float64
	Presente      bool
	PresenteRaw   bool
	confirmaciones int
	muestras      []float64
	UltimaLectura time.Time
	Error         string
}

// SensorUltrasonico lee distancia (cm) desde Arduino/ESP32 por serial (HC-SR04, etc.).
// Auto-detecta puertos ttyUSB*/ttyACM* (CH340, ESP32, Arduino) y expone presencia por cercanía.
// Aplica filtrado por mediana, histéresis y confirmaciones para reducir falsos positivos.
type SensorUltrasonico struct {
	mu           sync.RWMutex
	puertoCfg    string
	baud         int
	umbralCM     float64
	histeresisCM float64
	staleMs      int64
	lecturas     map[string]*lecturaPuerto
	activos      map[string]bool
	detener      chan struct{}
}

type EstadoSensorUltrasonico struct {
	OK            bool    `json:"ok"`
	Habilitado    bool    `json:"habilitado"`
	Presente      bool    `json:"presente"`
	DistanciaCM   float64 `json:"distancia_cm,omitempty"`
	DistanciaRaw  float64 `json:"distancia_raw_cm,omitempty"`
	UmbralCM      float64 `json:"umbral_cm"`
	HisteresisCM  float64 `json:"histeresis_cm"`
	Dispositivo   string  `json:"dispositivo,omitempty"`
	Puerto        string  `json:"puerto,omitempty"`
	EdadMs        int64   `json:"edad_ms"`
	UltimaLectura string  `json:"ultima_lectura,omitempty"`
	Muestras      int     `json:"muestras,omitempty"`
	DentroRango   bool    `json:"dentro_rango"`
	Error         string  `json:"error,omitempty"`
}

func NuevoSensorUltrasonico() *SensorUltrasonico {
	baud := 9600
	if v := strings.TrimSpace(variable("TOTEM_SENSOR_BAUD", "9600")); v != "" {
		if n, err := strconv.Atoi(v); err == nil && n > 0 {
			baud = n
		}
	}
	umbral := 120.0
	if v := strings.TrimSpace(variable("TOTEM_SENSOR_UMBRAL_CM", "120")); v != "" {
		if n, err := strconv.ParseFloat(v, 64); err == nil && n > 0 {
			umbral = n
		}
	}
	histeresis := math.Max(5, math.Min(30, umbral*0.15))
	if v := strings.TrimSpace(variable("TOTEM_SENSOR_HISTERESIS_CM", "")); v != "" {
		if n, err := strconv.ParseFloat(v, 64); err == nil && n >= 0 {
			histeresis = n
		}
	}
	s := &SensorUltrasonico{
		puertoCfg:    strings.TrimSpace(variable("TOTEM_SENSOR_PORT", "")),
		baud:         baud,
		umbralCM:     umbral,
		histeresisCM: histeresis,
		staleMs:      sensorStaleMs,
		lecturas:     map[string]*lecturaPuerto{},
		activos:      map[string]bool{},
		detener:      make(chan struct{}),
	}
	go s.loop()
	return s
}

func (s *SensorUltrasonico) Cerrar() {
	select {
	case <-s.detener:
	default:
		close(s.detener)
	}
}

func (s *SensorUltrasonico) Estado() EstadoSensorUltrasonico {
	s.mu.RLock()
	defer s.mu.RUnlock()
	habilitado := variable("TOTEM_SENSOR_ULTRASONICO", "1") != "0"
	base := EstadoSensorUltrasonico{
		OK:           false,
		Habilitado:   habilitado,
		UmbralCM:     s.umbralCM,
		HisteresisCM: s.histeresisCM,
		EdadMs:       -1,
	}

	if !habilitado {
		base.Error = "sensor ultrasónico deshabilitado"
		return base
	}

	var mejor *lecturaPuerto
	var mejorEdad int64 = -1
	var ultimoError string
	presente := false

	for _, l := range s.lecturas {
		if l == nil {
			continue
		}
		if l.Error != "" && ultimoError == "" {
			ultimoError = l.Error
		}
		if l.UltimaLectura.IsZero() {
			continue
		}
		edad := time.Since(l.UltimaLectura).Milliseconds()
		if edad < 0 || edad > s.staleMs {
			continue
		}
		if l.Presente {
			presente = true
			if mejor == nil || !mejor.Presente || l.UltimaLectura.After(mejor.UltimaLectura) {
				copia := *l
				mejor = &copia
				mejorEdad = edad
			}
			continue
		}
		if mejor == nil || (!mejor.Presente && l.UltimaLectura.After(mejor.UltimaLectura)) {
			copia := *l
			mejor = &copia
			mejorEdad = edad
		}
	}

	if mejor == nil {
		if ultimoError == "" {
			ultimoError = "sin dispositivo serial detectado"
		}
		base.Error = ultimoError
		return base
	}

	ok := mejor.Error == "" && mejorEdad >= 0 && mejorEdad <= s.staleMs
	if ok {
		ultimoError = ""
	}
	dentroRango := mejor.DistanciaCM > 0 && mejor.DistanciaCM < sensorFueraRangoCM
	return EstadoSensorUltrasonico{
		OK:            ok,
		Habilitado:    true,
		Presente:      presente,
		DistanciaCM:   mejor.DistanciaCM,
		DistanciaRaw:  mejor.DistanciaRaw,
		UmbralCM:      s.umbralCM,
		HisteresisCM:  s.histeresisCM,
		Dispositivo:   mejor.Dispositivo,
		Puerto:        mejor.Puerto,
		EdadMs:        mejorEdad,
		UltimaLectura: mejor.UltimaLectura.Format(time.RFC3339),
		Muestras:      len(mejor.muestras),
		DentroRango:   dentroRango,
		Error:         ultimoError,
	}
}

func (s *SensorUltrasonico) loop() {
	if variable("TOTEM_SENSOR_ULTRASONICO", "1") == "0" {
		s.mu.Lock()
		s.lecturas["disabled"] = &lecturaPuerto{Error: "sensor ultrasónico deshabilitado"}
		s.mu.Unlock()
		return
	}
	for {
		select {
		case <-s.detener:
			return
		default:
		}
		puertos := s.detectarPuertos()
		s.mu.Lock()
		if len(puertos) == 0 {
			if len(s.lecturas) == 0 {
				s.lecturas["none"] = &lecturaPuerto{Error: "sin dispositivo serial detectado"}
			}
		} else {
			delete(s.lecturas, "none")
			delete(s.lecturas, "disabled")
		}
		s.mu.Unlock()

		for _, p := range puertos {
			s.mu.Lock()
			activo := s.activos[p]
			if !activo {
				s.activos[p] = true
				if s.lecturas[p] == nil {
					s.lecturas[p] = &lecturaPuerto{Puerto: p, Dispositivo: descripcionSerial(p)}
				}
			}
			s.mu.Unlock()
			if activo {
				continue
			}
			puerto := p
			go s.leerPuertoLoop(puerto)
		}
		s.esperar(sensorLoopEspera)
	}
}

func (s *SensorUltrasonico) esperar(d time.Duration) {
	t := time.NewTimer(d)
	defer t.Stop()
	select {
	case <-s.detener:
	case <-t.C:
	}
}

func (s *SensorUltrasonico) detectarPuertos() []string {
	s.mu.RLock()
	configurado := s.puertoCfg
	s.mu.RUnlock()
	if configurado != "" {
		if _, err := os.Stat(configurado); err == nil {
			return []string{configurado}
		}
	}
	candidatos := []string{}
	for _, pat := range []string{"/dev/ttyUSB*", "/dev/ttyACM*"} {
		m, _ := filepath.Glob(pat)
		candidatos = append(candidatos, m...)
	}
	if len(candidatos) == 0 {
		return nil
	}
	// Priorizar CH340/Espressif/Arduino/FTDI, pero devolver todos los candidatos válidos
	// para soportar varios sensores conectados a la vez.
	prioritarios := []string{}
	otros := []string{}
	for _, p := range candidatos {
		if esPuertoSerialPrioritario(p) {
			prioritarios = append(prioritarios, p)
		} else {
			otros = append(otros, p)
		}
	}
	return append(prioritarios, otros...)
}

func esPuertoSerialPrioritario(dev string) bool {
	v, pr := idsSerial(dev)
	desc := strings.ToLower(descripcionSerial(dev))
	if (v == "1a86" && pr == "7523") || v == "303a" || v == "2341" || v == "2a03" || v == "0403" {
		return true
	}
	return strings.Contains(desc, "esp32") || strings.Contains(desc, "arduino") || strings.Contains(desc, "ch340") || strings.Contains(desc, "usb serial")
}

func idsSerial(dev string) (vendor, product string) {
	base := filepath.Base(dev)
	paths := []string{
		filepath.Join("/sys/class/tty", base, "device/../idVendor"),
		filepath.Join("/sys/class/tty", base, "device/../../idVendor"),
		filepath.Join("/sys/class/tty", base, "device/idVendor"),
	}
	for _, p := range paths {
		b, err := os.ReadFile(p)
		if err != nil {
			continue
		}
		v := strings.TrimSpace(strings.ToLower(string(b)))
		prPath := strings.Replace(p, "idVendor", "idProduct", 1)
		b2, err2 := os.ReadFile(prPath)
		if err2 != nil {
			continue
		}
		return v, strings.TrimSpace(strings.ToLower(string(b2)))
	}
	return "", ""
}

func (s *SensorUltrasonico) leerPuertoLoop(puerto string) {
	defer func() {
		s.mu.Lock()
		delete(s.activos, puerto)
		s.mu.Unlock()
	}()
	for {
		select {
		case <-s.detener:
			return
		default:
		}
		if err := s.leerPuerto(puerto); err != nil {
			s.mu.Lock()
			l := s.lecturas[puerto]
			if l == nil {
				l = &lecturaPuerto{Puerto: puerto, Dispositivo: descripcionSerial(puerto)}
				s.lecturas[puerto] = l
			}
			l.Error = err.Error()
			l.Presente = false
			l.PresenteRaw = false
			l.confirmaciones = 0
			l.muestras = nil
			s.mu.Unlock()
			log.Printf("sensor ultrasónico %s: %v", puerto, err)
			s.esperar(sensorReintentoEspera)
			// Si el puerto ya no existe, salir; el loop principal lo redescubrirá si vuelve.
			if _, statErr := os.Stat(puerto); statErr != nil {
				s.mu.Lock()
				delete(s.lecturas, puerto)
				s.mu.Unlock()
				return
			}
			continue
		}
		return
	}
}

func (s *SensorUltrasonico) leerPuerto(puerto string) error {
	f, err := os.OpenFile(puerto, os.O_RDWR|unix.O_NOCTTY|unix.O_NONBLOCK, 0)
	if err != nil {
		return fmt.Errorf("no se pudo abrir %s: %w", puerto, err)
	}
	defer f.Close()
	if err := configurarSerial(int(f.Fd()), s.baud); err != nil {
		return fmt.Errorf("no se pudo configurar %s: %w", puerto, err)
	}
	// Volver a modo bloqueante para lectura simple por líneas.
	if err := unix.SetNonblock(int(f.Fd()), false); err != nil {
		return fmt.Errorf("no se pudo configurar bloqueo %s: %w", puerto, err)
	}

	disp := descripcionSerial(puerto)
	s.mu.Lock()
	l := s.lecturas[puerto]
	if l == nil {
		l = &lecturaPuerto{Puerto: puerto}
		s.lecturas[puerto] = l
	}
	l.Dispositivo = disp
	l.Error = ""
	l.muestras = nil
	l.confirmaciones = 0
	l.Presente = false
	l.PresenteRaw = false
	s.mu.Unlock()
	log.Printf("sensor ultrasónico conectado: %s (%s) @%d umbral=%.0fcm histéresis=%.0fcm", puerto, disp, s.baud, s.umbralCM, s.histeresisCM)

	// Sincronizar configuración con el firmware Arduino (si soporta comandos).
	_, _ = fmt.Fprintf(f, "THRESHOLD:%d\n", int(math.Round(s.umbralCM)))
	_, _ = fmt.Fprintf(f, "INTERVAL:%d\n", 250)

	sc := bufio.NewScanner(f)
	sc.Buffer(make([]byte, 0, 256), 1024)
	for sc.Scan() {
		select {
		case <-s.detener:
			return nil
		default:
		}
		linea := strings.TrimSpace(sc.Text())
		if linea == "" {
			continue
		}
		dist, ok := parseDistancia(linea)
		if !ok {
			continue
		}
		s.registrarLectura(puerto, disp, dist)
	}
	if err := sc.Err(); err != nil {
		return fmt.Errorf("lectura serial %s: %w", puerto, err)
	}
	return fmt.Errorf("serial %s cerrado", puerto)
}

func (s *SensorUltrasonico) registrarLectura(puerto, disp string, dist float64) {
	s.mu.Lock()
	defer s.mu.Unlock()

	l := s.lecturas[puerto]
	if l == nil {
		l = &lecturaPuerto{Puerto: puerto, Dispositivo: disp}
		s.lecturas[puerto] = l
	}

	dist = normalizarDistancia(dist)
	l.Dispositivo = disp
	l.DistanciaRaw = dist
	l.UltimaLectura = time.Now()
	l.Error = ""

	l.muestras = append(l.muestras, dist)
	if len(l.muestras) > sensorMuestrasMax {
		l.muestras = append([]float64(nil), l.muestras[len(l.muestras)-sensorMuestrasMax:]...)
	}

	filtrada := mediana(l.muestras)
	l.DistanciaCM = filtrada
	presenteRaw := filtrada > 0 && filtrada <= s.umbralCM
	l.PresenteRaw = presenteRaw

	objetivo := l.Presente
	switch {
	case !l.Presente && filtrada > 0 && filtrada <= s.umbralCM:
		objetivo = true
	case l.Presente && (filtrada <= 0 || filtrada > s.umbralCM+s.histeresisCM):
		objetivo = false
	}

	if objetivo == l.Presente {
		l.confirmaciones = 0
	} else {
		if presenteRaw == objetivo || !objetivo {
			l.confirmaciones++
		} else {
			l.confirmaciones = 1
		}
		if l.confirmaciones >= sensorConfirmaciones {
			antes := l.Presente
			l.Presente = objetivo
			l.confirmaciones = 0
			if antes != objetivo {
				estado := "AUSENTE"
				if objetivo {
					estado = "PRESENTE"
				}
				log.Printf("sensor ultrasónico %s: %s (dist=%.1fcm raw=%.1fcm umbral=%.0fcm)", puerto, estado, filtrada, dist, s.umbralCM)
			}
		}
	}
}

func normalizarDistancia(dist float64) float64 {
	if math.IsNaN(dist) || math.IsInf(dist, 0) || dist < 0 {
		return sensorDesconocidoCM
	}
	if dist > sensorDistanciaMaxCM {
		return sensorDesconocidoCM
	}
	if dist >= sensorFueraRangoCM {
		return sensorDesconocidoCM
	}
	return dist
}

func mediana(muestras []float64) float64 {
	if len(muestras) == 0 {
		return sensorDesconocidoCM
	}
	cp := append([]float64(nil), muestras...)
	sort.Float64s(cp)
	mid := len(cp) / 2
	if len(cp)%2 == 1 {
		return cp[mid]
	}
	return (cp[mid-1] + cp[mid]) / 2
}

func descripcionSerial(dev string) string {
	base := filepath.Base(dev)
	for _, name := range []string{"product", "manufacturer"} {
		for _, p := range []string{
			filepath.Join("/sys/class/tty", base, "device/../"+name),
			filepath.Join("/sys/class/tty", base, "device/../../"+name),
		} {
			b, err := os.ReadFile(p)
			if err == nil {
				v := strings.TrimSpace(string(b))
				if v != "" {
					return v
				}
			}
		}
	}
	v, pr := idsSerial(dev)
	if v != "" {
		return v + ":" + pr
	}
	return base
}

func parseDistancia(linea string) (float64, bool) {
	l := strings.TrimSpace(linea)
	l = strings.ReplaceAll(l, "\r", "")
	u := strings.ToUpper(l)
	switch u {
	case "REPOSO", "IDLE", "NADA", "NO", "OUT", "AUSENTE", "FUERA", "NONE", "FALSE", "0":
		return sensorDesconocidoCM, true
	case "PRESENTE", "PRESENCIA", "ACTIVO", "DETECTADO", "SI", "YES", "TRUE", "1":
		return 1, true
	}

	// Extraer primer número válido (admite "23", "23.4", "DIST:23", "23 cm", "-1").
	num := ""
	dot := false
	sign := false
	started := false
	for i := 0; i < len(l); i++ {
		c := l[i]
		if !started && (c == '-' || c == '+') && num == "" {
			sign = true
			num += string(c)
			continue
		}
		if c >= '0' && c <= '9' {
			started = true
			num += string(c)
			continue
		}
		if (c == '.' || c == ',') && started && !dot {
			num += "."
			dot = true
			continue
		}
		if started {
			break
		}
		if sign && !started {
			// signo suelto, reiniciar
			num = ""
			sign = false
		}
	}
	if num == "" || num == "-" || num == "+" || num == "." {
		return 0, false
	}
	v, err := strconv.ParseFloat(num, 64)
	if err != nil || math.IsNaN(v) || math.IsInf(v, 0) || v < 0 || v > sensorDistanciaMaxCM {
		return 0, false
	}
	return v, true
}

func configurarSerial(fd, baud int) error {
	t, err := unix.IoctlGetTermios(fd, unix.TCGETS)
	if err != nil {
		return err
	}
	speed, ok := baudToSpeed(baud)
	if !ok {
		log.Printf("sensor ultrasónico: baud %d no soportado, usando 9600", baud)
		speed = unix.B9600
	}
	// raw mode 8N1
	t.Iflag &^= unix.IGNBRK | unix.BRKINT | unix.PARMRK | unix.ISTRIP | unix.INLCR | unix.IGNCR | unix.ICRNL | unix.IXON
	t.Oflag &^= unix.OPOST
	t.Lflag &^= unix.ECHO | unix.ECHONL | unix.ICANON | unix.ISIG | unix.IEXTEN
	t.Cflag &^= unix.CSIZE | unix.PARENB | unix.CSTOPB
	t.Cflag |= unix.CS8 | unix.CLOCAL | unix.CREAD
	t.Cc[unix.VMIN] = 1
	t.Cc[unix.VTIME] = 0
	t.Ispeed = speed
	t.Ospeed = speed
	t.Cflag &^= unix.CBAUD
	t.Cflag |= speed
	return unix.IoctlSetTermios(fd, unix.TCSETS, t)
}

func baudToSpeed(baud int) (uint32, bool) {
	switch baud {
	case 9600:
		return unix.B9600, true
	case 19200:
		return unix.B19200, true
	case 38400:
		return unix.B38400, true
	case 57600:
		return unix.B57600, true
	case 115200:
		return unix.B115200, true
	default:
		return unix.B9600, false
	}
}
