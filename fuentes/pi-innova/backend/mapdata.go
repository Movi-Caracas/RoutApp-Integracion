package main

import (
	"container/heap"
	"encoding/json"
	"fmt"
	"math"
	"os"
	"sort"
	"strings"
)

type Bounds struct {
	LatMin float64 `json:"latMin"`
	LatMax float64 `json:"latMax"`
	LngMin float64 `json:"lngMin"`
	LngMax float64 `json:"lngMax"`
}

type Street struct {
	Clase  string      `json:"clase"`
	Nombre string      `json:"nombre,omitempty"`
	Puntos [][]float64 `json:"puntos"`
}

// Parada es una parada de transporte extraida del mismo PBF que las calles.
type Parada struct {
	ID     string  `json:"id"`
	Nombre string  `json:"nombre"`
	Lat    float64 `json:"lat"`
	Lng    float64 `json:"lng"`
	Tipo   string  `json:"tipo"`
}

type MapFile struct {
	Limites Bounds   `json:"limites"`
	Calles  []Street `json:"calles"`
	Paradas []Parada `json:"paradas"`
}

type Point struct {
	Lat float64 `json:"lat"`
	Lng float64 `json:"lng"`
}

type edge struct {
	to     int
	peso   float64
	clase  string
	nombre string
}

type Graph struct {
	nodos   []Point
	ady     [][]edge
	indices map[[2]int64]int
	limites Bounds
	paradas []Parada
}

// DetalleRuta es el resultado enriquecido: ademas de la polilinea incluye las
// calles recorridas y las paradas cercanas, para que el modelo pueda analizar
// datos reales del PBF en lugar de inventarlos.
type DetalleRuta struct {
	Puntos    []Point  `json:"puntos"`
	Distancia float64  `json:"distancia_m"`
	Calles    []string `json:"calles"`
	Paradas   []Parada `json:"paradas"`
	Fuente    string   `json:"fuente,omitempty"`
	Aprox     bool     `json:"aprox,omitempty"`
}

// AlternativaRuta resume una de las variantes calculadas sobre el mismo grafo.
type AlternativaRuta struct {
	Perfil      string   `json:"perfil"`
	Distancia   float64  `json:"distancia_m"`
	DuracionMin float64  `json:"duracion_min"`
	Calles      []string `json:"calles"`
	Puntos      []Point  `json:"puntos"`
}

type colaItem struct {
	nodo      int
	prioridad float64
	indice    int
}

type colaPrioridad []*colaItem

func (c colaPrioridad) Len() int           { return len(c) }
func (c colaPrioridad) Less(i, j int) bool { return c[i].prioridad < c[j].prioridad }
func (c colaPrioridad) Swap(i, j int) {
	c[i], c[j] = c[j], c[i]
	c[i].indice = i
	c[j].indice = j
}
func (c *colaPrioridad) Push(x any) {
	item := x.(*colaItem)
	item.indice = len(*c)
	*c = append(*c, item)
}
func (c *colaPrioridad) Pop() any {
	viejo := *c
	n := len(viejo)
	item := viejo[n-1]
	viejo[n-1] = nil
	*c = viejo[:n-1]
	return item
}

func cargarGrafo(ruta string) (*Graph, error) {
	datos, err := os.ReadFile(ruta)
	if err != nil {
		return nil, err
	}
	var mapa MapFile
	if err := json.Unmarshal(datos, &mapa); err != nil {
		return nil, err
	}
	g := &Graph{
		indices: make(map[[2]int64]int),
		limites: mapa.Limites,
		paradas: mapa.Paradas,
	}
	for _, calle := range mapa.Calles {
		anterior := -1
		for _, punto := range calle.Puntos {
			if len(punto) < 2 {
				continue
			}
			lat, lng := punto[0], punto[1]
			if !dentroLimites(lat, lng, mapa.Limites) {
				anterior = -1
				continue
			}
			actual := g.agregar(Point{Lat: lat, Lng: lng})
			if anterior >= 0 {
				g.conectar(anterior, actual, calle.Clase, calle.Nombre)
			}
			anterior = actual
		}
	}
	return g, nil
}

func dentroLimites(lat, lng float64, limites Bounds) bool {
	return lat >= limites.LatMin && lat <= limites.LatMax && lng >= limites.LngMin && lng <= limites.LngMax
}

func clavePunto(p Point) [2]int64 {
	return [2]int64{
		int64(math.Round(p.Lat * 100000)),
		int64(math.Round(p.Lng * 100000)),
	}
}

func (g *Graph) agregar(p Point) int {
	clave := clavePunto(p)
	if indice, ok := g.indices[clave]; ok {
		return indice
	}
	indice := len(g.nodos)
	g.indices[clave] = indice
	g.nodos = append(g.nodos, p)
	g.ady = append(g.ady, nil)
	return indice
}

func (g *Graph) conectar(desde, hasta int, clase, nombre string) {
	if desde == hasta {
		return
	}
	peso := metros(g.nodos[desde], g.nodos[hasta])
	g.ady[desde] = append(g.ady[desde], edge{to: hasta, peso: peso, clase: clase, nombre: nombre})
	g.ady[hasta] = append(g.ady[hasta], edge{to: desde, peso: peso, clase: clase, nombre: nombre})
}

func metros(a, b Point) float64 {
	escala := math.Cos(((a.Lat + b.Lat) / 2) * math.Pi / 180)
	dx := (b.Lng - a.Lng) * escala * 111320
	dy := (b.Lat - a.Lat) * 110540
	return math.Hypot(dx, dy)
}

func (g *Graph) nodoCercano(p Point) int {
	return g.nodoCercanoMax(p, 2500)
}

func (g *Graph) nodoCercanoMax(p Point, maxM float64) int {
	mejor := -1
	distanciaMinima := math.Inf(1)
	for indice, nodo := range g.nodos {
		d := metros(nodo, p)
		if d < distanciaMinima {
			distanciaMinima = d
			mejor = indice
		}
	}
	if maxM > 0 && distanciaMinima > maxM {
		return -1
	}
	return mejor
}

// Ruta mantiene la firma original para no romper a los llamadores existentes.
func (g *Graph) Ruta(desde, hasta Point, modo string) ([]Point, float64, error) {
	detalle, err := g.RutaDetallada(desde, hasta, modo)
	if err != nil {
		return nil, 0, err
	}
	return detalle.Puntos, detalle.Distancia, nil
}

// RutaDetallada calcula la ruta y enriquece el resultado con calles y paradas.
func (g *Graph) RutaDetallada(desde, hasta Point, modo string) (DetalleRuta, error) {
	detalle, err := g.rutaConCoste(desde, hasta, func(e edge) float64 { return costeArista(e, modo) })
	if err == nil {
		if detalle.Fuente == "" {
			detalle.Fuente = "osm-local"
		}
		return detalle, nil
	}
	return g.rutaFallback(desde, hasta, modo), nil
}

// RutasAlternativas calcula tres variantes sobre la misma red vial: la rapida
// segun el modo, la que favorece avenidas y la mas corta en metros.
func (g *Graph) RutasAlternativas(desde, hasta Point, modo string) []AlternativaRuta {
	perfiles := []struct {
		nombre   string
		etiqueta string
	}{
		{"rapida", "rápida"},
		{"principal", "por avenidas"},
		{"corta", "más corta"},
	}
	salida := make([]AlternativaRuta, 0, len(perfiles))
	vistas := make(map[string]bool)
	for _, perfil := range perfiles {
		detalle, err := g.rutaConCoste(desde, hasta, func(e edge) float64 {
			return costePerfil(e, modo, perfil.nombre)
		})
		if err != nil {
			continue
		}
		clave := strings.Join(detalle.Calles, "|")
		if clave == "" {
			clave = fmt.Sprintf("%.0f", detalle.Distancia)
		}
		if vistas[clave] {
			continue
		}
		vistas[clave] = true
		salida = append(salida, AlternativaRuta{
			Perfil:      perfil.etiqueta,
			Distancia:   detalle.Distancia,
			DuracionMin: minutosRuta(detalle.Distancia, modo),
			Calles:      detalle.Calles,
			Puntos:      detalle.Puntos,
		})
	}
	return salida
}

func (g *Graph) rutaConCoste(desde, hasta Point, coste func(edge) float64) (DetalleRuta, error) {
	aprox := false
	inicio := g.nodoCercanoMax(desde, 2500)
	fin := g.nodoCercanoMax(hasta, 2500)
	if inicio < 0 {
		inicio = g.nodoCercanoMax(desde, 0)
		aprox = true
	}
	if fin < 0 {
		fin = g.nodoCercanoMax(hasta, 0)
		aprox = true
	}
	if inicio < 0 || fin < 0 {
		return DetalleRuta{}, fmt.Errorf("punto fuera de la red vial local")
	}
	if inicio == fin {
		camino := []Point{desde, g.nodos[inicio], hasta}
		if metros(desde, hasta) < 30 {
			camino = []Point{desde, hasta}
		}
		return DetalleRuta{
			Puntos:    camino,
			Distancia: distanciaCamino(camino),
			Calles:    []string{},
			Paradas:   g.paradasCercanas(camino),
			Fuente:    "osm-local",
			Aprox:     aprox,
		}, nil
	}

	objetivo := g.nodos[fin]
	distancias := make([]float64, len(g.nodos))
	previos := make([]int, len(g.nodos))
	visitados := make([]bool, len(g.nodos))
	for i := range distancias {
		distancias[i] = math.Inf(1)
		previos[i] = -1
	}
	distancias[inicio] = 0

	cola := &colaPrioridad{}
	heap.Init(cola)
	heap.Push(cola, &colaItem{nodo: inicio, prioridad: metros(g.nodos[inicio], objetivo)})

	for cola.Len() > 0 {
		actual := heap.Pop(cola).(*colaItem)
		if visitados[actual.nodo] {
			continue
		}
		visitados[actual.nodo] = true
		if actual.nodo == fin {
			break
		}
		for _, vecino := range g.ady[actual.nodo] {
			if visitados[vecino.to] {
				continue
			}
			costo := distancias[actual.nodo] + coste(vecino)
			if costo < distancias[vecino.to] {
				distancias[vecino.to] = costo
				previos[vecino.to] = actual.nodo
				heap.Push(cola, &colaItem{
					nodo:      vecino.to,
					prioridad: costo + metros(g.nodos[vecino.to], objetivo),
				})
			}
		}
	}

	if previos[fin] == -1 {
		return DetalleRuta{}, fmt.Errorf("no hay camino vial entre los puntos")
	}

	indices := make([]int, 0)
	for actual := fin; actual != -1; actual = previos[actual] {
		indices = append(indices, actual)
	}
	for i, j := 0, len(indices)-1; i < j; i, j = i+1, j-1 {
		indices[i], indices[j] = indices[j], indices[i]
	}

	camino := make([]Point, 0, len(indices))
	for _, indice := range indices {
		camino = append(camino, g.nodos[indice])
	}
	distancia := 0.0
	for i := 1; i < len(camino); i++ {
		distancia += metros(camino[i-1], camino[i])
	}
	fuente := "osm-local"
	if aprox {
		fuente = "osm-aprox"
	}
	// Conectar inicio/fin reales si quedaron lejos del nodo snap.
	if metros(desde, camino[0]) > 20 {
		camino = append([]Point{desde}, camino...)
	}
	if metros(hasta, camino[len(camino)-1]) > 20 {
		camino = append(camino, hasta)
	}
	distancia = distanciaCamino(camino)
	return DetalleRuta{
		Puntos:    camino,
		Distancia: distancia,
		Calles:    g.callesDelCamino(indices),
		Paradas:   g.paradasCercanas(camino),
		Fuente:    fuente,
		Aprox:     aprox,
	}, nil
}

// callesDelCamino devuelve los nombres reales del PBF, sin repetir consecutivos.
func (g *Graph) callesDelCamino(indices []int) []string {
	calles := make([]string, 0)
	for i := 1; i < len(indices); i++ {
		mejor := ""
		mejorPeso := math.Inf(1)
		for _, e := range g.ady[indices[i-1]] {
			if e.to == indices[i] && e.nombre != "" && e.peso < mejorPeso {
				mejor = e.nombre
				mejorPeso = e.peso
			}
		}
		if mejor == "" || (len(calles) > 0 && calles[len(calles)-1] == mejor) {
			continue
		}
		calles = append(calles, mejor)
		if len(calles) >= 8 {
			break
		}
	}
	return calles
}

// paradasCercanas indexa las paradas del PBF a lo largo de la polilinea.
func (g *Graph) paradasCercanas(camino []Point) []Parada {
	if len(g.paradas) == 0 || len(camino) == 0 {
		return []Parada{}
	}
	type paradaCercana struct {
		parada    Parada
		distancia float64
	}
	candidatas := make([]paradaCercana, 0)
	for _, parada := range g.paradas {
		punto := Point{Lat: parada.Lat, Lng: parada.Lng}
		mejor := math.Inf(1)
		for _, p := range camino {
			if d := metros(punto, p); d < mejor {
				mejor = d
			}
		}
		if mejor <= 150 {
			candidatas = append(candidatas, paradaCercana{parada: parada, distancia: mejor})
		}
	}
	sort.Slice(candidatas, func(i, j int) bool { return candidatas[i].distancia < candidatas[j].distancia })
	salida := make([]Parada, 0, 6)
	vistas := make(map[string]bool)
	for _, candidata := range candidatas {
		clave := candidata.parada.Nombre + ":" + candidata.parada.Tipo
		if vistas[clave] {
			continue
		}
		vistas[clave] = true
		salida = append(salida, candidata.parada)
		if len(salida) == 6 {
			break
		}
	}
	return salida
}

func minutosRuta(distancia float64, modo string) float64 {
	velocidad := 4.5
	if modo == "bus" {
		velocidad = 22
	} else if modo == "drive" {
		velocidad = 28
	}
	if distancia <= 0 {
		return 0
	}
	return math.Round((distancia/1000)/velocidad*60*10) / 10
}

func costeArista(e edge, modo string) float64 { return costePerfil(e, modo, "rapida") }

func distanciaCamino(camino []Point) float64 {
	d := 0.0
	for i := 1; i < len(camino); i++ {
		d += metros(camino[i-1], camino[i])
	}
	return d
}

func (g *Graph) rutaFallback(desde, hasta Point, modo string) DetalleRuta {
	// Fallback: línea directa interpolada. Se usa cuando el grafo no tiene
	// conectividad entre los puntos, pero aun asi el totem debe "armar" una ruta.
	puntos := []Point{}
	pasos := 24
	for i := 0; i <= pasos; i++ {
		t := float64(i) / float64(pasos)
		puntos = append(puntos, Point{
			Lat: desde.Lat + (hasta.Lat-desde.Lat)*t,
			Lng: desde.Lng + (hasta.Lng-desde.Lng)*t,
		})
	}
	distancia := distanciaCamino(puntos)
	return DetalleRuta{
		Puntos:    puntos,
		Distancia: distancia,
		Calles:    []string{},
		Paradas:   g.paradasCercanas(puntos),
		Fuente:    "estimada",
		Aprox:     true,
	}
}

func costePerfil(e edge, modo, perfil string) float64 {
	if perfil == "corta" {
		return e.peso
	}
	if perfil == "principal" {
		switch e.clase {
		case "motorway", "trunk", "primary":
			return e.peso * 0.5
		case "secondary", "tertiary":
			return e.peso * 0.9
		default:
			return e.peso * 3.5
		}
	}
	if modo == "bus" {
		switch e.clase {
		case "motorway", "trunk", "primary":
			return e.peso * 0.75
		case "secondary", "tertiary":
			return e.peso
		default:
			return e.peso * 1.8
		}
	}
	if modo == "drive" {
		switch e.clase {
		case "motorway", "trunk", "primary":
			return e.peso * 0.7
		case "secondary", "tertiary":
			return e.peso * 0.9
		case "residential", "unclassified", "service":
			return e.peso * 1.3
		default:
			return e.peso * 2.2
		}
	}
	return e.peso
}
