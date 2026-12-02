package main

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"math"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"sync"
	"time"
	"unicode"
)

type Place struct {
	ID       string  `json:"id"`
	Name     string  `json:"name"`
	Kind     string  `json:"kind"`
	Lat      float64 `json:"lat"`
	Lng      float64 `json:"lng"`
	Address  string  `json:"address,omitempty"`
	Source   string  `json:"source"`
	Distance float64 `json:"distance_m,omitempty"`
	URL      string  `json:"url,omitempty"`
	Image    string  `json:"image,omitempty"`
	MapsURL  string  `json:"maps_url,omitempty"`
	Link     string  `json:"link,omitempty"`
}

type placesCache struct {
	mu   sync.Mutex
	path string
	ttl  time.Duration
	data map[string]placesCacheEntry
}

type placesCacheEntry struct {
	At     time.Time `json:"at"`
	Places []Place   `json:"places"`
}

func newPlacesCache(path string, ttl time.Duration) *placesCache {
	c := &placesCache{path: path, ttl: ttl, data: map[string]placesCacheEntry{}}
	c.load()
	return c
}

func (c *placesCache) load() {
	b, err := os.ReadFile(c.path)
	if err != nil { return }
	var m map[string]placesCacheEntry
	if json.Unmarshal(b, &m) == nil { c.data = m }
}

func (c *placesCache) save() {
	if err := os.MkdirAll(filepath.Dir(c.path), 0o755); err != nil { return }
	b, _ := json.Marshal(c.data)
	tmp := c.path + ".tmp"
	if os.WriteFile(tmp, b, 0o644) == nil { _ = os.Rename(tmp, c.path) }
}

func (c *placesCache) get(key string) ([]Place, bool) {
	c.mu.Lock(); defer c.mu.Unlock()
	e, ok := c.data[key]
	if !ok || time.Since(e.At) > c.ttl { return nil, false }
	return e.Places, true
}

func (c *placesCache) set(key string, places []Place) {
	c.mu.Lock(); defer c.mu.Unlock()
	c.data[key] = placesCacheEntry{At: time.Now(), Places: places}
	c.save()
}

// normalizarKind unifica los sinónimos que Laura puede decir por voz con los
// kind reales del directorio OSM. "all" es comodín: todos los lugares verificados.
func normalizarKind(kind string) string {
	k := normalizarTexto(kind)
	switch {
	case k == "", k == "all", k == "todo", k == "lugar", k == "lugares", k == "place", k == "places":
		return "all"
	case strings.Contains(k, "centro medico"), strings.Contains(k, "medico"), strings.Contains(k, "medical"), strings.Contains(k, "clinic"), strings.Contains(k, "hospital"), strings.Contains(k, "doctor"), strings.Contains(k, "emergencia"):
		return "hospital"
	case strings.Contains(k, "farmacia"), strings.Contains(k, "farmatodo"), strings.Contains(k, "farmatuya"), strings.Contains(k, "medicina"), strings.Contains(k, "medicamento"), strings.Contains(k, "drugstore"), strings.Contains(k, "chemist"):
		return "pharmacy"
	case strings.Contains(k, "cafeter"), k == "cafe", strings.Contains(k, "coffee"):
		return "cafe"
	case strings.Contains(k, "restaur"), k == "comida", k == "food":
		return "restaurant"
	case strings.Contains(k, "panader"), k == "bakery":
		return "bakery"
	case strings.Contains(k, "supermerc"):
		return "supermarket"
	case strings.Contains(k, "banco"), k == "bank", k == "cajero", k == "atm":
		return "bank"
	case strings.Contains(k, "compr"), strings.Contains(k, "mall"), k == "shop", strings.Contains(k, "promocion"), k == "promo":
		return "mall"
	case strings.Contains(k, "cine"), k == "cinema":
		return "cinema"
	case strings.Contains(k, "plaza"):
		return "plaza"
	case strings.Contains(k, "iglesia"), strings.Contains(k, "parroquia"), k == "church":
		return "church"
	case strings.Contains(k, "subway"), strings.Contains(k, "metro"), strings.Contains(k, "estacion"), strings.Contains(k, "station"):
		return "subway_entrance"
	case strings.Contains(k, "parada"), strings.Contains(k, "bus"), strings.Contains(k, "autobus"), strings.Contains(k, "metrobus"), strings.Contains(k, "stop"), strings.Contains(k, "transport"):
		return "bus_stop"
	default:
		return k
	}
}

// buscarParadas usa el mismo PBF que las calles: las paradas reales viven en
// data/maps/caracas.json, no en el directorio de comercios ni en Overpass.
func buscarParadas(grafo *Graph, lat, lng float64, kind, consulta string) []Place {
	if grafo == nil || len(grafo.paradas) == 0 { return nil }
	q := normalizarTexto(consulta)
	out := []Place{}
	for _, p := range grafo.paradas {
		tipo := normalizarTexto(p.Tipo)
		if kind == "subway_entrance" && tipo != "subway entrance" && tipo != "station" { continue }
		if kind == "bus_stop" && tipo != "bus stop" && tipo != "stop position" && tipo != "stop" { continue }
		nombre := strings.TrimSpace(p.Nombre)
		if nombre == "" { nombre = strings.ReplaceAll(p.Tipo, "_", " ") }
		nombre = strings.TrimSpace(nombre + " " + strings.ReplaceAll(p.Tipo, "_", " "))
		if q != "" && !strings.Contains(normalizarTexto(nombre), q) && !strings.Contains(q, normalizarTexto(p.Nombre)) { continue }
		out = append(out, Place{ID: p.ID, Name: nombre, Kind: kind, Lat: p.Lat, Lng: p.Lng, Source: "osm-pbf"})
	}
	return out
}

func (s *Servidor) handlePlacesNearby(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	q := r.URL.Query()
	kind := normalizarKind(q.Get("kind"))
	lat := 10.497
	lng := -66.828
	fmt.Sscanf(q.Get("lat"), "%f", &lat)
	fmt.Sscanf(q.Get("lng"), "%f", &lng)
	consulta := strings.TrimSpace(q.Get("q"))
	limite := 12
	fmt.Sscanf(q.Get("limit"), "%d", &limite)
	if limite < 1 { limite = 12 }
	if limite > 30 { limite = 30 }
	key := fmt.Sprintf("v6:%.4f,%.4f,%s,%s,%d", lat, lng, kind, normalizarTexto(consulta), limite)
	if c := s.Places; c != nil {
		if p, ok := c.get(key); ok {
			if p == nil { p = []Place{} }
			escribirJSON(w, 200, map[string]any{"places": p, "source": "cache"})
			return
		}
	}
	ctx, cancel := context.WithTimeout(r.Context(), 8*time.Second)
	defer cancel()
	places, source := buscarLugares(ctx, lat, lng, kind, consulta, s.Directorio, s.Grafo)
	if places == nil { places = []Place{} }
	if len(places) == 0 {
		places, source = fallbackLugares(lat, lng, kind), "local"
	}
	if places == nil { places = []Place{} }
	for i := range places { places[i].Distance = distM(lat, lng, places[i].Lat, places[i].Lng) }
	sort.Slice(places, func(i, j int) bool { return places[i].Distance < places[j].Distance })
	if len(places) > limite { places = places[:limite] }
	if s.Places != nil { s.Places.set(key, places) }
	escribirJSON(w, 200, map[string]any{"places": places, "source": source})
}

func buscarLugares(ctx context.Context, lat, lng float64, kind, consulta string, directorio []Place, grafo *Graph) ([]Place, string) {
	// 1) Paradas reales del PBF: nunca se inventan coordenadas ni se confunden
	//    con información de horarios del modo transporte.
	if kind == "bus_stop" || kind == "subway_entrance" {
		if p := buscarParadas(grafo, lat, lng, kind, consulta); len(p) > 0 {
			return p, "osm-pbf"
		}
	}
	// 2) Directorio verificado georreferenciado desde el mismo PBF local.
	//    kind=all es comodín: devuelve todos los lugares verificados.
	if p := buscarDirectorio(lat, lng, kind, consulta, directorio); len(p) > 0 {
		return p, "osm-pbf"
	}
	// 3) OSM Overpass (datos vivos), solo cuando hay un filtro conocido.
	if kind != "all" {
		if p, err := buscarOverpass(ctx, lat, lng, kind); err == nil && len(p) > 0 {
			return p, "osm"
		}
	}
	// Sin Google: el proyecto es offline-first y un resultado scrapeado no
	// tiene coordenadas verificadas. Laura lo dice en vez de inventarlas.
	return []Place{}, "none"
}

func normalizarTexto(s string) string {
	sinAcentos := strings.NewReplacer(
		"á", "a", "é", "e", "í", "i", "ó", "o", "ú", "u", "ü", "u", "ñ", "n",
		"à", "a", "è", "e", "ì", "i", "ò", "o", "ù", "u", "ç", "c",
	).Replace(strings.ToLower(s))
	var b strings.Builder
	anteriorEspacio := false
	for _, r := range sinAcentos {
		switch {
		case unicode.IsLetter(r) || unicode.IsDigit(r):
			b.WriteRune(r)
			anteriorEspacio = false
		case !anteriorEspacio:
			b.WriteByte(' ')
			anteriorEspacio = true
		}
	}
	return strings.TrimSpace(b.String())
}

func cargarDirectorioLugares(ruta string) ([]Place, error) {
	b, err := os.ReadFile(ruta)
	if err != nil {
		return nil, err
	}
	var datos struct {
		Lugares []Place `json:"lugares"`
	}
	if err := json.Unmarshal(b, &datos); err != nil {
		return nil, err
	}
	return datos.Lugares, nil
}

// esConsultaGenerica distingue "farmacia" (categoría) de "Farmatodo" (marca).
// Una marca debe filtrar por nombre; una categoría, por tipo.
func esConsultaGenerica(q string) bool {
	n := normalizarTexto(q)
	if len(n) > 4 && strings.HasSuffix(n, "s") { n = strings.TrimSuffix(n, "s") }
	for _, generica := range []string{"farmacia", "drogueria", "medicina", "medicamento", "pharmacy", "drugstore", "hospital", "clinica", "centro medico", "medico", "doctor", "emergencia", "cafe", "cafeteria", "coffee", "restaurante", "comida", "panaderia", "supermercado", "banco", "cajero", "mall", "centro comercial", "tienda", "plaza", "cine", "iglesia", "parroquia", "parada", "todo", "lugares"} {
		if n == generica { return true }
	}
	return false
}

// buscarDirectorio prioriza coincidencias por nombre (cuando Laura dice
// "Centro San Ignacio") y filtra además por el tipo pedido, para que
// "farmatodo" no devuelva centros comerciales con la palabra en el nombre.
// "all" es comodín: devuelve todo el directorio verificado.
func buscarDirectorio(lat, lng float64, kind, consulta string, directorio []Place) []Place {
	if len(directorio) == 0 {
		return nil
	}
	q := normalizarTexto(consulta)
	tipo := normalizarKind(kind)
	if tipo == "all" && q != "" {
		if inferido := normalizarKind(q); inferido != "all" { tipo = inferido }
	}
	out := []Place{}
	for _, p := range directorio {
		if tipo != "all" && !tipoCoincide(p.Kind, tipo) {
			continue
		}
		if q != "" {
			nombre := normalizarTexto(p.Name + " " + p.Address + " " + p.Kind)
			porNombre := strings.Contains(nombre, q) || strings.Contains(q, normalizarTexto(p.Name))
			// "farmacia" o "centro médico" son categorías; "Farmatodo" o
			// "San Ignacio" son marcas y deben filtrar solo por nombre.
			porTipo := esConsultaGenerica(q) && tipoCoincide(p.Kind, q)
			if !porNombre && !porTipo { continue }
		}
		out = append(out, p)
	}
	for i := range out {
		out[i].Distance = distM(lat, lng, out[i].Lat, out[i].Lng)
	}
	sort.Slice(out, func(i, j int) bool { return out[i].Distance < out[j].Distance })
	// El handler aplica el límite solicitado (hasta 30); no recortamos aquí.
	return out
}

// claveKind convierte sinónimos y plurales al kind canónico del directorio.
func claveKind(v string) string {
	n0 := normalizarTexto(v)
	switch n0 {
	case "all", "todo", "todos", "lugar", "lugares", "place", "places": return "all"
	}
	if n := normalizarKind(v); n != v && n != "all" { return n }
	n := normalizarTexto(v)
	if n == "panaderias" { return "bakery" }
	if strings.HasSuffix(n, "s") && len(n) > 4 { n = strings.TrimSuffix(n, "s") }
	grupos := map[string]string{
		"compras": "mall", "promo": "mall", "promocion": "mall", "centro comercial": "mall", "tienda": "shop",
		"medicina": "pharmacy", "medicamento": "pharmacy", "drugstore": "pharmacy", "chemist": "pharmacy", "farmatodo": "pharmacy",
		"banco": "bank", "cajero": "bank", "atm": "bank",
		"panaderia": "bakery", "supermercado": "supermarket", "super": "supermarket",
		"comida": "restaurant", "food": "restaurant", "cafeteria": "cafe", "coffee": "cafe", "cafetera": "cafe",
		"clinica": "hospital", "centro medico": "hospital", "medico": "hospital", "doctor": "hospital", "emergencia": "hospital",
		"iglesia": "church", "parroquia": "church", "cine": "cinema", "pelicula": "cinema",
		"parada": "bus_stop", "autobus": "bus_stop", "metrobus": "bus_stop", "bus": "bus_stop", "transporte": "bus_stop",
		"metro": "subway_entrance", "subway": "subway_entrance", "estacion": "subway_entrance",
	}
	if g := grupos[n]; g != "" { return g }
	return n
}

func tipoCoincide(kind, tipo string) bool {
	real := claveKind(kind)
	esperado := claveKind(tipo)
	if real == "" || esperado == "" { return true }
	if real == "all" || esperado == "all" || real == "place" || esperado == "place" ||
		real == "lugar" || esperado == "lugar" || real == "lugares" || esperado == "lugares" ||
		real == "todo" || esperado == "todo" || real == "todos" || esperado == "todos" { return true }
	return real == esperado
}

func overpassFilter(kind string) string {
	switch claveKind(kind) {
	case "cafe":
		return `nwr["amenity"="cafe"](around:1200,%f,%f);`
	case "restaurant":
		return `nwr["amenity"~"restaurant|fast_food"](around:1200,%f,%f);`
	case "pharmacy":
		return `nwr["amenity"="pharmacy"](around:2000,%f,%f);`
	case "hospital":
		return `nwr["amenity"~"hospital|clinic|doctors"](around:3000,%f,%f);`
	case "bank":
		return `nwr["amenity"="bank"](around:1500,%f,%f);`
	case "bakery":
		return `nwr["shop"="bakery"](around:1500,%f,%f);`
	case "supermarket":
		return `nwr["shop"~"supermarket|convenience"](around:1500,%f,%f);`
	case "mall", "shop":
		return `nwr["shop"](around:1500,%f,%f);`
	case "church":
		return `nwr["amenity"="place_of_worship"](around:2000,%f,%f);`
	case "plaza":
		return `nwr["place"="square"](around:2000,%f,%f);`
	case "cinema":
		return `nwr["amenity"="cinema"](around:2000,%f,%f);`
	case "bus_stop", "subway_entrance":
		return ""
	default:
		// Nunca mezclar categorías: un resultado de Overpass fuera de la
		// categoría pedida sería un dato falso presentado como verificado.
		return ""
	}
}

func buscarOverpass(ctx context.Context, lat, lng float64, kind string) ([]Place, error) {
	plantilla := overpassFilter(kind)
	if plantilla == "" { return []Place{}, fmt.Errorf("categoría sin consulta OSM verificada") }
	filter := fmt.Sprintf(plantilla, lat, lng)
	q := fmt.Sprintf(`[out:json][timeout:8];(%s);out center 20;`, filter)
	form := url.Values{"data": {q}}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, "https://overpass-api.de/api/interpreter", strings.NewReader(form.Encode()))
	if err != nil { return nil, err }
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	req.Header.Set("User-Agent", "TotemInteligente/1.0")
	res, err := http.DefaultClient.Do(req)
	if err != nil { return nil, err }
	defer res.Body.Close()
	b, _ := io.ReadAll(io.LimitReader(res.Body, 2<<20))
	var data struct {
		Elements []struct {
			ID     int64             `json:"id"`
			Lat    float64           `json:"lat"`
			Lon    float64           `json:"lon"`
			Center *struct{ Lat, Lon float64 } `json:"center"`
			Tags   map[string]string `json:"tags"`
		} `json:"elements"`
	}
	if err := json.Unmarshal(b, &data); err != nil { return nil, err }
	out := []Place{}
	for _, e := range data.Elements {
		name := e.Tags["name"]
		if name == "" { continue }
		la, ln := e.Lat, e.Lon
		if e.Center != nil { la, ln = e.Center.Lat, e.Center.Lon }
		addr := strings.TrimSpace(strings.Join([]string{e.Tags["addr:street"], e.Tags["addr:housenumber"]}, " "))
		out = append(out, Place{ID: fmt.Sprintf("osm-%d", e.ID), Name: name, Kind: kind, Lat: la, Lng: ln, Address: addr, Source: "osm", URL: "https://www.openstreetmap.org/node/" + fmt.Sprintf("%d", e.ID)})
	}
	return out, nil
}

func buscarGoogle(ctx context.Context, lat, lng float64, kind string) ([]Place, error) {
	term := "cafeterias cerca"
	if kind == "restaurant" || kind == "comida" { term = "restaurantes cerca" }
	if kind == "promo" || kind == "promocion" || kind == "shop" || kind == "mall" { term = "promociones centros comerciales cerca" }
	u := "https://www.google.com/search?q=" + url.QueryEscape(term+" Caracas")
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, u, nil)
	if err != nil { return nil, err }
	req.Header.Set("User-Agent", "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/120 Safari/537.36")
	req.Header.Set("Accept-Language", "es-VE,es;q=0.9")
	res, err := http.DefaultClient.Do(req)
	if err != nil { return nil, err }
	defer res.Body.Close()
	b, _ := io.ReadAll(io.LimitReader(res.Body, 1<<20))
	html := string(b)
	// Very best-effort extraction of headings; Google markup changes often.
	out := []Place{}
	seen := map[string]bool{}
	for _, m := range findAll(html, `<div[^>]*class="[^"]*BNeawe[^"]*"[^>]*>([^<]{3,80})</div>`) {
		name := strings.TrimSpace(htmlUnescapeSimple(m))
		if name == "" || seen[strings.ToLower(name)] { continue }
		if strings.Contains(strings.ToLower(name), "http") { continue }
		seen[strings.ToLower(name)] = true
		out = append(out, Place{ID: "g-" + fmt.Sprintf("%d", len(out)+1), Name: name, Kind: kind, Lat: lat, Lng: lng, Source: "google"})
		if len(out) >= 8 { break }
	}
	if len(out) == 0 { return nil, fmt.Errorf("no results") }
	return out, nil
}

func findAll(s, pattern string) []string { // tiny regex-less helper for simple class capture
	// simplistic: look for BNeawe de vvjwJb AP7Wnd occurrences handled above by pattern string marker not real regex
	_ = pattern
	out := []string{}
	marker := `BNeawe`
	idx := 0
	for idx < len(s) {
		i := strings.Index(s[idx:], marker)
		if i < 0 { break }
		i += idx
		// find > after this tag
		gt := strings.Index(s[i:], ">")
		if gt < 0 { idx = i+len(marker); continue }
		gt += i
		end := strings.Index(s[gt+1:], "</div>")
		if end < 0 { idx = gt+1; continue }
		end += gt+1
		val := s[gt+1:end]
		if !strings.Contains(val, "<") { out = append(out, val) }
		idx = end + 6
	}
	return out
}

func htmlUnescapeSimple(s string) string {
	r := strings.NewReplacer("&amp;","&","&quot;","\"","&#39;","'","&lt;","<","&gt;",">","&nbsp;"," ")
	return r.Replace(s)
}

func distM(lat1, lng1, lat2, lng2 float64) float64 {
	dx := (lng2-lng1) * 111320 * math.Cos(((lat1+lat2)/2)*math.Pi/180)
	dy := (lat2-lat1) * 110540
	return math.Sqrt(dx*dx + dy*dy)
}

// No hay lugares "de ejemplo" con coordenadas inventadas: si el directorio
// verificado y Overpass no devuelven nada, Laura lo dice en vez de marcar un
// punto falso en el mapa.
func fallbackLugares(lat, lng float64, kind string) []Place { return nil }
