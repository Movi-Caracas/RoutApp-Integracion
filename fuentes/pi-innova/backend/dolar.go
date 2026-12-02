package main

import (
	"encoding/json"
	"net/http"
	"os"
)

type Dolar struct {
	Moneda             string   `json:"moneda"`
	Fuente             string   `json:"fuente"`
	Nombre             string   `json:"nombre"`
	Compra             *float64 `json:"compra"`
	Venta              *float64 `json:"venta"`
	Promedio           float64  `json:"promedio"`
	FechaActualizacion string   `json:"fechaActualizacion"`
}

type CacheDolar struct {
	ActualizadoEn string  `json:"actualizado_en"`
	Fuente        string  `json:"fuente"`
	URL           string  `json:"url"`
	Dolares       []Dolar `json:"dolares"`
}

func (s *Servidor) leerDolar() (*CacheDolar, error) {
	datos, err := os.ReadFile(s.DolarFile)
	if err != nil {
		return nil, err
	}
	var cache CacheDolar
	if err := json.Unmarshal(datos, &cache); err != nil {
		return nil, err
	}
	return &cache, nil
}

func (s *Servidor) handleDolar(w http.ResponseWriter, _ *http.Request) {
	cache, err := s.leerDolar()
	if err != nil {
		escribirError(w, http.StatusServiceUnavailable, "sin cache local de dolar; ejecute data_manager/actualizar_dolar.py")
		return
	}
	escribirJSON(w, http.StatusOK, cache)
}

func (s *Servidor) handleDolarOficial(w http.ResponseWriter, _ *http.Request) {
	cache, err := s.leerDolar()
	if err != nil {
		escribirError(w, http.StatusServiceUnavailable, "sin cache local de dolar; ejecute data_manager/actualizar_dolar.py")
		return
	}
	if len(cache.Dolares) == 0 {
		escribirError(w, http.StatusServiceUnavailable, "cache local de dolar vacio")
		return
	}
	elegido := cache.Dolares[0]
	for _, dolar := range cache.Dolares {
		if dolar.Fuente == "oficial" {
			elegido = dolar
			break
		}
	}
	escribirJSON(w, http.StatusOK, map[string]any{
		"moneda":             elegido.Moneda,
		"fuente":             elegido.Fuente,
		"nombre":             elegido.Nombre,
		"promedio":           elegido.Promedio,
		"compra":             elegido.Compra,
		"venta":              elegido.Venta,
		"fechaActualizacion": elegido.FechaActualizacion,
		"actualizado_en":     cache.ActualizadoEn,
		"origen":             "dolarapi.com",
	})
}
