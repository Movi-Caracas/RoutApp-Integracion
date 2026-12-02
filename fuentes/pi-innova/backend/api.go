package main

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"log"
	"math"
	"net/http"
	"os"
	"path/filepath"
	"sort"
	"strconv"
	"strings"
	"time"
)

type Servidor struct {
	Grafo      *Graph
	Ollama     *Ollama
	StaticDir  string
	MapaRuta   string
	DolarFile  string
	Version    string
	ModeloIA   string
	OllamaBase string
	Auth       *Auth
	FaceID     ProveedorFaceID
	Analitica  *Analitica
	AdsFile    string
	MetroFile    string
	MetrobusFile string
	BusFile      string
	PoiFile      string
	Places     *placesCache
	Directorio []Place
	limit      *limitador
	SensorUS   *SensorUltrasonico
	ChatLog    *ChatLog
}

type destino struct {
	ID     string
	Nombre string
	Lat    float64
	Lng    float64
}

var destinos = map[string]destino{
	"chacao":          {ID: "chacao", Nombre: "Chacao", Lat: 10.493031, Lng: -66.854536},
	"plaza_venezuela": {ID: "plaza_venezuela", Nombre: "Plaza Venezuela", Lat: 10.496234, Lng: -66.881876},
	"la_hoyada":       {ID: "la_hoyada", Nombre: "La Hoyada", Lat: 10.5056, Lng: -66.9185},
	"sabana_grande":   {ID: "sabana_grande", Nombre: "Sabana Grande", Lat: 10.495355, Lng: -66.876524},
	"las_mercedes":    {ID: "las_mercedes", Nombre: "Las Mercedes", Lat: 10.4805, Lng: -66.8585},
	"coche":           {ID: "coche", Nombre: "Coche", Lat: 10.447824, Lng: -66.923477},
	"los_simbolos":    {ID: "los_simbolos", Nombre: "Los Símbolos", Lat: 10.4825, Lng: -66.8935},
	"el_valle":        {ID: "el_valle", Nombre: "El Valle", Lat: 10.468466, Lng: -66.904964},
	"ucv":             {ID: "ucv", Nombre: "UCV - Ciudad Universitaria", Lat: 10.4896, Lng: -66.8906},
}

var totemActual = Point{Lat: 10.493031, Lng: -66.854536}

func (s *Servidor) rutas(mux *http.ServeMux) {
	mux.HandleFunc("GET /api/salud", s.handleSalud)
	mux.HandleFunc("GET /api/configuracion", s.handleConfiguracion)
	mux.HandleFunc("GET /api/sensores/ultrasonico", s.handleSensorUltrasonico)
	mux.HandleFunc("GET /api/rutas", s.handleRuta)
	mux.HandleFunc("GET /api/mapa", s.handleMapa)
	mux.HandleFunc("GET /api/dolar", s.handleDolar)
	mux.HandleFunc("GET /api/dolar/oficial", s.handleDolarOficial)
	mux.HandleFunc("GET /api/places", s.handlePlacesNearby)
	mux.HandleFunc("GET /api/metro", s.handleMetro)
	mux.HandleFunc("GET /api/metrobus", s.handleMetrobus)
	mux.HandleFunc("GET /api/bus", s.handleBus)
	mux.HandleFunc("GET /api/pois", s.handlePois)
	mux.HandleFunc("GET /api/chat/salud", s.handleChatSalud)
	mux.HandleFunc("POST /api/chat", s.handleChat)
	mux.HandleFunc("GET /api/tts", s.handleTTS)
	mux.HandleFunc("GET /api/debug/logs", s.handleDebugObtener)
	mux.HandleFunc("POST /api/debug/log", s.handleDebugPublicar)
	mux.HandleFunc("GET /api/anuncios", s.handleAnuncios)
	mux.HandleFunc("GET /api/anuncios/qr", s.handleAnuncioQR)
	mux.HandleFunc("GET /api/ad-videos", s.handleAdVideos)
	mux.HandleFunc("GET /ad-videos/", s.handleAdVideoFile)
	s.registrarAuth(mux)
	s.registrarRutasAnalitica(mux)
	mux.HandleFunc("/ui/", s.handleUI)
	mux.HandleFunc("/", func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/" {
			http.NotFound(w, r)
			return
		}
		http.Redirect(w, r, "/ui/", http.StatusFound)
	})
}

func (s *Servidor) handleSalud(w http.ResponseWriter, _ *http.Request) {
	escribirJSON(w, http.StatusOK, map[string]any{
		"estado":  "ok",
		"version": s.Version,
		"mapa":    "osm-local",
	})
}

func (s *Servidor) handleConfiguracion(w http.ResponseWriter, _ *http.Request) {
	escribirJSON(w, http.StatusOK, map[string]any{
		"version":     s.Version,
		"modelo_ia":   s.ModeloIA,
		"ollama":      s.OllamaBase,
		"mapa":        s.MapaRuta,
		"dolar":       "dolarapi.com",
		"fuente_ruta": "osm-local",
	})
}

func (s *Servidor) handleSensorUltrasonico(w http.ResponseWriter, _ *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	if s.SensorUS == nil {
		escribirJSON(w, http.StatusOK, EstadoSensorUltrasonico{
			OK:         false,
			Habilitado: false,
			EdadMs:     -1,
			Error:      "sensor ultrasónico no inicializado",
		})
		return
	}
	escribirJSON(w, http.StatusOK, s.SensorUS.Estado())
}

func (s *Servidor) handleMapa(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "public, max-age=3600")
	// Serve pre-filtered map data: major streets + stops. Keeps payload manageable.
	type outStreet struct {
		Clase  string      `json:"clase"`
		Puntos [][]float64 `json:"puntos"`
		Nombre string      `json:"nombre,omitempty"`
	}
	type outStop struct {
		Nombre string  `json:"nombre"`
		Lat    float64 `json:"lat"`
		Lng    float64 `json:"lng"`
		Tipo   string  `json:"tipo"`
	}
	type outMap struct {
		Limites Bounds      `json:"limites"`
		Calles  []outStreet `json:"calles"`
		Paradas []outStop   `json:"paradas"`
	}
	// Read raw map file once-cached on server; for simplicity read and filter.
	datos, err := os.ReadFile(s.MapaRuta)
	if err != nil {
		escribirError(w, 500, "mapa no disponible")
		return
	}
	var raw struct {
		Limites Bounds `json:"limites"`
		Calles  []struct {
			Clase  string      `json:"clase"`
			Nombre string      `json:"nombre"`
			Puntos [][]float64 `json:"puntos"`
		} `json:"calles"`
		Paradas []struct {
			Nombre string  `json:"nombre"`
			Lat    float64 `json:"lat"`
			Lng    float64 `json:"lng"`
			Tipo   string  `json:"tipo"`
		} `json:"paradas"`
	}
	if err := json.Unmarshal(datos, &raw); err != nil {
		escribirError(w, 500, "mapa invalido")
		return
	}
	allow := map[string]bool{"motorway": true, "trunk": true, "primary": true, "secondary": true, "tertiary": true}
	calles := make([]outStreet, 0, 2048)
	for _, c := range raw.Calles {
		if !allow[c.Clase] {
			continue
		}
		// downsample points for payload
		pts := c.Puntos
		if len(pts) > 40 {
			step := len(pts)/40 + 1
			slim := make([][]float64, 0, 42)
			for i := 0; i < len(pts); i += step {
				slim = append(slim, pts[i])
			}
			if len(slim) == 0 || slim[len(slim)-1][0] != pts[len(pts)-1][0] {
				slim = append(slim, pts[len(pts)-1])
			}
			pts = slim
		}
		calles = append(calles, outStreet{Clase: c.Clase, Puntos: pts, Nombre: c.Nombre})
	}
	paradas := make([]outStop, 0, len(raw.Paradas))
	for _, p := range raw.Paradas {
		if p.Nombre == "" {
			continue
		}
		paradas = append(paradas, outStop{Nombre: p.Nombre, Lat: p.Lat, Lng: p.Lng, Tipo: p.Tipo})
	}
	escribirJSON(w, 200, outMap{Limites: raw.Limites, Calles: calles, Paradas: paradas})
}

func (s *Servidor) handleMetro(w http.ResponseWriter, _ *http.Request) {
	ruta := s.MetroFile
	if ruta == "" {
		ruta = filepath.Join("data", "maps", "metro_wiki.json")
	}
	datos, err := os.ReadFile(ruta)
	if err != nil {
		escribirJSON(w, http.StatusOK, map[string]any{"lineas": []any{}, "resumen": map[string]any{"lineas": 0, "estaciones": 0}})
		return
	}
	w.Header().Set("Cache-Control", "public, max-age=300")
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	_, _ = w.Write(datos)
}

func (s *Servidor) handleMetrobus(w http.ResponseWriter, _ *http.Request) {
	ruta := s.MetrobusFile
	if ruta == "" {
		ruta = filepath.Join("data", "maps", "metrobus_rutas.json")
	}
	datos, err := os.ReadFile(ruta)
	if err != nil {
		escribirJSON(w, http.StatusOK, map[string]any{"lineas": []any{}, "resumen": map[string]any{"lineas": 0, "rutas": 0}})
		return
	}
	w.Header().Set("Cache-Control", "public, max-age=300")
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	_, _ = w.Write(datos)
}

func (s *Servidor) handleBus(w http.ResponseWriter, _ *http.Request) {
	ruta := s.BusFile
	if ruta == "" {
		ruta = filepath.Join("data", "maps", "bus_rutas.json")
	}
	datos, err := os.ReadFile(ruta)
	if err != nil {
		escribirJSON(w, http.StatusOK, map[string]any{"lineas": []any{}, "resumen": map[string]any{"lineas": 0, "rutas": 0}})
		return
	}
	w.Header().Set("Cache-Control", "public, max-age=300")
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	_, _ = w.Write(datos)
}

func (s *Servidor) handlePois(w http.ResponseWriter, r *http.Request) {
	ruta := s.PoiFile
	if ruta == "" {
		ruta = filepath.Join("data", "maps", "pois_caracas.json")
	}
	datos, err := os.ReadFile(ruta)
	if err != nil {
		escribirJSON(w, http.StatusOK, map[string]any{"total": 0, "pois": []any{}, "resumen": map[string]any{}})
		return
	}
	var raw struct {
		Total   int               `json:"total"`
		Resumen map[string]int    `json:"resumen"`
		Kinds   map[string]string `json:"kinds"`
		Pois    []map[string]any  `json:"pois"`
	}
	if err := json.Unmarshal(datos, &raw); err != nil {
		escribirError(w, 500, "pois invalidos")
		return
	}
	kind := strings.TrimSpace(strings.ToLower(r.URL.Query().Get("kind")))
	kindsRaw := strings.TrimSpace(strings.ToLower(r.URL.Query().Get("kinds")))
	allowedKinds := map[string]bool{}
	if kindsRaw != "" {
		for _, k := range strings.Split(kindsRaw, ",") {
			k = strings.TrimSpace(k)
			if k != "" {
				allowedKinds[k] = true
			}
		}
	}
	q := normalizar(r.URL.Query().Get("q"))
	limit := 200
	if v := r.URL.Query().Get("limit"); v != "" {
		if n, err := strconv.Atoi(v); err == nil && n > 0 && n <= 1000 {
			limit = n
		}
	}
	latQ, hasLat := 0.0, false
	lngQ, hasLng := 0.0, false
	if v := r.URL.Query().Get("lat"); v != "" {
		if n, err := strconv.ParseFloat(v, 64); err == nil {
			latQ, hasLat = n, true
		}
	}
	if v := r.URL.Query().Get("lng"); v != "" {
		if n, err := strconv.ParseFloat(v, 64); err == nil {
			lngQ, hasLng = n, true
		}
	}
	hasPos := hasLat && hasLng
	radiusM := 0.0
	if v := r.URL.Query().Get("radius_m"); v != "" {
		if n, err := strconv.ParseFloat(v, 64); err == nil && n > 0 {
			radiusM = n
		}
	}

	type poiOut struct {
		item map[string]any
		dist float64
	}
	out := make([]poiOut, 0, limit)
	for _, p := range raw.Pois {
		k, _ := p["kind"].(string)
		if len(allowedKinds) > 0 {
			if !allowedKinds[k] {
				continue
			}
		} else if kind != "" && kind != "all" && k != kind {
			continue
		}
		if q != "" {
			nombre, _ := p["nombre"].(string)
			dir, _ := p["direccion"].(string)
			hay := normalizar(nombre + " " + dir + " " + k)
			if !strings.Contains(hay, q) {
				continue
			}
		}
		d := 0.0
		if hasPos {
			la, _ := p["lat"].(float64)
			ln, _ := p["lng"].(float64)
			d = math.Hypot((la-latQ)*111320, (ln-lngQ)*111320*math.Cos(latQ*math.Pi/180))
			if radiusM > 0 && d > radiusM {
				continue
			}
		}
		out = append(out, poiOut{item: p, dist: d})
	}
	if hasPos {
		sort.Slice(out, func(i, j int) bool { return out[i].dist < out[j].dist })
	}
	if len(out) > limit {
		out = out[:limit]
	}
	pois := make([]map[string]any, 0, len(out))
	for _, o := range out {
		if hasPos {
			o.item["distancia_m"] = math.Round(o.dist)
		}
		pois = append(pois, o.item)
	}
	w.Header().Set("Cache-Control", "public, max-age=300")
	escribirJSON(w, http.StatusOK, map[string]any{
		"total":        len(pois),
		"total_fuente": raw.Total,
		"resumen":      raw.Resumen,
		"kinds":        raw.Kinds,
		"pois":         pois,
	})
}

func (s *Servidor) resumenPoisParaChat() string {
	ruta := s.PoiFile
	if ruta == "" {
		ruta = filepath.Join("data", "maps", "pois_caracas.json")
	}
	datos, err := os.ReadFile(ruta)
	if err != nil || len(datos) == 0 {
		return ""
	}
	var raw struct {
		Total   int               `json:"total"`
		Resumen map[string]int    `json:"resumen"`
		Kinds   map[string]string `json:"kinds"`
	}
	if err := json.Unmarshal(datos, &raw); err != nil || raw.Total == 0 {
		return ""
	}
	type kv struct {
		k string
		v int
	}
	kvs := make([]kv, 0, len(raw.Resumen))
	for k, v := range raw.Resumen {
		kvs = append(kvs, kv{k, v})
	}
	sort.Slice(kvs, func(i, j int) bool { return kvs[i].v > kvs[j].v })
	var sb strings.Builder
	sb.WriteString("\nPOIs locales verificados del mapa (OSM): ")
	sb.WriteString(strconv.Itoa(raw.Total))
	sb.WriteString(" lugares. Categorías: ")
	n := 0
	for _, it := range kvs {
		if n > 0 {
			sb.WriteString(", ")
		}
		label := raw.Kinds[it.k]
		if label == "" {
			label = it.k
		}
		sb.WriteString(label)
		sb.WriteString(" (")
		sb.WriteString(strconv.Itoa(it.v))
		sb.WriteString(")")
		n++
		if n >= 12 {
			sb.WriteString(", ...")
			break
		}
	}
	sb.WriteString(".\n")
	res := sb.String()
	if len(res) > 700 {
		res = res[:700] + "…\n"
	}
	return res
}

func (s *Servidor) resumenMetroParaChat() string {
	ruta := s.MetroFile
	if ruta == "" {
		ruta = filepath.Join("data", "maps", "metro_wiki.json")
	}
	datos, err := os.ReadFile(ruta)
	if err != nil || len(datos) == 0 {
		return ""
	}
	var raw struct {
		Lineas []struct {
			Linea      string `json:"linea"`
			Nombre     string `json:"nombre"`
			Estaciones []struct {
				Nombre        string `json:"nombre"`
				Transferencia bool   `json:"transferencia"`
			} `json:"estaciones"`
		} `json:"lineas"`
	}
	if err := json.Unmarshal(datos, &raw); err != nil || len(raw.Lineas) == 0 {
		return ""
	}
	var sb strings.Builder
	sb.WriteString("\nRed Metro de Caracas (datos locales verificados):\n")
	for _, l := range raw.Lineas {
		nombres := make([]string, 0, len(l.Estaciones))
		for _, e := range l.Estaciones {
			if e.Nombre != "" {
				nombres = append(nombres, e.Nombre)
			}
		}
		if len(nombres) == 0 {
			continue
		}
		sb.WriteString("- Línea ")
		sb.WriteString(l.Linea)
		sb.WriteString(": ")
		sb.WriteString(strings.Join(nombres, ", "))
		sb.WriteString("\n")
	}
	res := sb.String()
	if len(res) > 1800 {
		res = res[:1800] + "…\n"
	}
	return res
}

// resolverPunto acepta el id de un destino, "yo"/"aquí" (la ubicación del
// tótem) o coordenadas "lat,lng". Permite rutas desde donde estoy o entre
// dos puntos cualquiera de la red local.
func (s *Servidor) resolverPunto(ref string) (Point, string, bool) {
	ref = strings.TrimSpace(ref)
	clave := strings.ToLower(normalizar(ref))
	if ref == "" || clave == "yo" || clave == "aqui" || clave == "aquí" || clave == "actual" || clave == "kiosko" || clave == "totem" || clave == "tótem" || clave == "here" || clave == "mi ubicacion" || clave == "mi ubicación" {
		return totemActual, "Aquí (tótem)", true
	}
	if d, ok := destinos[ref]; ok {
		return Point{Lat: d.Lat, Lng: d.Lng}, d.Nombre, true
	}
	if d, ok := destinos[clave]; ok {
		return Point{Lat: d.Lat, Lng: d.Lng}, d.Nombre, true
	}
	// Los lugares del directorio verificado (PBF local) también son extremos
	// válidos de una ruta, no sólo las zonas predefinidas.
	if len(clave) >= 4 {
		for _, p := range s.Directorio {
			nombre := normalizarTexto(p.Name + " " + p.Address)
			if p.ID == ref || nombre == clave || strings.Contains(nombre, clave) {
				return Point{Lat: p.Lat, Lng: p.Lng}, p.Name, true
			}
		}
		for _, d := range destinos {
			if normalizarTexto(d.Nombre) == clave || strings.Contains(clave, normalizarTexto(d.Nombre)) {
				return Point{Lat: d.Lat, Lng: d.Lng}, d.Nombre, true
			}
		}
	}
	partes := strings.Split(ref, ",")
	if len(partes) == 2 {
		lat, e1 := strconv.ParseFloat(strings.TrimSpace(partes[0]), 64)
		lng, e2 := strconv.ParseFloat(strings.TrimSpace(partes[1]), 64)
		if e1 == nil && e2 == nil && lat > -90 && lat < 90 && lng > -180 && lng < 180 {
			return Point{Lat: lat, Lng: lng}, "Ubicación indicada", true
		}
	}
	return Point{}, "", false
}

func (s *Servidor) handleRuta(w http.ResponseWriter, r *http.Request) {
	id := strings.TrimSpace(r.URL.Query().Get("destino"))
	if id == "" {
		id = strings.TrimSpace(r.URL.Query().Get("hasta"))
	}
	if id == "" {
		escribirError(w, http.StatusBadRequest, "falta destino")
		return
	}
	modo := r.URL.Query().Get("modo")
	if modo != "bus" && modo != "walk" && modo != "drive" {
		modo = "bus"
	}
	// El destino también puede ser una coordenada "lat,lng" (lugares marcados
	// desde la búsqueda de lugares cercanos).
	dest, nombreDest, okDest := s.resolverPunto(id)
	if !okDest {
		escribirError(w, http.StatusBadRequest, "destino desconocido")
		return
	}
	desdeRef := strings.TrimSpace(r.URL.Query().Get("desde"))
	desde, nombreDesde, okDesde := s.resolverPunto(desdeRef)
	if !okDesde {
		escribirError(w, http.StatusBadRequest, "origen desconocido")
		return
	}
	detalle, err := s.Grafo.RutaDetallada(desde, dest, modo)
	if err != nil {
		escribirError(w, http.StatusServiceUnavailable, err.Error())
		return
	}
	fuente := detalle.Fuente
	if fuente == "" {
		fuente = "osm-local"
	}
	respuesta := map[string]any{
		"destino":      id,
		"hasta":        id,
		"hasta_nombre": nombreDest,
		"hasta_lat":    dest.Lat,
		"hasta_lng":    dest.Lng,
		"desde":        desdeRef,
		"desde_nombre": nombreDesde,
		"desde_lat":    desde.Lat,
		"desde_lng":    desde.Lng,
		"modo":         modo,
		"puntos":       detalle.Puntos,
		"distancia_m":  math.Round(detalle.Distancia*10) / 10,
		"duracion_min": minutosRuta(detalle.Distancia, modo),
		"calles":       detalle.Calles,
		"paradas":      detalle.Paradas,
		"fuente":       fuente,
		"aprox":        detalle.Aprox,
	}
	// Las alternativas se piden explicitamente para no encarecer cada trazo.
	if r.URL.Query().Get("alternativas") == "1" {
		respuesta["alternativas"] = s.Grafo.RutasAlternativas(desde, dest, modo)
	}
	escribirJSON(w, http.StatusOK, respuesta)
}

type solicitudChat struct {
	Mensajes []Mensaje `json:"mensajes"`
	Modelo   string    `json:"modelo"`
}

func (s *Servidor) handleChat(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	// Chat permitido también en lock/reposo para que Laura sea conversacional;
	// se mantiene rate limit y validación estricta de entrada.
	if s.Auth == nil {
		escribirError(w, http.StatusServiceUnavailable, "auth no disponible")
		return
	}
	r.Body = http.MaxBytesReader(w, r.Body, 1<<20)
	var solicitud solicitudChat
	if err := json.NewDecoder(r.Body).Decode(&solicitud); err != nil {
		escribirError(w, http.StatusBadRequest, "cuerpo invalido")
		return
	}
	if len(solicitud.Mensajes) == 0 {
		escribirError(w, http.StatusBadRequest, "faltan mensajes")
		return
	}
	if len(solicitud.Mensajes) > 12 {
		solicitud.Mensajes = solicitud.Mensajes[len(solicitud.Mensajes)-12:]
	}
	for i := range solicitud.Mensajes {
		// Roles de conversación. Se permite `system` solo para contexto controlado
		// (p. ej. nombre de usuario); el servidor siempre antepone su propio system.
		if solicitud.Mensajes[i].Role != "user" && solicitud.Mensajes[i].Role != "assistant" && solicitud.Mensajes[i].Role != "system" {
			escribirError(w, http.StatusBadRequest, "rol invalido")
			return
		}
		if solicitud.Mensajes[i].Role == "system" && len(solicitud.Mensajes[i].Content) > 300 {
			solicitud.Mensajes[i].Content = solicitud.Mensajes[i].Content[:300]
		}
		if solicitud.Mensajes[i].Content == "" {
			escribirError(w, http.StatusBadRequest, "mensaje vacio")
			return
		}
		if len(solicitud.Mensajes[i].Content) > 4000 {
			solicitud.Mensajes[i].Content = solicitud.Mensajes[i].Content[:4000]
		}
	}
	// No se permite elegir modelo por petición. Sin `modelo` del cliente.
	modelo := s.ModeloIA

	// Intenciones frecuentes respondidas con datos locales (sin modelo).
	if ultimo := ultimoUsuario(solicitud.Mensajes); ultimo != "" {
		if respuesta, ok := s.intentLocal(ultimo); ok {
			if s.ChatLog != nil {
				s.ChatLog.Agregar("user", ultimo)
				s.ChatLog.Agregar("assistant", respuesta)
			}
			escribirJSON(w, http.StatusOK, map[string]any{
				"respuesta": respuesta,
				"modelo":    "local",
				"origen":    "intencion-local",
			})
			return
		}
	}

	ctx, cancelar := context.WithTimeout(r.Context(), 120*time.Second)
	defer cancelar()

	mensajes := solicitud.Mensajes
	ultimo := ultimoUsuario(solicitud.Mensajes)
	// Bloquear inyección de `system`: siempre prefijar con instrucciones del servidor.
	// Si la pregunta es de rutas, se añaden solo tres resúmenes calculados del PBF.
	system := s.instruccionesSistema()
	system += s.resumenMetroParaChat()
	system += s.resumenPoisParaChat()
	if ultimo != "" {
		system += s.contextoRutaChat(ultimo)
	}
	if s.ChatLog != nil {
		system += s.ChatLog.ResumenParaContexto(20)
	}
	mensajes = append([]Mensaje{{Role: "system", Content: system}}, mensajes...)
	respuesta, err := s.Ollama.Chat(ctx, mensajes, modelo)
	if err != nil {
		escribirError(w, http.StatusServiceUnavailable, "modelo local no disponible")
		return
	}
	if s.ChatLog != nil && ultimo != "" {
		s.ChatLog.Agregar("user", ultimo)
		s.ChatLog.Agregar("assistant", respuesta)
	}
	escribirJSON(w, http.StatusOK, map[string]any{
		"respuesta": respuesta,
		"modelo":    modelo,
		"origen":    "ollama-local",
	})
}

func (s *Servidor) handleChatSalud(w http.ResponseWriter, r *http.Request) {
	ctx, cancelar := context.WithTimeout(r.Context(), 3*time.Second)
	defer cancelar()
	if err := s.Ollama.Salud(ctx); err != nil {
		escribirJSON(w, http.StatusServiceUnavailable, map[string]any{
			"estado": "sin_conexion",
			"error":  err.Error(),
			"modelo": s.ModeloIA,
		})
		return
	}
	disponible, err := s.Ollama.TieneModelo(ctx, s.ModeloIA)
	if err != nil {
		escribirJSON(w, http.StatusServiceUnavailable, map[string]any{
			"estado": "sin_conexion",
			"error":  err.Error(),
			"modelo": s.ModeloIA,
		})
		return
	}
	if !disponible {
		escribirJSON(w, http.StatusServiceUnavailable, map[string]any{
			"estado": "sin_modelos",
			"error":  "el modelo configurado no está disponible en Ollama",
			"modelo": s.ModeloIA,
		})
		return
	}
	escribirJSON(w, http.StatusOK, map[string]any{
		"estado": "ok",
		"modelo": s.ModeloIA,
	})
}

func (s *Servidor) handleUI(w http.ResponseWriter, r *http.Request) {
	if r.URL.Path == "/ui" {
		http.Redirect(w, r, "/ui/", http.StatusMovedPermanently)
		return
	}
	rel := strings.TrimPrefix(r.URL.Path, "/ui/")
	if rel == "" {
		rel = "index.html"
	}
	limpio := filepath.Clean(rel)
	if strings.HasPrefix(limpio, "..") || filepath.IsAbs(limpio) {
		http.NotFound(w, r)
		return
	}
	completo := filepath.Join(s.StaticDir, limpio)
	info, err := os.Stat(completo)
	if err != nil || info.IsDir() {
		if !strings.Contains(filepath.Base(limpio), ".") {
			http.ServeFile(w, r, filepath.Join(s.StaticDir, "index.html"))
			return
		}
		http.NotFound(w, r)
		return
	}
	if strings.Contains(r.URL.Path, "/assets/") {
		w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
	} else {
		w.Header().Set("Cache-Control", "no-cache")
	}
	http.ServeFile(w, r, completo)
}

func (s *Servidor) seguridad(siguiente http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		// Sin cache para autenticación/admin y APIs sensibles
		if strings.HasPrefix(r.URL.Path, "/api/auth/") || strings.HasPrefix(r.URL.Path, "/api/admin/") || r.URL.Path == "/api/analitica/evento" {
			w.Header().Set("Cache-Control", "no-store")
		}
		// Rate limiting por IP + por ruta sensible.
		// Las rutas de escaneo facial necesitan mas margen: el cliente analiza
		// varios frames por segundo durante el login/registro.
		if strings.HasPrefix(r.URL.Path, "/api/") {
			limiteRuta := 120
			if strings.HasPrefix(r.URL.Path, "/api/auth/face/") {
				limiteRuta = 900
			}
			if !s.limit.permitir(ipDe(r)+"|"+r.URL.Path, limiteRuta, time.Minute) {
				w.Header().Set("Retry-After", "60")
				escribirError(w, http.StatusTooManyRequests, "demasiadas peticiones")
				return
			}
			esBurst := (strings.HasPrefix(r.URL.Path, "/api/auth/") || r.URL.Path == "/api/chat" || r.URL.Path == "/api/tts" || strings.HasPrefix(r.URL.Path, "/api/admin/")) && !strings.HasPrefix(r.URL.Path, "/api/auth/face/")
			if esBurst {
				if !s.limit.permitir(ipDe(r)+"|"+r.URL.Path+"|burst", 20, time.Minute) {
					w.Header().Set("Retry-After", "60")
					escribirError(w, http.StatusTooManyRequests, "demasiadas peticiones")
					return
				}
			}
		}
		// Control de endpoints: método + API conocida
		if !rutaAPIPermitida(r) {
			escribirError(w, http.StatusMethodNotAllowed, "metodo no permitido")
			return
		}
		// Anti-CSRF + tipo de contenido para escritura
		if r.Method == http.MethodPost {
			if !mismoOrigen(r) {
				escribirError(w, http.StatusForbidden, "origen no permitido")
				return
			}
			if !tipoContenidoJSON(r) {
				escribirError(w, http.StatusUnsupportedMediaType, "content-type debe ser application/json")
				return
			}
		}

		w.Header().Set("Content-Security-Policy",
			"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; "+
				"img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; media-src 'self' blob: data:; "+
				"object-src 'none'; base-uri 'self'; frame-ancestors 'none'")
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("Referrer-Policy", "no-referrer")
		w.Header().Set("Permissions-Policy", "camera=(self), microphone=(self), geolocation=()")
		w.Header().Set("X-Frame-Options", "DENY")
		w.Header().Set("X-XSS-Protection", "0")
		w.Header().Set("Cross-Origin-Opener-Policy", "same-origin")
		w.Header().Set("Cross-Origin-Resource-Policy", "same-origin")
		siguiente.ServeHTTP(w, r)
	})
}

func escribirJSON(w http.ResponseWriter, estado int, valor any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(estado)
	if err := json.NewEncoder(w).Encode(valor); err != nil {
		log.Printf("error escribiendo json: %v", err)
	}
}

func escribirError(w http.ResponseWriter, estado int, mensaje string) {
	escribirJSON(w, estado, map[string]any{"error": mensaje})
}

func variable(nombre, defecto string) string {
	if valor := os.Getenv(nombre); valor != "" {
		return valor
	}
	return defecto
}

func ultimoUsuario(mensajes []Mensaje) string {
	for i := len(mensajes) - 1; i >= 0; i-- {
		if mensajes[i].Role == "user" {
			return mensajes[i].Content
		}
	}
	return ""
}

func tieneSistema(mensajes []Mensaje) bool {
	for _, m := range mensajes {
		if m.Role == "system" {
			return true
		}
	}
	return false
}

func (s *Servidor) handleTTS(w http.ResponseWriter, r *http.Request) {
	text := strings.TrimSpace(r.URL.Query().Get("text"))
	if text == "" {
		escribirError(w, http.StatusBadRequest, "texto requerido")
		return
	}
	if len([]rune(text)) > 500 {
		text = string([]rune(text)[:500])
	}
	apiKey := strings.TrimSpace(os.Getenv("ASSEMBLYAI_API_KEY"))
	voiceID := strings.TrimSpace(os.Getenv("TOTEM_ASSEMBLYAI_VOICE"))
	if voiceID == "" {
		voiceID = "aai-dalia"
	}
	lang := strings.TrimSpace(r.URL.Query().Get("lang"))
	if lang == "" {
		lang = strings.TrimSpace(os.Getenv("TOTEM_ASSEMBLYAI_LANGUAGE"))
	}
	if lang == "" {
		lang = "spanish"
	}
	// map short codes to AssemblyAI/voice language names as configured
	switch strings.ToLower(strings.Split(lang, "-")[0]) {
	case "en", "english":
		lang = "english"
	case "es", "spanish", "spa":
		lang = "spanish"
	case "pt", "portuguese":
		lang = "portuguese"
	case "zh", "chinese", "mandarin":
		lang = "chinese"
	case "ru", "russian":
		lang = "russian"
	case "fa", "persian", "farsi":
		lang = "persian"
	case "tr", "turkish":
		lang = "turkish"
	}
	if apiKey == "" {
		escribirError(w, http.StatusServiceUnavailable, "tts no disponible")
		return
	}

	h := sha256.Sum256([]byte("assemblyai\n" + voiceID + "\n" + lang + "\n" + text))
	name := hex.EncodeToString(h[:]) + ".wav"
	cacheDir := filepath.Clean(filepath.Join(filepath.Dir(s.DolarFile), "..", "cache", "tts"))
	_ = os.MkdirAll(cacheDir, 0o755)
	path := filepath.Join(cacheDir, name)
	if b, err := os.ReadFile(path); err == nil && len(b) > 0 {
		w.Header().Set("Content-Type", "audio/wav")
		w.Header().Set("Cache-Control", "public, max-age=86400")
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("X-TTS-Provider", "assemblyai")
		w.Header().Set("X-TTS-Voice", voiceID)
		_, _ = w.Write(b)
		return
	}

	ctx, cancel := context.WithTimeout(r.Context(), 25*time.Second)
	defer cancel()
	b, err := ttsAssemblyAI(ctx, apiKey, voiceID, lang, text)
	if err != nil || len(b) == 0 {
		log.Printf("tts assemblyai error: %v", err)
		escribirError(w, http.StatusBadGateway, "tts no disponible")
		return
	}
	_ = os.WriteFile(path, b, 0o644)
	w.Header().Set("Content-Type", "audio/wav")
	w.Header().Set("Cache-Control", "public, max-age=86400")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.Header().Set("X-TTS-Provider", "assemblyai")
	w.Header().Set("X-TTS-Voice", voiceID)
	_, _ = w.Write(b)
}

func ttsAssemblyAI(ctx context.Context, apiKey, voiceID, lang, text string) ([]byte, error) {
	body, _ := json.Marshal(map[string]any{
		"text":      text,
		"voice_id":  voiceID,
		"language":  lang,
		"container": "wav",
		"stream":    false,
	})
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, "https://tts.us.assemblyai.com/v1/speech", bytes.NewReader(body))
	if err != nil {
		return nil, err
	}
	req.Header.Set("Authorization", apiKey)
	req.Header.Set("Content-Type", "application/json")
	res, err := http.DefaultClient.Do(req)
	if err != nil {
		return nil, err
	}
	defer res.Body.Close()
	b, err := io.ReadAll(io.LimitReader(res.Body, 10<<20))
	if err != nil {
		return nil, err
	}
	if res.StatusCode < 200 || res.StatusCode >= 300 {
		return nil, fmt.Errorf("assemblyai status %d: %s", res.StatusCode, strings.TrimSpace(string(b)))
	}
	return b, nil
}
