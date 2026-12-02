package main

import (
	"bufio"
	"bytes"
	"crypto/hmac"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/csv"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"math"
	"math/rand"
	"net/http"
	"os"
	"path/filepath"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"
)

// ===================== Analítica de comportamiento (agregada y seudónima) =====================
// Guarda eventos de uso por usuario (id interno) y entrega un snapshot agregado
// para el panel oculto /admin/. Nunca expone nombres ni datos personales:
// los usuarios se publican con un seudónimo HMAC-SHA256.

type Evento struct {
	T         time.Time `json:"t"`
	Tipo      string    `json:"tipo"`
	Usuario   string    `json:"usuario,omitempty"`
	Destino   string    `json:"destino,omitempty"`
	Anuncio   string    `json:"anuncio,omitempty"`
	Categoria string    `json:"categoria,omitempty"`
	Modo      string    `json:"modo,omitempty"`
	Ms        int64     `json:"ms,omitempty"`
	Intencion string    `json:"intencion,omitempty"`
	Etiqueta  string    `json:"etiqueta,omitempty"`
	Seccion   string    `json:"seccion,omitempty"`
	Valor     float64   `json:"valor,omitempty"`
	Hora      int       `json:"hora"`
	Dia       string    `json:"dia"`
	Fuente    string    `json:"fuente,omitempty"`
}

var tiposEvento = map[string]bool{
	// sesión / navegación
	"sesion": true, "sesion_duracion": true, "pagina": true, "seccion_vista": true,
	"tutorial_inicio": true, "tutorial_paso": true, "tutorial_fin": true,
	// destinos / rutas / transporte
	"destino": true, "destino_tiempo": true, "ruta": true, "ruta_calculada": true,
	"transporte": true, "mapa_interaccion": true, "busqueda": true, "filtro": true,
	// anuncios
	"anuncio_impresion": true, "anuncio_vista": true, "anuncio_click": true, "anuncio_info": true,
	"anuncio_cerrar": true, "anuncio_audio": true, "anuncio_qr": true, "anuncio_dwell": true,
	// interacción UI
	"click_ui": true, "modal_abrir": true, "modal_cerrar": true, "idioma": true,
	"accesibilidad": true, "error_ui": true, "rendimiento": true,
	// contenido / IA
	"evento": true, "chat": true, "voz": true, "place_view": true,
}

var ordenDestinos = []string{"chacao", "plaza_venezuela", "la_hoyada", "sabana_grande", "las_mercedes", "ucv", "coche", "los_simbolos", "el_valle"}
var ordenTipos = []string{"food", "mall", "event", "totem", "tip"}

type cacheEntrada struct {
	snap *Snapshot
	hora time.Time
}

type Analitica struct {
	mu                 sync.Mutex
	ruta               string
	betaRuta           string
	eventos            []Evento
	clave              []byte
	cache              map[string]cacheEntrada
	adminUser          string
	adminHash          string
	adminTOTPEnc       string
	adminTOTPConfirmed bool
	adminDirectToken   string
	sesiones           map[string]time.Time
	contieneBeta       bool
	dir                string
}

func NuevaAnalitica(dir string, clave []byte, adminUser, adminPass string) (*Analitica, error) {
	if err := os.MkdirAll(dir, 0o700); err != nil {
		return nil, err
	}
	hash, err := argon2Hash(adminPass)
	if err != nil {
		return nil, err
	}
	a := &Analitica{
		ruta:      filepath.Join(dir, "eventos.jsonl"),
		betaRuta:  filepath.Join(dir, "beta-eventos.jsonl"),
		clave:     clave,
		adminUser: adminUser,
		adminHash: hash,
		sesiones:  make(map[string]time.Time),
		cache:     make(map[string]cacheEntrada),
		dir:       dir,
	}
	a.cargarAdminConfig()
	a.cargarDirectToken()
	a.cargar()
	return a, nil
}

func (a *Analitica) cargarDirectToken() {
	// Token directo opcional para creador/admin. Se lee de env o archivo local 0600.
	// No se expone por API. Si no existe, no hay bypass.
	if v := os.Getenv("TOTEM_ADMIN_DIRECT_TOKEN"); strings.TrimSpace(v) != "" {
		a.adminDirectToken = strings.TrimSpace(v)
		return
	}
	ruta := filepath.Join(a.dir, "admin-direct.token")
	b, err := os.ReadFile(ruta)
	if err == nil {
		a.adminDirectToken = strings.TrimSpace(string(b))
	}
}

func (a *Analitica) tokenDirectoValido(token string) bool {
	a.mu.Lock()
	direct := a.adminDirectToken
	a.mu.Unlock()
	if direct == "" || token == "" { return false }
	return subtle.ConstantTimeCompare([]byte(direct), []byte(token)) == 1
}

func (a *Analitica) adminConfigRuta() string { return filepath.Join(a.dir, "admin.json") }

func (a *Analitica) cargarAdminConfig() {
	datos, err := os.ReadFile(a.adminConfigRuta())
	if err != nil { return }
	var cfg struct {
		TOTPEnc       string `json:"totp_enc"`
		TOTPConfirmed bool   `json:"totp_confirmed"`
	}
	if json.Unmarshal(datos, &cfg) == nil {
		a.adminTOTPEnc = cfg.TOTPEnc
		a.adminTOTPConfirmed = cfg.TOTPConfirmed
	}
}

func (a *Analitica) guardarAdminConfig() error {
	cfg := map[string]any{"totp_enc": a.adminTOTPEnc, "totp_confirmed": a.adminTOTPConfirmed}
	datos, _ := json.MarshalIndent(cfg, "", "  ")
	tmp := a.adminConfigRuta() + ".tmp"
	if err := os.WriteFile(tmp, datos, 0o600); err != nil { return err }
	return os.Rename(tmp, a.adminConfigRuta())
}

func (a *Analitica) cargar() {
	a.cargarArchivo(a.ruta)
	betaAntes := len(a.eventos)
	a.cargarArchivo(a.betaRuta)
	a.contieneBeta = len(a.eventos) > betaAntes
	sort.Slice(a.eventos, func(i, j int) bool { return a.eventos[i].T.Before(a.eventos[j].T) })
	if len(a.eventos) > 500000 {
		a.eventos = a.eventos[len(a.eventos)-500000:]
	}
}

func (a *Analitica) cargarArchivo(ruta string) {
	f, err := os.Open(ruta)
	if err != nil {
		return
	}
	defer f.Close()
	sc := bufio.NewScanner(f)
	sc.Buffer(make([]byte, 0, 64*1024), 1024*1024)
	for sc.Scan() {
		var e Evento
		if json.Unmarshal(sc.Bytes(), &e) == nil && tipoEventoSeguro(e.Tipo) && !e.T.IsZero() {
			a.eventos = append(a.eventos, e)
		}
	}
}

func tipoEventoSeguro(tipo string) bool {
	if tiposEvento[tipo] {
		return true
	}
	if len(tipo) < 2 || len(tipo) > 48 {
		return false
	}
	for _, r := range tipo {
		if !((r >= 'a' && r <= 'z') || (r >= '0' && r <= '9') || r == '_') {
			return false
		}
	}
	return true
}

// Registrar añade un evento y lo persiste en JSONL (0600). Invalida la caché.
func (a *Analitica) Registrar(e Evento) {
	e.Tipo = strings.TrimSpace(strings.ToLower(e.Tipo))
	if !tipoEventoSeguro(e.Tipo) {
		return
	}
	if e.Ms < 0 {
		e.Ms = 0
	}
	if e.Ms > 600000 {
		e.Ms = 600000
	}
	if math.IsNaN(e.Valor) || math.IsInf(e.Valor, 0) {
		e.Valor = 0
	}
	if e.Valor > 1e12 || e.Valor < -1e12 {
		e.Valor = 0
	}
	e.Destino = recortar(e.Destino, 64)
	e.Anuncio = recortar(e.Anuncio, 64)
	e.Categoria = recortar(e.Categoria, 24)
	e.Modo = recortar(e.Modo, 16)
	e.Intencion = recortar(e.Intencion, 32)
	e.Etiqueta = recortar(e.Etiqueta, 64)
	e.Seccion = recortar(e.Seccion, 48)
	loc := zonaCaracas
	ahora := time.Now().In(loc)
	e.T = ahora
	e.Hora = ahora.Hour()
	e.Dia = ahora.Format("2006-01-02")

	a.mu.Lock()
	a.eventos = append(a.eventos, e)
	if len(a.eventos) > 500000 {
		a.eventos = a.eventos[len(a.eventos)-500000:]
	}
	a.cache = make(map[string]cacheEntrada)
	a.mu.Unlock()

	f, err := os.OpenFile(a.ruta, os.O_CREATE|os.O_APPEND|os.O_WRONLY, 0o600)
	if err != nil {
		return
	}
	defer f.Close()
	linea, err := json.Marshal(e)
	if err != nil {
		return
	}
	_, _ = f.Write(append(linea, '\n'))
}

func recortar(s string, max int) string {
	s = strings.TrimSpace(s)
	if len(s) > max {
		return s[:max]
	}
	return s
}

func (a *Analitica) seudonimo(id string) string {
	if id == "" {
		return "anonimo"
	}
	mac := hmac.New(sha256.New, a.clave)
	mac.Write([]byte("analitica:" + id))
	return "u_" + hex.EncodeToString(mac.Sum(nil))[:10]
}

// ===================== Snapshot agregado =====================

type Snapshot struct {
	Generado           string             `json:"generado"`
	Privacidad         string             `json:"privacidad"`
	Beta               bool               `json:"beta"`
	Rango              RangoInfo          `json:"rango"`
	ComparativoPeriodo string             `json:"comparativo_periodo"`
	Totales            Totales            `json:"totales"`
	Comparativo        []KpiDelta         `json:"comparativo"`
	SerieDiaria        []PuntoDia         `json:"serie_diaria"`
	Anuncios           []MetricaAnuncio   `json:"anuncios"`
	Tipos              []MetricaTipo      `json:"tipos"`
	Destinos           []MetricaDestino   `json:"destinos"`
	Horas              []int              `json:"horas"`
	Personas           []Persona          `json:"personas"`
	Usuarios           []PerfilUsuario    `json:"usuarios"`
	Cohortes           []Cohorte          `json:"cohortes"`
	Canales            []MetricaCanal     `json:"canales"`
	Embudo             []PasoEmbudo       `json:"embudo"`
	Secciones          []MetricaSeccion   `json:"secciones"`
	Afinidad           []AfinidadSegmento `json:"afinidad"`
	CalidadDatos       CalidadDatos       `json:"calidad_datos"`
	TiempoReal         TiempoReal         `json:"tiempo_real"`
}

type RangoInfo struct {
	ID     string `json:"id"`     // 1d,7d,14d,30d,90d,todo,custom
	Etiqueta string `json:"etiqueta"`
	Desde  string `json:"desde,omitempty"` // YYYY-MM-DD
	Hasta  string `json:"hasta,omitempty"` // YYYY-MM-DD (inclusive)
	Dias   int    `json:"dias,omitempty"`
}

type TiempoReal struct {
	VentanaMinutos   int               `json:"ventana_minutos"`
	Desde            string            `json:"desde"`
	Hasta            string            `json:"hasta"`
	Eventos          int               `json:"eventos"`
	UsuariosActivos  int               `json:"usuarios_activos"`
	Sesiones         int               `json:"sesiones"`
	EventosPorMinuto float64           `json:"eventos_por_minuto"`
	UltimoEvento     string            `json:"ultimo_evento,omitempty"`
	PorTipo          []MetricaCanal    `json:"por_tipo"`
	Anuncios         []MetricaAnuncioRT `json:"anuncios"`
	Destinos         []MetricaDestinoRT `json:"destinos"`
	Minutos          []MinutoRT        `json:"minutos"`
}

type MetricaAnuncioRT struct {
	ID     string `json:"id"`
	Titulo string `json:"titulo"`
	Eventos int   `json:"eventos"`
	Clicks  int   `json:"clicks"`
}

type MetricaDestinoRT struct {
	ID      string `json:"id"`
	Nombre  string `json:"nombre"`
	Eventos int    `json:"eventos"`
}

type MinutoRT struct {
	Minuto  string `json:"minuto"` // HH:MM
	Eventos int    `json:"eventos"`
}

type Totales struct {
	UsuariosRegistrados int     `json:"usuarios_registrados"`
	UsuariosActivos     int     `json:"usuarios_activos"`
	Sesiones            int     `json:"sesiones"`
	Eventos             int     `json:"eventos"`
	Impresiones         int     `json:"impresiones"`
	Vistas              int     `json:"vistas"`
	Clicks              int     `json:"clicks"`
	Ctr                 float64 `json:"ctr"`
	PermanenciaMs       int64   `json:"permanencia_ms"`
	Retencion           float64 `json:"retencion"`
	CoberturaDestinos   int     `json:"cobertura_destinos"`
	EventosBeta         int     `json:"eventos_beta"`
	Busquedas           int     `json:"busquedas"`
	InteraccionesUI     int     `json:"interacciones_ui"`
	ErroresUI           int     `json:"errores_ui"`
	DuracionSesionMs    int64   `json:"duracion_sesion_ms"`
}

type KpiDelta struct {
	ID      string  `json:"id"`
	Etiqueta string `json:"etiqueta"`
	Valor   float64 `json:"valor"`
	Anterior float64 `json:"anterior"`
	Delta   float64 `json:"delta"`   // cambio relativo (-1..+inf), 0 si no aplica
	Formato string  `json:"formato"` // numero|porcentaje|ms
}

type PuntoDia struct {
	Dia         string `json:"dia"`
	Sesiones    int    `json:"sesiones"`
	Eventos     int    `json:"eventos"`
	Usuarios    int    `json:"usuarios"`
	Impresiones int    `json:"impresiones"`
	Clicks      int    `json:"clicks"`
}

type PasoEmbudo struct {
	Paso     string  `json:"paso"`
	Usuarios int     `json:"usuarios"`
	Tasa     float64 `json:"tasa"`
}

type MetricaSeccion struct {
	Seccion  string `json:"seccion"`
	Eventos  int    `json:"eventos"`
	Usuarios int    `json:"usuarios"`
}

type AfinidadSegmento struct {
	Segmento      string  `json:"segmento"`
	Usuarios      int     `json:"usuarios"`
	CategoriaTop  string  `json:"categoria_top"`
	Ctr           float64 `json:"ctr"`
	PermanenciaMs int64   `json:"permanencia_ms"`
	DestinoTop    string  `json:"destino_top"`
	AnuncioTop    string  `json:"anuncio_top"`
	Confianza     float64 `json:"confianza"`
}

type CalidadDatos struct {
	EventosTotales   int      `json:"eventos_totales"`
	EventosValidos   int      `json:"eventos_validos"`
	TiposDetectados  []string `json:"tipos_detectados"`
	PrimerEvento     string   `json:"primer_evento,omitempty"`
	UltimoEvento     string   `json:"ultimo_evento,omitempty"`
	DiasConDatos     int      `json:"dias_con_datos"`
}

type MetricaAnuncio struct {
	ID          string  `json:"id"`
	Titulo      string  `json:"titulo"`
	Categoria   string  `json:"categoria"`
	Impresiones int     `json:"impresiones"`
	Vistas      int     `json:"vistas"`
	Clicks      int     `json:"clicks"`
	Ctr         float64 `json:"ctr"`
	PermanenciaMs int64 `json:"permanencia_ms"`
	Usuarios    int     `json:"usuarios"`
}

type MetricaTipo struct {
	Categoria   string  `json:"categoria"`
	Impresiones int     `json:"impresiones"`
	Vistas      int     `json:"vistas"`
	Clicks      int     `json:"clicks"`
	Ctr         float64 `json:"ctr"`
	PermanenciaMs int64 `json:"permanencia_ms"`
}

type MetricaDestino struct {
	ID       string  `json:"id"`
	Nombre   string  `json:"nombre"`
	Lat      float64 `json:"lat"`
	Lng      float64 `json:"lng"`
	Visitas  int     `json:"visitas"`
	Usuarios int     `json:"usuarios"`
	Rutas    int     `json:"rutas"`
	Share    float64 `json:"share"`
	Sesiones int     `json:"sesiones"`
}

type Persona struct {
	ID            int     `json:"id"`
	Etiqueta      string  `json:"etiqueta"`
	Descripcion   string  `json:"descripcion"`
	Usuarios      int     `json:"usuarios"`
	DestinoTop    string  `json:"destino_top"`
	TipoTop       string  `json:"tipo_top"`
	Actividad     float64 `json:"actividad"`
	Ctr           float64 `json:"ctr"`
	PermanenciaMs int64   `json:"permanencia_ms"`
}

type PerfilUsuario struct {
	ID            string   `json:"id"`
	Segmento      string   `json:"segmento"`
	Sesiones      int      `json:"sesiones"`
	Eventos       int      `json:"eventos"`
	DestinoTop    string   `json:"destino_top"`
	Favoritos     []string `json:"favoritos"`
	AnuncioTop    string   `json:"anuncio_top"`
	TipoTop       string   `json:"tipo_top"`
	Ctr           float64  `json:"ctr"`
	PermanenciaMs int64    `json:"permanencia_ms"`
	Ultima        string   `json:"ultima"`
}

type MetricaCanal struct {
	Canal    string  `json:"canal"`
	Eventos  int     `json:"eventos"`
	Usuarios int     `json:"usuarios"`
	Valor    float64 `json:"valor"`
}

type Cohorte struct {
	Etiqueta string `json:"etiqueta"`
	Usuarios int    `json:"usuarios"`
}

type catalogo struct {
	Titulo    string
	Categoria string
}

func leerCatalogo(ruta string) map[string]catalogo {
	out := map[string]catalogo{}
	datos, err := os.ReadFile(ruta)
	if err != nil {
		return out
	}
	var lista []struct {
		ID    string            `json:"id"`
		Kind  string            `json:"kind"`
		Title map[string]string `json:"title"`
	}
	if json.Unmarshal(datos, &lista) != nil {
		return out
	}
	for _, ad := range lista {
		out[ad.ID] = catalogo{Titulo: ad.Title["es"], Categoria: ad.Kind}
	}
	return out
}

type acumulado struct {
	id          string
	sesiones    int
	visitas     map[string]int
	rutas       map[string]int
	impresiones map[string]int
	clicks      map[string]int
	vistas      map[string]int
	msAnuncio   int64
	tipos       map[string]int
	horas       [24]int
	eventos     int
	ultima      time.Time
}

type rangoConsulta struct {
	id        string
	desde     time.Time // inclusive
	hasta     time.Time // exclusive
	etiqueta  string
	dias      int
	ventanaRT time.Duration
}

func parseRangoConsulta(r *http.Request) rangoConsulta {
	q := r.URL.Query()
	ahora := time.Now().In(zonaCaracas)
	hoyInicio := time.Date(ahora.Year(), ahora.Month(), ahora.Day(), 0, 0, 0, 0, zonaCaracas)
	hasta := hoyInicio.Add(24 * time.Hour) // fin de hoy (exclusive)

	rc := rangoConsulta{id: "30d", etiqueta: "30 días", dias: 30, ventanaRT: 30 * time.Minute}
	rango := strings.ToLower(strings.TrimSpace(q.Get("rango")))
	desdeStr := strings.TrimSpace(q.Get("desde"))
	hastaStr := strings.TrimSpace(q.Get("hasta"))

	if desdeStr != "" || hastaStr != "" {
		d := hoyInicio.AddDate(0, 0, -29)
		h := hasta
		if desdeStr != "" {
			if t, err := time.ParseInLocation("2006-01-02", desdeStr, zonaCaracas); err == nil {
				d = t
			}
		}
		if hastaStr != "" {
			if t, err := time.ParseInLocation("2006-01-02", hastaStr, zonaCaracas); err == nil {
				h = t.Add(24 * time.Hour)
			}
		}
		if h.After(hasta) {
			h = hasta
		}
		if !d.Before(h) {
			d = h.Add(-24 * time.Hour)
		}
		dias := int(math.Round(h.Sub(d).Hours() / 24))
		if dias < 1 {
			dias = 1
		}
		rc = rangoConsulta{id: "custom", desde: d, hasta: h, etiqueta: "Personalizado", dias: dias, ventanaRT: 30 * time.Minute}
	} else {
		switch rango {
		case "1d", "24h":
			rc = rangoConsulta{id: "1d", desde: ahora.Add(-24 * time.Hour), hasta: ahora, etiqueta: "24 horas", dias: 1, ventanaRT: 30 * time.Minute}
		case "7d":
			rc = rangoConsulta{id: "7d", desde: hoyInicio.AddDate(0, 0, -6), hasta: hasta, etiqueta: "7 días", dias: 7, ventanaRT: 30 * time.Minute}
		case "14d":
			rc = rangoConsulta{id: "14d", desde: hoyInicio.AddDate(0, 0, -13), hasta: hasta, etiqueta: "14 días", dias: 14, ventanaRT: 30 * time.Minute}
		case "30d", "":
			rc = rangoConsulta{id: "30d", desde: hoyInicio.AddDate(0, 0, -29), hasta: hasta, etiqueta: "30 días", dias: 30, ventanaRT: 30 * time.Minute}
		case "90d":
			rc = rangoConsulta{id: "90d", desde: hoyInicio.AddDate(0, 0, -89), hasta: hasta, etiqueta: "90 días", dias: 90, ventanaRT: 30 * time.Minute}
		case "todo", "all":
			rc = rangoConsulta{id: "todo", desde: time.Time{}, hasta: hasta, etiqueta: "Todo el periodo", dias: 0, ventanaRT: 30 * time.Minute}
		default:
			rc = rangoConsulta{id: "30d", desde: hoyInicio.AddDate(0, 0, -29), hasta: hasta, etiqueta: "30 días", dias: 30, ventanaRT: 30 * time.Minute}
		}
	}

	switch strings.ToLower(strings.TrimSpace(q.Get("ventana_rt"))) {
	case "15m":
		rc.ventanaRT = 15 * time.Minute
	case "60m", "1h":
		rc.ventanaRT = 60 * time.Minute
	default:
		rc.ventanaRT = 30 * time.Minute
	}
	return rc
}

func (rc rangoConsulta) cacheKey() string {
	d := ""
	h := ""
	if !rc.desde.IsZero() {
		d = rc.desde.In(zonaCaracas).Format(time.RFC3339)
	}
	if !rc.hasta.IsZero() {
		h = rc.hasta.In(zonaCaracas).Format(time.RFC3339)
	}
	return fmt.Sprintf("%s|%s|%s|%d", rc.id, d, h, int(rc.ventanaRT.Minutes()))
}

func (rc rangoConsulta) info() RangoInfo {
	ri := RangoInfo{ID: rc.id, Etiqueta: rc.etiqueta, Dias: rc.dias}
	if !rc.desde.IsZero() {
		ri.Desde = rc.desde.In(zonaCaracas).Format("2006-01-02")
	}
	if !rc.hasta.IsZero() {
		// hasta is exclusive; report inclusive day
		ri.Hasta = rc.hasta.In(zonaCaracas).Add(-time.Nanosecond).Format("2006-01-02")
	}
	return ri
}

func (s *Servidor) snapshotAnalitica() *Snapshot {
	totalUsuarios := 0
	if s.Auth != nil {
		totalUsuarios = s.Auth.TotalUsuarios()
	}
	return s.Analitica.SnapshotRango(s.AdsFile, totalUsuarios, rangoConsulta{
		id: "30d", desde: time.Date(time.Now().In(zonaCaracas).Year(), time.Now().In(zonaCaracas).Month(), time.Now().In(zonaCaracas).Day(), 0, 0, 0, 0, zonaCaracas).AddDate(0, 0, -29),
		hasta: time.Date(time.Now().In(zonaCaracas).Year(), time.Now().In(zonaCaracas).Month(), time.Now().In(zonaCaracas).Day(), 0, 0, 0, 0, zonaCaracas).Add(24 * time.Hour),
		etiqueta: "30 días", dias: 30, ventanaRT: 30 * time.Minute,
	})
}

func (s *Servidor) snapshotAnaliticaRango(r *http.Request) *Snapshot {
	totalUsuarios := 0
	if s.Auth != nil {
		totalUsuarios = s.Auth.TotalUsuarios()
	}
	return s.Analitica.SnapshotRango(s.AdsFile, totalUsuarios, parseRangoConsulta(r))
}

func (a *Analitica) Snapshot(adsFile string, totalRegistrados int) *Snapshot {
	// Compatibilidad: sin rango explícito usa 30 días.
	return a.SnapshotRango(adsFile, totalRegistrados, rangoConsulta{
		id: "30d", etiqueta: "30 días", dias: 30, ventanaRT: 30 * time.Minute,
		desde: time.Date(time.Now().In(zonaCaracas).Year(), time.Now().In(zonaCaracas).Month(), time.Now().In(zonaCaracas).Day(), 0, 0, 0, 0, zonaCaracas).AddDate(0, 0, -29),
		hasta: time.Date(time.Now().In(zonaCaracas).Year(), time.Now().In(zonaCaracas).Month(), time.Now().In(zonaCaracas).Day(), 0, 0, 0, 0, zonaCaracas).Add(24 * time.Hour),
	})
}

func (a *Analitica) SnapshotRango(adsFile string, totalRegistrados int, rc rangoConsulta) *Snapshot {
	ahora := time.Now()
	if rc.hasta.IsZero() {
		rc.hasta = ahora.In(zonaCaracas).Add(time.Second)
	}
	if rc.ventanaRT <= 0 {
		rc.ventanaRT = 30 * time.Minute
	}
	key := rc.cacheKey()
	a.mu.Lock()
	if a.cache == nil {
		a.cache = make(map[string]cacheEntrada)
	}
	if ce, ok := a.cache[key]; ok && time.Since(ce.hora) < 20*time.Second {
		snap := ce.snap
		a.mu.Unlock()
		return snap
	}
	todos := append([]Evento(nil), a.eventos...)
	a.mu.Unlock()

	eventos := filtrarEventosRango(todos, rc.desde, rc.hasta)
	prevEventos := []Evento(nil)
	compEtiqueta := ""
	if rc.id == "todo" {
		// Para todo el periodo, compara últimos 30 días vs 30 días previos.
		h := rc.hasta
		d := h.AddDate(0, 0, -30)
		pd := d.AddDate(0, 0, -30)
		eventosComp := filtrarEventosRango(todos, d, h)
		prevEventos = filtrarEventosRango(todos, pd, d)
		compEtiqueta = "30d previos"
		_ = eventosComp
		// comparativo se calcula abajo usando ventanas específicas
		rcComp := rc
		rcComp.desde = d
		rcComp.hasta = h
		rcComp.dias = 30
		_ = rcComp
	} else {
		dur := rc.hasta.Sub(rc.desde)
		prevDesde := rc.desde.Add(-dur)
		prevEventos = filtrarEventosRango(todos, prevDesde, rc.desde)
		compEtiqueta = rc.etiqueta + " previos"
	}

	cat := leerCatalogo(adsFile)
	usuarios := map[string]*acumulado{}
	destinosAgg := map[string]*MetricaDestino{}
	for id, d := range destinos {
		destinosAgg[id] = &MetricaDestino{ID: id, Nombre: d.Nombre, Lat: d.Lat, Lng: d.Lng}
	}
	anunciosAgg := map[string]*MetricaAnuncio{}
	tiposAgg := map[string]*MetricaTipo{}
	var horas [24]int
	var totales Totales
	canalesAgg := map[string]*MetricaCanal{}
	usuariosPorCanal := map[string]map[string]bool{}

	usuario := func(id string) *acumulado {
		u := usuarios[id]
		if u == nil {
			u = &acumulado{
				id: id, visitas: map[string]int{}, rutas: map[string]int{},
				impresiones: map[string]int{}, clicks: map[string]int{},
				vistas: map[string]int{}, tipos: map[string]int{},
			}
			usuarios[id] = u
		}
		return u
	}
	anuncio := func(id, categoria string) *MetricaAnuncio {
		m := anunciosAgg[id]
		if m == nil {
			c := cat[id]
			if c.Categoria != "" {
				categoria = c.Categoria
			}
			m = &MetricaAnuncio{ID: id, Titulo: c.Titulo, Categoria: categoria}
			if m.Titulo == "" {
				m.Titulo = id
			}
			anunciosAgg[id] = m
		}
		return m
	}
	tipo := func(categoria string) *MetricaTipo {
		m := tiposAgg[categoria]
		if m == nil {
			m = &MetricaTipo{Categoria: categoria}
			tiposAgg[categoria] = m
		}
		return m
	}

	for _, e := range eventos {
		totales.Eventos++
		mc := canalesAgg[e.Tipo]
		if mc == nil { mc = &MetricaCanal{Canal: e.Tipo}; canalesAgg[e.Tipo] = mc }
		mc.Eventos++
		mc.Valor++
		if e.Usuario != "" {
			if usuariosPorCanal[e.Tipo] == nil { usuariosPorCanal[e.Tipo] = map[string]bool{} }
			usuariosPorCanal[e.Tipo][e.Usuario] = true
		}
		if e.Fuente == "beta-seed" {
			totales.EventosBeta++
		}
		if e.Hora >= 0 && e.Hora < 24 {
			horas[e.Hora]++
		}
		u := usuario(e.Usuario)
		if e.Tipo != "" {
			u.eventos++
		}
		if e.T.After(u.ultima) {
			u.ultima = e.T
		}
		if e.Hora >= 0 && e.Hora < 24 {
			u.horas[e.Hora]++
		}
		switch e.Tipo {
		case "sesion":
			u.sesiones++
			totales.Sesiones++
		case "destino":
			if e.Destino != "" {
				u.visitas[e.Destino]++
				if d := destinosAgg[e.Destino]; d != nil {
					d.Visitas++
					d.Sesiones++
				}
			}
		case "ruta", "ruta_calculada":
			if e.Destino != "" {
				u.rutas[e.Destino]++
				if d := destinosAgg[e.Destino]; d != nil {
					d.Rutas++
				}
			}
		case "anuncio_impresion":
			if e.Anuncio != "" {
				u.impresiones[e.Anuncio]++
				anuncio(e.Anuncio, e.Categoria).Impresiones++
				tipo(e.Categoria).Impresiones++
				totales.Impresiones++
			}
		case "anuncio_vista":
			if e.Anuncio != "" {
				u.vistas[e.Anuncio]++
				u.msAnuncio += e.Ms
				m := anuncio(e.Anuncio, e.Categoria)
				m.Vistas++
				m.PermanenciaMs += e.Ms
				t := tipo(e.Categoria)
				t.Vistas++
				t.PermanenciaMs += e.Ms
				totales.Vistas++
			}
		case "anuncio_click", "anuncio_info":
			if e.Anuncio != "" {
				u.clicks[e.Anuncio]++
				anuncio(e.Anuncio, e.Categoria).Clicks++
				tipo(e.Categoria).Clicks++
				totales.Clicks++
			}
		case "busqueda":
			totales.Busquedas++
		case "sesion_duracion":
			if e.Ms > 0 {
				totales.DuracionSesionMs += e.Ms
			}
		case "error_ui":
			totales.ErroresUI++
		}
		if strings.HasPrefix(e.Tipo, "click_") || strings.HasPrefix(e.Tipo, "modal_") || e.Tipo == "mapa_interaccion" || e.Tipo == "idioma" || e.Tipo == "accesibilidad" || e.Tipo == "filtro" || e.Tipo == "tutorial_inicio" || e.Tipo == "tutorial_paso" || e.Tipo == "tutorial_fin" {
			totales.InteraccionesUI++
		}
		if e.Categoria != "" {
			u.tipos[e.Categoria]++
		}
	}

	// Métricas de anuncios
	var anuncios []MetricaAnuncio
	usuariosPorAnuncio := map[string]map[string]bool{}
	for _, u := range usuarios {
		for id := range u.impresiones {
			if usuariosPorAnuncio[id] == nil {
				usuariosPorAnuncio[id] = map[string]bool{}
			}
			usuariosPorAnuncio[id][u.id] = true
		}
	}
	for id, m := range anunciosAgg {
		if m.Impresiones > 0 {
			m.Ctr = float64(m.Clicks) / float64(m.Impresiones)
		}
		if m.Vistas > 0 {
			m.PermanenciaMs /= int64(m.Vistas)
		}
		m.Usuarios = len(usuariosPorAnuncio[id])
		anuncios = append(anuncios, *m)
	}
	sort.Slice(anuncios, func(i, j int) bool {
		if anuncios[i].Clicks != anuncios[j].Clicks {
			return anuncios[i].Clicks > anuncios[j].Clicks
		}
		return anuncios[i].Impresiones > anuncios[j].Impresiones
	})

	var tipos []MetricaTipo
	for _, m := range tiposAgg {
		if m.Impresiones > 0 {
			m.Ctr = float64(m.Clicks) / float64(m.Impresiones)
		}
		if m.Vistas > 0 {
			m.PermanenciaMs /= int64(m.Vistas)
		}
		tipos = append(tipos, *m)
	}
	sort.Slice(tipos, func(i, j int) bool { return tipos[i].Impresiones > tipos[j].Impresiones })

	// Destinos
	var totalVisitas int
	for _, d := range destinosAgg {
		totalVisitas += d.Visitas
	}
	usuariosPorDestino := map[string]map[string]bool{}
	for _, u := range usuarios {
		for id, n := range u.visitas {
			if n == 0 {
				continue
			}
			if usuariosPorDestino[id] == nil {
				usuariosPorDestino[id] = map[string]bool{}
			}
			usuariosPorDestino[id][u.id] = true
		}
	}
	var destinosOut []MetricaDestino
	for _, id := range ordenDestinos {
		if d := destinosAgg[id]; d != nil {
			d.Usuarios = len(usuariosPorDestino[id])
			if totalVisitas > 0 {
				d.Share = float64(d.Visitas) / float64(totalVisitas)
			}
			destinosOut = append(destinosOut, *d)
			if d.Visitas > 0 {
				totales.CoberturaDestinos++
			}
		}
	}
	sort.Slice(destinosOut, func(i, j int) bool { return destinosOut[i].Visitas > destinosOut[j].Visitas })

	// Totales y perfiles
	activos := 0
	var msTotal int64
	var vistasTotal int64
	for _, u := range usuarios {
		if u.eventos == 0 {
			continue
		}
		activos++
		msTotal += u.msAnuncio
		vistasTotal += int64(u.vistasCount())
	}
	totales.UsuariosRegistrados = totalRegistrados
	totales.UsuariosActivos = activos
	if totales.Impresiones > 0 {
		totales.Ctr = float64(totales.Clicks) / float64(totales.Impresiones)
	}
	if vistasTotal > 0 {
		totales.PermanenciaMs = msTotal / vistasTotal
	}
	retenidos := 0
	for _, u := range usuarios {
		if u.sesiones >= 2 {
			retenidos++
		}
	}
	if activos > 0 {
		totales.Retencion = float64(retenidos) / float64(activos)
	}

	// k-means sobre comportamiento
	ids := make([]string, 0, len(usuarios))
	for id, u := range usuarios {
		if u.eventos >= 2 {
			ids = append(ids, id)
		}
	}
	sort.Strings(ids)
	puntos := make([][]float64, len(ids))
	for i, id := range ids {
		puntos[i] = vectorComportamiento(usuarios[id], cat)
	}
	k := 4
	if len(ids) < k {
		k = len(ids)
	}
	asign := []int{}
	if k > 1 {
		asign = kmeans(puntos, k)
	} else if k == 1 {
		asign = []int{0}
	}
	personas := construirPersonas(ids, usuarios, asign, k, destinosAgg, cat)

	var perfiles []PerfilUsuario
	for _, id := range ids {
		u := usuarios[id]
		seg := "Explorador"
		for _, p := range personas {
			if p.ID == asign[posicion(ids, id)] {
				seg = p.Etiqueta
				break
			}
		}
		perfiles = append(perfiles, PerfilUsuario{
			ID:            a.seudonimo(id),
			Segmento:      seg,
			Sesiones:      u.sesiones,
			Eventos:       u.eventos,
			DestinoTop:    nombreDestino(u.destinoTop()),
			Favoritos:     u.favoritos(),
			AnuncioTop:    u.anuncioTop(),
			TipoTop:       u.tipoTop(),
			Ctr:           u.ctr(),
			PermanenciaMs: u.permanencia(),
			Ultima:        u.ultima.Format("2006-01-02 15:04"),
		})
	}
	sort.Slice(perfiles, func(i, j int) bool { return perfiles[i].Eventos > perfiles[j].Eventos })
	if len(perfiles) > 200 {
		perfiles = perfiles[:200]
	}

	cohortes := []Cohorte{
		{Etiqueta: "1 sesión", Usuarios: contarSesiones(usuarios, 1, 1)},
		{Etiqueta: "2 a 3 sesiones", Usuarios: contarSesiones(usuarios, 2, 3)},
		{Etiqueta: "4 a 9 sesiones", Usuarios: contarSesiones(usuarios, 4, 9)},
		{Etiqueta: "10 o más", Usuarios: contarSesiones(usuarios, 10, 1<<30)},
	}

	var canales []MetricaCanal
	for nombre, mc := range canalesAgg {
		mc.Usuarios = len(usuariosPorCanal[nombre])
		canales = append(canales, *mc)
	}
	sort.Slice(canales, func(i, j int) bool { return canales[i].Eventos > canales[j].Eventos })

	// Serie diaria (últimos 14 días)
	serieMap := map[string]*PuntoDia{}
	for _, e := range eventos {
		pd := serieMap[e.Dia]
		if pd == nil {
			pd = &PuntoDia{Dia: e.Dia}
			serieMap[e.Dia] = pd
		}
		pd.Eventos++
		if e.Tipo == "sesion" {
			pd.Sesiones++
		}
		if e.Tipo == "anuncio_impresion" {
			pd.Impresiones++
		}
		if e.Tipo == "anuncio_click" || e.Tipo == "anuncio_info" {
			pd.Clicks++
		}
	}
	var serieDiaria []PuntoDia
	for dia, pd := range serieMap {
		_ = dia
		serieDiaria = append(serieDiaria, *pd)
	}
	sort.Slice(serieDiaria, func(i, j int) bool { return serieDiaria[i].Dia < serieDiaria[j].Dia })
	if len(serieDiaria) > 366 {
		serieDiaria = serieDiaria[len(serieDiaria)-366:]
	}
	// rellenar usuarios por día (aprox desde eventos)
	usuariosDia := map[string]map[string]bool{}
	for _, e := range eventos {
		if e.Usuario == "" || e.Dia == "" {
			continue
		}
		if usuariosDia[e.Dia] == nil {
			usuariosDia[e.Dia] = map[string]bool{}
		}
		usuariosDia[e.Dia][e.Usuario] = true
	}
	for i := range serieDiaria {
		serieDiaria[i].Usuarios = len(usuariosDia[serieDiaria[i].Dia])
	}

	// Embudo básico
	embudo := []PasoEmbudo{
		{Paso: "Sesiones", Usuarios: totales.Sesiones},
	}
	usuariosDestino := 0
	usuariosRuta := 0
	usuariosImp := 0
	usuariosClk := 0
	ud := map[string]bool{}
	ur := map[string]bool{}
	ui := map[string]bool{}
	uc := map[string]bool{}
	for _, e := range eventos {
		if e.Usuario == "" {
			continue
		}
		if e.Tipo == "destino" {
			ud[e.Usuario] = true
		}
		if e.Tipo == "ruta" || e.Tipo == "ruta_calculada" {
			ur[e.Usuario] = true
		}
		if e.Tipo == "anuncio_impresion" {
			ui[e.Usuario] = true
		}
		if e.Tipo == "anuncio_click" || e.Tipo == "anuncio_info" {
			uc[e.Usuario] = true
		}
	}
	usuariosDestino = len(ud)
	usuariosRuta = len(ur)
	usuariosImp = len(ui)
	usuariosClk = len(uc)
	base := float64(totales.UsuariosActivos)
	if base <= 0 {
		base = 1
	}
	embudo = append(embudo, PasoEmbudo{Paso: "Con destino", Usuarios: usuariosDestino, Tasa: float64(usuariosDestino) / base})
	embudo = append(embudo, PasoEmbudo{Paso: "Con ruta", Usuarios: usuariosRuta, Tasa: float64(usuariosRuta) / base})
	embudo = append(embudo, PasoEmbudo{Paso: "Vio anuncio", Usuarios: usuariosImp, Tasa: float64(usuariosImp) / base})
	embudo = append(embudo, PasoEmbudo{Paso: "Click/Info anuncio", Usuarios: usuariosClk, Tasa: float64(usuariosClk) / base})

	// Secciones
	seccionesMap := map[string]*MetricaSeccion{}
	seccionesUsers := map[string]map[string]bool{}
	for _, e := range eventos {
		if e.Seccion == "" {
			continue
		}
		if seccionesMap[e.Seccion] == nil {
			seccionesMap[e.Seccion] = &MetricaSeccion{Seccion: e.Seccion}
			seccionesUsers[e.Seccion] = map[string]bool{}
		}
		seccionesMap[e.Seccion].Eventos++
		if e.Usuario != "" {
			seccionesUsers[e.Seccion][e.Usuario] = true
		}
	}
	var secciones []MetricaSeccion
	for _, s := range seccionesMap {
		s.Usuarios = len(seccionesUsers[s.Seccion])
		secciones = append(secciones, *s)
	}
	sort.Slice(secciones, func(i, j int) bool { return secciones[i].Eventos > secciones[j].Eventos })
	if len(secciones) > 20 {
		secciones = secciones[:20]
	}

	// Afinidad por segmento (simplificada)
	var afinidad []AfinidadSegmento
	for _, p := range personas {
		afinidad = append(afinidad, AfinidadSegmento{
			Segmento:      p.Etiqueta,
			Usuarios:      p.Usuarios,
			CategoriaTop:  p.TipoTop,
			Ctr:           p.Ctr,
			PermanenciaMs: p.PermanenciaMs,
			DestinoTop:    p.DestinoTop,
			AnuncioTop:    "",
			Confianza:     math.Min(1.0, float64(p.Usuarios)/10.0),
		})
	}

	// Duración media de sesión (de eventos sesion_duracion)
	durCount := 0
	durSum := int64(0)
	for _, e := range eventos {
		if e.Tipo == "sesion_duracion" && e.Ms > 0 {
			durSum += e.Ms
			durCount++
		}
	}
	if durCount > 0 {
		totales.DuracionSesionMs = durSum / int64(durCount)
	}

	// Calidad de datos
	tiposDetectados := map[string]bool{}
	for _, e := range eventos {
		tiposDetectados[e.Tipo] = true
	}
	tiposList := make([]string, 0, len(tiposDetectados))
	for t := range tiposDetectados {
		tiposList = append(tiposList, t)
	}
	sort.Strings(tiposList)
	primer := ""
	ultimo := ""
	if len(eventos) > 0 {
		primer = eventos[0].T.Format("2006-01-02")
		ultimo = eventos[len(eventos)-1].T.Format("2006-01-02")
	}
	calidad := CalidadDatos{
		EventosTotales:  len(eventos),
		EventosValidos:  len(eventos),
		TiposDetectados: tiposList,
		PrimerEvento:    primer,
		UltimoEvento:    ultimo,
		DiasConDatos:    len(serieMap),
	}

	compCurEventos := eventos
	compPrevEventos := prevEventos
	if rc.id == "todo" {
		h := rc.hasta
		d := h.AddDate(0, 0, -30)
		pd := d.AddDate(0, 0, -30)
		compCurEventos = filtrarEventosRango(todos, d, h)
		compPrevEventos = filtrarEventosRango(todos, pd, d)
		compEtiqueta = "30d previos"
	}
	comparativo := calcularComparativoEventos(compCurEventos, compPrevEventos, compEtiqueta)
	tiempoReal := calcularTiempoReal(todos, rc.ventanaRT, cat)

	snap := &Snapshot{
		Generado:           time.Now().In(zonaCaracas).Format("2006-01-02 15:04"),
		Privacidad:         "Datos agregados y seudonimizados. Sin nombres ni identificadores personales.",
		Beta:               a.contieneBeta,
		Rango:              rc.info(),
		ComparativoPeriodo: compEtiqueta,
		Totales:            totales,
		Comparativo:        comparativo,
		SerieDiaria:        serieDiaria,
		Anuncios:           anuncios,
		Tipos:              tipos,
		Destinos:           destinosOut,
		Horas:              horas[:],
		Personas:           personas,
		Usuarios:           perfiles,
		Cohortes:           cohortes,
		Canales:            canales,
		Embudo:             embudo,
		Secciones:          secciones,
		Afinidad:           afinidad,
		CalidadDatos:       calidad,
		TiempoReal:         tiempoReal,
	}
	a.mu.Lock()
	if a.cache == nil {
		a.cache = make(map[string]cacheEntrada)
	}
	a.cache[key] = cacheEntrada{snap: snap, hora: time.Now()}
	a.mu.Unlock()
	return snap
}

func posicion(ids []string, id string) int {
	for i, v := range ids {
		if v == id {
			return i
		}
	}
	return 0
}

func contarSesiones(usuarios map[string]*acumulado, min, max int) int {
	n := 0
	for _, u := range usuarios {
		if u.sesiones >= min && u.sesiones <= max {
			n++
		}
	}
	return n
}

func (u *acumulado) vistasCount() int {
	n := 0
	for _, v := range u.vistas {
		n += v
	}
	return n
}

func (u *acumulado) destinoTop() string {
	mejor, max := "", 0
	for id, n := range u.visitas {
		if n > max {
			mejor, max = id, n
		}
	}
	return mejor
}

func (u *acumulado) favoritos() []string {
	type par struct {
		id string
		n  int
	}
	var lista []par
	for id, n := range u.visitas {
		lista = append(lista, par{id, n})
	}
	sort.Slice(lista, func(i, j int) bool { return lista[i].n > lista[j].n })
	out := []string{}
	for i := 0; i < len(lista) && i < 2; i++ {
		out = append(out, nombreDestino(lista[i].id))
	}
	return out
}

func (u *acumulado) anuncioTop() string {
	mejor, max := "", 0
	for id, n := range u.clicks {
		if n > max {
			mejor, max = id, n
		}
	}
	if mejor == "" {
		for id, n := range u.impresiones {
			if n > max {
				mejor, max = id, n
			}
		}
	}
	return mejor
}

func (u *acumulado) tipoTop() string {
	mejor, max := "", 0
	for id, n := range u.tipos {
		if n > max {
			mejor, max = id, n
		}
	}
	return mejor
}

func (u *acumulado) ctr() float64 {
	imp, cli := 0, 0
	for _, n := range u.impresiones {
		imp += n
	}
	for _, n := range u.clicks {
		cli += n
	}
	if imp == 0 {
		return 0
	}
	return float64(cli) / float64(imp)
}

func (u *acumulado) permanencia() int64 {
	vistas := 0
	for _, n := range u.vistas {
		vistas += n
	}
	if vistas == 0 {
		return 0
	}
	return u.msAnuncio / int64(vistas)
}

func nombreDestino(id string) string {
	if d, ok := destinos[id]; ok {
		return d.Nombre
	}
	return id
}

// vectorComportamiento normaliza destinos, tipos de anuncio, actividad,
// permanencia, CTR y franja horaria (seno/coseno) para k-means.
func vectorComportamiento(u *acumulado, cat map[string]catalogo) []float64 {
	v := make([]float64, 0, len(ordenDestinos)+len(ordenTipos)+5)
	totalV := 0
	for _, id := range ordenDestinos {
		totalV += u.visitas[id]
	}
	for _, id := range ordenDestinos {
		if totalV > 0 {
			v = append(v, float64(u.visitas[id])/float64(totalV))
		} else {
			v = append(v, 0)
		}
	}
	totalT := 0
	porTipo := map[string]int{}
	for ad, n := range u.impresiones {
		c := cat[ad]
		porTipo[c.Categoria] += n
		totalT += n
	}
	for _, t := range ordenTipos {
		if totalT > 0 {
			v = append(v, float64(porTipo[t])/float64(totalT))
		} else {
			v = append(v, 0)
		}
	}
	v = append(v, math.Min(float64(u.sesiones)/10.0, 1))
	v = append(v, math.Min(float64(u.permanencia())/15000.0, 1))
	v = append(v, u.ctr())
	horaPeso, horaTotal := 0.0, 0.0
	for h, n := range u.horas {
		horaPeso += float64(h) * float64(n)
		horaTotal += float64(n)
	}
	if horaTotal > 0 {
		media := horaPeso / horaTotal
		v = append(v, math.Sin(2*math.Pi*media/24), math.Cos(2*math.Pi*media/24))
	} else {
		v = append(v, 0, 0)
	}
	return v
}

func dist2(a, b []float64) float64 {
	s := 0.0
	for i := range a {
		d := a[i] - b[i]
		s += d * d
	}
	return s
}

// kmeans determinista (k-means++ con semilla fija) para segmentar personas.
func kmeans(puntos [][]float64, k int) []int {
	n := len(puntos)
	asign := make([]int, n)
	if n == 0 || k <= 1 {
		return asign
	}
	rng := rand.New(rand.NewSource(42))
	centros := make([][]float64, 0, k)
	centros = append(centros, puntos[rng.Intn(n)])
	for len(centros) < k {
		dist := make([]float64, n)
		total := 0.0
		for i, p := range puntos {
			mejor := math.Inf(1)
			for _, c := range centros {
				if d := dist2(p, c); d < mejor {
					mejor = d
				}
			}
			dist[i] = mejor
			total += mejor
		}
		if total == 0 {
			centros = append(centros, puntos[rng.Intn(n)])
			continue
		}
		r := rng.Float64() * total
		idx := 0
		for i, d := range dist {
			r -= d
			if r <= 0 {
				idx = i
				break
			}
		}
		centros = append(centros, puntos[idx])
	}
	for iter := 0; iter < 40; iter++ {
		cambio := false
		for i, p := range puntos {
			mejor, bd := 0, math.Inf(1)
			for c, centro := range centros {
				if d := dist2(p, centro); d < bd {
					bd, mejor = d, c
				}
			}
			if asign[i] != mejor {
				asign[i] = mejor
				cambio = true
			}
		}
		sumas := make([][]float64, k)
		cuentas := make([]int, k)
		for c := 0; c < k; c++ {
			sumas[c] = make([]float64, len(puntos[0]))
		}
		for i, p := range puntos {
			c := asign[i]
			cuentas[c]++
			for j, val := range p {
				sumas[c][j] += val
			}
		}
		for c := 0; c < k; c++ {
			if cuentas[c] == 0 {
				continue
			}
			for j := range sumas[c] {
				centros[c][j] = sumas[c][j] / float64(cuentas[c])
			}
		}
		if !cambio {
			break
		}
	}
	return asign
}

func construirPersonas(ids []string, usuarios map[string]*acumulado, asign []int, k int, destinosAgg map[string]*MetricaDestino, cat map[string]catalogo) []Persona {
	if k <= 0 {
		return nil
	}
	type grupo struct {
		usuarios int
		destinos map[string]int
		tipos    map[string]int
		actividad float64
		ctr      float64
		ms       int64
	}
	grupos := make([]grupo, k)
	for i := range grupos {
		grupos[i] = grupo{destinos: map[string]int{}, tipos: map[string]int{}}
	}
	for i, id := range ids {
		if i >= len(asign) {
			break
		}
		u := usuarios[id]
		g := &grupos[asign[i]]
		g.usuarios++
		for d, n := range u.visitas {
			g.destinos[d] += n
		}
		for ad, n := range u.impresiones {
			g.tipos[cat[ad].Categoria] += n
		}
		g.actividad += float64(u.eventos)
		g.ctr += u.ctr()
		g.ms += u.permanencia()
	}
	personas := make([]Persona, 0, k)
	for i, g := range grupos {
		if g.usuarios == 0 {
			continue
		}
		destinoTop := topClave(g.destinos)
		tipoTop := topClave(g.tipos)
		etiqueta, desc := etiquetarPersona(destinoTop, tipoTop, g.actividad/float64(g.usuarios), g.ctr/float64(g.usuarios))
		personas = append(personas, Persona{
			ID:            i,
			Etiqueta:      etiqueta,
			Descripcion:   desc,
			Usuarios:      g.usuarios,
			DestinoTop:    nombreDestino(destinoTop),
			TipoTop:       tipoTop,
			Actividad:     math.Round(g.actividad/float64(g.usuarios)*10) / 10,
			Ctr:           g.ctr / float64(g.usuarios),
			PermanenciaMs: g.ms / int64(g.usuarios),
		})
	}
	sort.Slice(personas, func(i, j int) bool { return personas[i].Usuarios > personas[j].Usuarios })
	return personas
}

func topClave(m map[string]int) string {
	mejor, max := "", 0
	for k, v := range m {
		if v > max {
			mejor, max = k, v
		}
	}
	return mejor
}

func etiquetarPersona(destino, tipo string, actividad, ctr float64) (string, string) {
	switch tipo {
	case "food":
		return "Cazador gastronómico", "Se inclina por anuncios de comida y zonas de restaurantes."
	case "mall":
		return "Comprador de centro comercial", "Responde a promociones de tiendas y centros comerciales."
	case "event":
		return "Buscador de eventos", "Se interesa por actividades y ferias cercanas."
	}
	if actividad >= 8 {
		return "Usuario frecuente", "Alta interacción: consulta rutas y anuncios con regularidad."
	}
	if ctr >= 0.2 {
		return "Explorador promocional", "Hace clic en una proporción alta de los anuncios que ve."
	}
	if destino != "" {
		return "Ruta " + nombreDestino(destino), "Concentra su actividad en ese destino."
	}
	return "Explorador", "Uso general del tótem sin una preferencia dominante."
}

func filtrarEventosRango(eventos []Evento, desde, hasta time.Time) []Evento {
	if desde.IsZero() && hasta.IsZero() {
		return append([]Evento(nil), eventos...)
	}
	out := make([]Evento, 0, len(eventos))
	for _, e := range eventos {
		if !desde.IsZero() && e.T.Before(desde) {
			continue
		}
		if !hasta.IsZero() && !e.T.Before(hasta) {
			continue
		}
		out = append(out, e)
	}
	return out
}

func metricasComparativoEventos(eventos []Evento) (ev, ses, usr, imp, clk int) {
	usuarios := map[string]bool{}
	for _, e := range eventos {
		ev++
		if e.Usuario != "" {
			usuarios[e.Usuario] = true
		}
		switch e.Tipo {
		case "sesion":
			ses++
		case "anuncio_impresion":
			imp++
		case "anuncio_click", "anuncio_info":
			clk++
		}
	}
	return ev, ses, len(usuarios), imp, clk
}

func calcularComparativoEventos(cur, prev []Evento, etiquetaPeriodo string) []KpiDelta {
	curEv, curSes, curUsr, curImp, curClk := metricasComparativoEventos(cur)
	prevEv, prevSes, prevUsr, prevImp, prevClk := metricasComparativoEventos(prev)
	curCtr, prevCtr := 0.0, 0.0
	if curImp > 0 {
		curCtr = float64(curClk) / float64(curImp)
	}
	if prevImp > 0 {
		prevCtr = float64(prevClk) / float64(prevImp)
	}
	mk := func(id, et, formato string, curV, prevV float64) KpiDelta {
		delta := 0.0
		if prevV != 0 {
			delta = (curV - prevV) / math.Abs(prevV)
		} else if curV > 0 {
			delta = 1
		}
		return KpiDelta{ID: id, Etiqueta: et, Valor: curV, Anterior: prevV, Delta: delta, Formato: formato}
	}
	et := etiquetaPeriodo
	if strings.TrimSpace(et) == "" {
		et = "periodo anterior"
	}
	return []KpiDelta{
		mk("eventos", "Eventos ("+et+")", "numero", float64(curEv), float64(prevEv)),
		mk("sesiones", "Sesiones ("+et+")", "numero", float64(curSes), float64(prevSes)),
		mk("usuarios", "Usuarios ("+et+")", "numero", float64(curUsr), float64(prevUsr)),
		mk("ctr", "CTR ("+et+")", "porcentaje", curCtr, prevCtr),
	}
}

func calcularTiempoReal(todos []Evento, ventana time.Duration, cat map[string]catalogo) TiempoReal {
	ahora := time.Now().In(zonaCaracas)
	desde := ahora.Add(-ventana)
	tr := TiempoReal{
		VentanaMinutos: int(ventana.Minutes()),
		Desde:          desde.Format("2006-01-02 15:04:05"),
		Hasta:          ahora.Format("2006-01-02 15:04:05"),
		PorTipo:        []MetricaCanal{},
		Anuncios:       []MetricaAnuncioRT{},
		Destinos:       []MetricaDestinoRT{},
		Minutos:        []MinutoRT{},
	}
	usuarios := map[string]bool{}
	tipos := map[string]*MetricaCanal{}
	usuariosTipo := map[string]map[string]bool{}
	anuncios := map[string]*MetricaAnuncioRT{}
	destinosMap := map[string]*MetricaDestinoRT{}
	minutos := map[string]int{}
	ultimo := time.Time{}

	for _, e := range todos {
		if e.T.Before(desde) {
			continue
		}
		tr.Eventos++
		if e.T.After(ultimo) {
			ultimo = e.T
		}
		if e.Usuario != "" {
			usuarios[e.Usuario] = true
		}
		if e.Tipo == "sesion" {
			tr.Sesiones++
		}
		m := tipos[e.Tipo]
		if m == nil {
			m = &MetricaCanal{Canal: e.Tipo}
			tipos[e.Tipo] = m
		}
		m.Eventos++
		if e.Usuario != "" {
			if usuariosTipo[e.Tipo] == nil {
				usuariosTipo[e.Tipo] = map[string]bool{}
			}
			usuariosTipo[e.Tipo][e.Usuario] = true
		}
		if e.Anuncio != "" {
			ar := anuncios[e.Anuncio]
			if ar == nil {
				tit := cat[e.Anuncio].Titulo
				if tit == "" {
					tit = e.Anuncio
				}
				ar = &MetricaAnuncioRT{ID: e.Anuncio, Titulo: tit}
				anuncios[e.Anuncio] = ar
			}
			ar.Eventos++
			if e.Tipo == "anuncio_click" || e.Tipo == "anuncio_info" {
				ar.Clicks++
			}
		}
		if e.Destino != "" {
			dr := destinosMap[e.Destino]
			if dr == nil {
				nom := nombreDestino(e.Destino)
				dr = &MetricaDestinoRT{ID: e.Destino, Nombre: nom}
				destinosMap[e.Destino] = dr
			}
			dr.Eventos++
		}
		minKey := e.T.In(zonaCaracas).Format("15:04")
		minutos[minKey]++
	}

	tr.UsuariosActivos = len(usuarios)
	if !ultimo.IsZero() {
		tr.UltimoEvento = ultimo.In(zonaCaracas).Format("2006-01-02 15:04:05")
	}
	mins := ventana.Minutes()
	if mins > 0 {
		tr.EventosPorMinuto = math.Round((float64(tr.Eventos)/mins)*100) / 100
	}

	for k, m := range tipos {
		m.Usuarios = len(usuariosTipo[k])
		tr.PorTipo = append(tr.PorTipo, *m)
	}
	sort.Slice(tr.PorTipo, func(i, j int) bool { return tr.PorTipo[i].Eventos > tr.PorTipo[j].Eventos })
	if len(tr.PorTipo) > 12 {
		tr.PorTipo = tr.PorTipo[:12]
	}
	for _, a := range anuncios {
		tr.Anuncios = append(tr.Anuncios, *a)
	}
	sort.Slice(tr.Anuncios, func(i, j int) bool { return tr.Anuncios[i].Eventos > tr.Anuncios[j].Eventos })
	if len(tr.Anuncios) > 8 {
		tr.Anuncios = tr.Anuncios[:8]
	}
	for _, d := range destinosMap {
		tr.Destinos = append(tr.Destinos, *d)
	}
	sort.Slice(tr.Destinos, func(i, j int) bool { return tr.Destinos[i].Eventos > tr.Destinos[j].Eventos })
	if len(tr.Destinos) > 8 {
		tr.Destinos = tr.Destinos[:8]
	}
	// Build minute buckets for the full window
	buckets := int(ventana.Minutes())
	if buckets < 1 {
		buckets = 1
	}
	for i := buckets - 1; i >= 0; i-- {
		t := ahora.Add(-time.Duration(i) * time.Minute)
		k := t.Format("15:04")
		tr.Minutos = append(tr.Minutos, MinutoRT{Minuto: k, Eventos: minutos[k]})
	}
	return tr
}

// ===================== Sesiones del panel =====================

func (a *Analitica) nuevaSesionAdmin() string {
	tok := nuevoToken()
	a.mu.Lock()
	a.sesiones[tok] = time.Now().Add(8 * time.Hour)
	a.mu.Unlock()
	return tok
}

func (a *Analitica) validarAdmin(token string) bool {
	if token == "" {
		return false
	}
	if a.tokenDirectoValido(token) {
		return true
	}
	a.mu.Lock()
	defer a.mu.Unlock()
	for t, exp := range a.sesiones {
		if time.Now().After(exp) {
			delete(a.sesiones, t)
			continue
		}
		if subtle.ConstantTimeCompare([]byte(t), []byte(token)) == 1 {
			return true
		}
	}
	return false
}

func (a *Analitica) cerrarAdmin(token string) {
	a.mu.Lock()
	delete(a.sesiones, token)
	a.mu.Unlock()
}

func tokenAdmin(r *http.Request) string {
	a := r.Header.Get("Authorization")
	if strings.HasPrefix(a, "Bearer ") {
		return strings.TrimPrefix(a, "Bearer ")
	}
	return ""
}

// ===================== Handlers =====================

func (s *Servidor) registrarRutasAnalitica(mux *http.ServeMux) {
	mux.HandleFunc("POST /api/analitica/evento", s.handleEvento)
	mux.HandleFunc("POST /api/admin/login", s.handleAdminLogin)
	mux.HandleFunc("POST /api/admin/logout", s.handleAdminLogout)
	mux.HandleFunc("POST /api/admin/keys/rotate", s.handleAdminKeyRotate)
	mux.HandleFunc("GET /api/admin/analitica", s.handleAdminAnalitica)
	mux.HandleFunc("GET /api/admin/export", s.handleAdminExport)
	mux.HandleFunc("GET /api/admin/users", s.handleAdminUsers)
	mux.HandleFunc("POST /api/admin/users/clear", s.handleAdminUsersClear)
	mux.HandleFunc("GET /api/admin/totp/setup", s.handleAdminTOTPSetup)
	mux.HandleFunc("POST /api/admin/totp/confirm", s.handleAdminTOTPConfirm)
	mux.HandleFunc("GET /admin", func(w http.ResponseWriter, r *http.Request) {
		http.Redirect(w, r, "/admin/", http.StatusMovedPermanently)
	})
	mux.HandleFunc("GET /admin/", s.handleAdminUI)
}

func (s *Servidor) handleEvento(w http.ResponseWriter, r *http.Request) {
	if s.Analitica == nil {
		escribirError(w, http.StatusServiceUnavailable, "analitica no disponible")
		return
	}
	r.Body = http.MaxBytesReader(w, r.Body, 1<<14)
	var req struct {
		Tipo      string  `json:"tipo"`
		Destino   string  `json:"destino"`
		Anuncio   string  `json:"anuncio"`
		Categoria string  `json:"categoria"`
		Modo      string  `json:"modo"`
		Intencion string  `json:"intencion"`
		Etiqueta  string  `json:"etiqueta"`
		Seccion   string  `json:"seccion"`
		Valor     float64 `json:"valor"`
		Ms        int64   `json:"ms"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		escribirError(w, http.StatusBadRequest, "evento invalido")
		return
	}
	u := s.Auth.ValidarSesion(tokenBearer(r))
	if u == nil {
		escribirError(w, http.StatusUnauthorized, "sesion requerida")
		return
	}
	s.Analitica.Registrar(Evento{
		Tipo: req.Tipo, Usuario: u.ID, Destino: req.Destino, Anuncio: req.Anuncio,
		Categoria: req.Categoria, Modo: req.Modo, Intencion: req.Intencion,
		Etiqueta: req.Etiqueta, Seccion: req.Seccion, Valor: req.Valor, Ms: req.Ms,
	})
	escribirJSON(w, http.StatusAccepted, map[string]any{"ok": true})
}

func (s *Servidor) handleAdminLogin(w http.ResponseWriter, r *http.Request) {
	if s.Analitica == nil {
		escribirError(w, http.StatusServiceUnavailable, "analitica no disponible")
		return
	}
	if !s.limit.permitir(ipDe(r)+"|admin-login", 8, time.Minute) {
		escribirError(w, http.StatusTooManyRequests, "demasiados intentos")
		return
	}
	r.Body = http.MaxBytesReader(w, r.Body, 1<<13)
	var req struct {
		Usuario string `json:"usuario"`
		Clave   string `json:"clave"`
		Code    string `json:"code"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		escribirError(w, http.StatusBadRequest, "cuerpo invalido")
		return
	}
	okUser := subtle.ConstantTimeCompare([]byte(req.Usuario), []byte(s.Analitica.adminUser)) == 1
	okPass := argon2Verify(req.Clave, s.Analitica.adminHash)
	claveFallo := ipDe(r) + "|admin"
	if s.Auth != nil {
		if rest := s.Auth.Fallos().restante(claveFallo); rest > 0 {
			w.Header().Set("Retry-After", "60")
			escribirError(w, http.StatusTooManyRequests, "demasiados intentos; bloqueo temporal")
			return
		}
	}
	if !okUser || !okPass {
		if s.Auth != nil { s.Auth.Fallos().fallo(claveFallo); s.Auth.Auditar("admin_login_failed", "", ipDe(r), "denied", "", "") }
		time.Sleep(300 * time.Millisecond)
		escribirError(w, http.StatusUnauthorized, "credenciales invalidas")
		return
	}
	// Si admin TOTP está confirmado, se exige código. Si no, credenciales siguen funcionando (bootstrap).
	s.Analitica.mu.Lock()
	totpConfirmed := s.Analitica.adminTOTPConfirmed
	totpEnc := s.Analitica.adminTOTPEnc
	s.Analitica.mu.Unlock()
	if totpConfirmed {
		if strings.TrimSpace(req.Code) == "" {
			escribirJSON(w, http.StatusUnauthorized, map[string]any{"error": "codigo requerido", "totp_required": true})
			return
		}
		b32, err := decryptGCM(s.Analitica.clave, totpEnc)
		secret, err2 := base32NoPad.DecodeString(b32)
		if err != nil || err2 != nil || !verifyTOTP(secret, req.Code, totpWindow, totpPeriod, totpDigits, "SHA1") {
			if s.Auth != nil { s.Auth.Fallos().fallo(claveFallo); s.Auth.Auditar("admin_totp_failed", "", ipDe(r), "denied", "", "") }
			escribirError(w, http.StatusUnauthorized, "codigo invalido")
			return
		}
	}
	if s.Auth != nil { s.Auth.Fallos().exito(claveFallo); s.Auth.Auditar("admin_login", "", ipDe(r), "ok", "", "") }
	w.Header().Set("Cache-Control", "no-store")
	token := s.Analitica.nuevaSesionAdmin()
	escribirJSON(w, http.StatusOK, map[string]any{"token": token, "expira_horas": 8, "totp_confirmed": totpConfirmed})
}

func (s *Servidor) handleAdminLogout(w http.ResponseWriter, r *http.Request) {
	if s.Analitica != nil {
		s.Analitica.cerrarAdmin(tokenAdmin(r))
	}
	escribirJSON(w, http.StatusOK, map[string]any{"ok": true})
}

func (s *Servidor) handleAdminKeyRotate(w http.ResponseWriter, r *http.Request) {
	if s.Analitica == nil || s.Auth == nil {
		escribirError(w, http.StatusServiceUnavailable, "no disponible")
		return
	}
	if !s.Analitica.validarAdmin(tokenAdmin(r)) {
		escribirError(w, http.StatusUnauthorized, "sesion requerida")
		return
	}
	kid, err := s.Auth.RotarFirma()
	if err != nil {
		escribirError(w, http.StatusInternalServerError, "no se pudo rotar")
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	escribirJSON(w, http.StatusOK, map[string]any{"rotated": true, "kid": kid})
}

func (s *Servidor) handleAdminAnalitica(w http.ResponseWriter, r *http.Request) {
	if s.Analitica == nil {
		escribirError(w, http.StatusServiceUnavailable, "analitica no disponible")
		return
	}
	if !s.Analitica.validarAdmin(tokenAdmin(r)) {
		escribirError(w, http.StatusUnauthorized, "sesion de analitica requerida")
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	escribirJSON(w, http.StatusOK, s.snapshotAnaliticaRango(r))
}

func (s *Servidor) handleAdminExport(w http.ResponseWriter, r *http.Request) {
	if s.Analitica == nil {
		escribirError(w, http.StatusServiceUnavailable, "analitica no disponible")
		return
	}
	if !s.Analitica.validarAdmin(tokenAdmin(r)) {
		escribirError(w, http.StatusUnauthorized, "sesion requerida")
		return
	}
	formato := strings.ToLower(strings.TrimSpace(r.URL.Query().Get("formato")))
	if formato == "" {
		formato = "json"
	}
	tipo := strings.ToLower(strings.TrimSpace(r.URL.Query().Get("tipo")))
	if tipo == "" {
		tipo = "eventos"
	}
	w.Header().Set("Cache-Control", "no-store")

	rc := parseRangoConsulta(r)
	snap := s.snapshotAnaliticaRango(r)
	var rows [][]string
	sufijoRango := ""
	if snap.Rango.ID != "" && snap.Rango.ID != "30d" {
		sufijoRango = "_" + snap.Rango.ID
	}
	filename := "analitica_" + tipo + sufijoRango

	switch tipo {
	case "resumen":
		filename = "analitica_resumen" + sufijoRango
		rows = [][]string{{"metrica", "valor"}}
		t := snap.Totales
		rows = append(rows,
			[]string{"rango", snap.Rango.Etiqueta},
			[]string{"desde", snap.Rango.Desde},
			[]string{"hasta", snap.Rango.Hasta},
			[]string{"usuarios_registrados", strconv.Itoa(t.UsuariosRegistrados)},
			[]string{"usuarios_activos", strconv.Itoa(t.UsuariosActivos)},
			[]string{"sesiones", strconv.Itoa(t.Sesiones)},
			[]string{"eventos", strconv.Itoa(t.Eventos)},
			[]string{"impresiones", strconv.Itoa(t.Impresiones)},
			[]string{"vistas", strconv.Itoa(t.Vistas)},
			[]string{"clicks", strconv.Itoa(t.Clicks)},
			[]string{"ctr", fmt.Sprintf("%.6f", t.Ctr)},
			[]string{"permanencia_ms", strconv.FormatInt(t.PermanenciaMs, 10)},
			[]string{"retencion", fmt.Sprintf("%.6f", t.Retencion)},
			[]string{"cobertura_destinos", strconv.Itoa(t.CoberturaDestinos)},
			[]string{"busquedas", strconv.Itoa(t.Busquedas)},
			[]string{"interacciones_ui", strconv.Itoa(t.InteraccionesUI)},
			[]string{"errores_ui", strconv.Itoa(t.ErroresUI)},
			[]string{"duracion_sesion_ms", strconv.FormatInt(t.DuracionSesionMs, 10)},
		)
	case "anuncios":
		rows = [][]string{{"id", "titulo", "categoria", "impresiones", "vistas", "clicks", "ctr", "permanencia_ms", "usuarios"}}
		for _, a := range snap.Anuncios {
			rows = append(rows, []string{a.ID, a.Titulo, a.Categoria, strconv.Itoa(a.Impresiones), strconv.Itoa(a.Vistas), strconv.Itoa(a.Clicks), fmt.Sprintf("%.6f", a.Ctr), strconv.FormatInt(a.PermanenciaMs, 10), strconv.Itoa(a.Usuarios)})
		}
	case "destinos":
		rows = [][]string{{"id", "nombre", "visitas", "usuarios", "rutas", "share"}}
		for _, d := range snap.Destinos {
			rows = append(rows, []string{d.ID, d.Nombre, strconv.Itoa(d.Visitas), strconv.Itoa(d.Usuarios), strconv.Itoa(d.Rutas), fmt.Sprintf("%.6f", d.Share)})
		}
	case "usuarios":
		rows = [][]string{{"id", "segmento", "sesiones", "eventos", "destino_top", "anuncio_top", "tipo_top", "ctr", "permanencia_ms", "ultima"}}
		for _, u := range snap.Usuarios {
			rows = append(rows, []string{u.ID, u.Segmento, strconv.Itoa(u.Sesiones), strconv.Itoa(u.Eventos), u.DestinoTop, u.AnuncioTop, u.TipoTop, fmt.Sprintf("%.6f", u.Ctr), strconv.FormatInt(u.PermanenciaMs, 10), u.Ultima})
		}
	case "serie":
		rows = [][]string{{"dia", "sesiones", "eventos", "usuarios", "impresiones", "clicks"}}
		for _, p := range snap.SerieDiaria {
			rows = append(rows, []string{p.Dia, strconv.Itoa(p.Sesiones), strconv.Itoa(p.Eventos), strconv.Itoa(p.Usuarios), strconv.Itoa(p.Impresiones), strconv.Itoa(p.Clicks)})
		}
	case "eventos":
		s.Analitica.mu.Lock()
		eventos := filtrarEventosRango(append([]Evento(nil), s.Analitica.eventos...), rc.desde, rc.hasta)
		s.Analitica.mu.Unlock()
		if formato == "json" {
			anon := make([]Evento, len(eventos))
			for i, e := range eventos {
				e.Usuario = s.Analitica.seudonimo(e.Usuario)
				anon[i] = e
			}
			w.Header().Set("Content-Type", "application/json; charset=utf-8")
			w.Header().Set("Content-Disposition", "attachment; filename="+filename+".json")
			_ = json.NewEncoder(w).Encode(anon)
			return
		}
		rows = [][]string{{"t", "tipo", "usuario", "destino", "anuncio", "categoria", "modo", "ms", "intencion", "etiqueta", "seccion", "valor", "hora", "dia", "fuente"}}
		for _, e := range eventos {
			rows = append(rows, []string{e.T.Format(time.RFC3339), e.Tipo, s.Analitica.seudonimo(e.Usuario), e.Destino, e.Anuncio, e.Categoria, e.Modo, strconv.FormatInt(e.Ms, 10), e.Intencion, e.Etiqueta, e.Seccion, fmt.Sprintf("%.4f", e.Valor), strconv.Itoa(e.Hora), e.Dia, e.Fuente})
		}
	default:
		escribirError(w, http.StatusBadRequest, "tipo de export invalido")
		return
	}

	if formato == "csv" {
		var buf bytes.Buffer
		cw := csv.NewWriter(&buf)
		for _, row := range rows {
			_ = cw.Write(row)
		}
		cw.Flush()
		w.Header().Set("Content-Type", "text/csv; charset=utf-8")
		w.Header().Set("Content-Disposition", "attachment; filename="+filename+".csv")
		_, _ = w.Write(buf.Bytes())
		return
	}
	if formato == "json" {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		w.Header().Set("Content-Disposition", "attachment; filename="+filename+".json")
		// convertir rows a objetos
		if len(rows) == 0 {
			_ = json.NewEncoder(w).Encode([]any{})
			return
		}
		headers := rows[0]
		out := make([]map[string]string, 0, len(rows)-1)
		for _, r := range rows[1:] {
			obj := map[string]string{}
			for i, h := range headers {
				if i < len(r) {
					obj[h] = r[i]
				}
			}
			out = append(out, obj)
		}
		_ = json.NewEncoder(w).Encode(out)
		return
	}
	escribirError(w, http.StatusBadRequest, "formato invalido")
}

func (s *Servidor) handleAdminUsers(w http.ResponseWriter, r *http.Request) {
	if s.Analitica == nil || s.Auth == nil { escribirError(w, http.StatusServiceUnavailable, "no disponible"); return }
	if !s.Analitica.validarAdmin(tokenAdmin(r)) { escribirError(w, http.StatusUnauthorized, "sesion requerida"); return }
	w.Header().Set("Cache-Control", "no-store")
	escribirJSON(w, http.StatusOK, map[string]any{"users": s.Auth.ListarUsuarios()})
}

func (s *Servidor) handleAdminUsersClear(w http.ResponseWriter, r *http.Request) {
	if s.Analitica == nil || s.Auth == nil { escribirError(w, http.StatusServiceUnavailable, "no disponible"); return }
	if !s.Analitica.validarAdmin(tokenAdmin(r)) { escribirError(w, http.StatusUnauthorized, "sesion requerida"); return }
	n := s.Auth.BorrarTodosUsuarios()
	s.Auth.Auditar("admin_users_cleared", "", ipDe(r), "ok", "", fmt.Sprintf("%d", n))
	w.Header().Set("Cache-Control", "no-store")
	escribirJSON(w, http.StatusOK, map[string]any{"cleared": n})
}

func (s *Servidor) handleAdminTOTPSetup(w http.ResponseWriter, r *http.Request) {
	if s.Analitica == nil { escribirError(w, http.StatusServiceUnavailable, "analitica no disponible"); return }
	if !s.Analitica.validarAdmin(tokenAdmin(r)) { escribirError(w, http.StatusUnauthorized, "sesion requerida"); return }
	secret, err := generateTOTPSecret()
	if err != nil { escribirError(w, http.StatusInternalServerError, "no se pudo generar secreto"); return }
	cifrado, err := encryptGCM(s.Analitica.clave, base32Secret(secret))
	if err != nil { escribirError(w, http.StatusInternalServerError, "no se pudo cifrar secreto"); return }
	s.Analitica.mu.Lock()
	s.Analitica.adminTOTPEnc = cifrado
	s.Analitica.adminTOTPConfirmed = false
	_ = s.Analitica.guardarAdminConfig()
	s.Analitica.mu.Unlock()
	uri := otpauthURI("Parada Inteligente Admin", s.Analitica.adminUser+" - [Parada Inteligente Admin]", secret, "SHA1")
	qr, _ := qrPNGDataURL(uri)
	w.Header().Set("Cache-Control", "no-store")
	escribirJSON(w, http.StatusOK, map[string]any{"otpauth_uri": uri, "qr_png_data_url": qr})
}

func (s *Servidor) handleAdminTOTPConfirm(w http.ResponseWriter, r *http.Request) {
	if s.Analitica == nil { escribirError(w, http.StatusServiceUnavailable, "analitica no disponible"); return }
	if !s.Analitica.validarAdmin(tokenAdmin(r)) { escribirError(w, http.StatusUnauthorized, "sesion requerida"); return }
	r.Body = http.MaxBytesReader(w, r.Body, 1<<12)
	var req struct { Code string `json:"code"` }
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil { escribirError(w, http.StatusBadRequest, "cuerpo invalido"); return }
	s.Analitica.mu.Lock()
	enc := s.Analitica.adminTOTPEnc
	s.Analitica.mu.Unlock()
	b32, err := decryptGCM(s.Analitica.clave, enc)
	secret, err2 := base32NoPad.DecodeString(b32)
	if err != nil || err2 != nil || !verifyTOTP(secret, req.Code, totpWindow, totpPeriod, totpDigits, "SHA1") {
		escribirError(w, http.StatusUnauthorized, "codigo invalido"); return
	}
	s.Analitica.mu.Lock()
	s.Analitica.adminTOTPConfirmed = true
	_ = s.Analitica.guardarAdminConfig()
	s.Analitica.mu.Unlock()
	w.Header().Set("Cache-Control", "no-store")
	escribirJSON(w, http.StatusOK, map[string]any{"confirmed": true})
}

func (s *Servidor) handleAdminUI(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("X-Robots-Tag", "noindex, nofollow")
	w.Header().Set("Cache-Control", "no-cache")
	http.ServeFile(w, r, filepath.Join(s.StaticDir, "admin.html"))
}
