package main

import (
	"net/http"
	"os"
	"strings"
	"sync"
	"time"
)

// ===================== Rate limiting =====================
type limitador struct {
	mu     sync.Mutex
	events map[string][]time.Time
}

func nuevoLimitador() *limitador {
	return &limitador{events: make(map[string][]time.Time)}
}

// permitir token-bucket sencillo: máximo `max` en `ventana`.
func (l *limitador) permitir(clave string, max int, ventana time.Duration) bool {
	l.mu.Lock()
	defer l.mu.Unlock()
	ahora := time.Now()
	corte := ahora.Add(-ventana)
	evs := l.events[clave]
	filtrados := evs[:0]
	for _, t := range evs {
		if t.After(corte) {
			filtrados = append(filtrados, t)
		}
	}
	if len(filtrados) >= max {
		l.events[clave] = filtrados
		return false
	}
	filtrados = append(filtrados, ahora)
	l.events[clave] = filtrados
	return true
}

func ipDe(r *http.Request) string {
	// No confiar en X-Forwarded-For salvo proxy local explícito.
	if variable("TOTEM_TRUST_PROXY", "") == "1" {
		if xff := r.Header.Get("X-Forwarded-For"); xff != "" {
			parts := strings.Split(xff, ",")
			return strings.TrimSpace(parts[0])
		}
	}
	host := r.RemoteAddr
	if i := strings.LastIndex(host, ":"); i > 0 {
		host = host[:i]
	}
	return host
}

// ===================== Control de endpoints =====================
var metodosPorRuta = map[string]string{
	"/api/salud":                  "GET",
	"/api/configuracion":          "GET",
	"/api/sensores/ultrasonico":   "GET",
	"/api/rutas":                  "GET",
	"/api/mapa":                   "GET",
	"/api/dolar":                  "GET",
	"/api/dolar/oficial":          "GET",
	"/api/places":                 "GET",
	"/api/metro":                  "GET",
	"/api/metrobus":               "GET",
	"/api/bus":                    "GET",
	"/api/pois":                   "GET",
	"/api/chat/salud":             "GET",
	"/api/chat":                   "POST",
	"/api/debug/log":              "POST",
	"/api/debug/logs":             "GET",
	"/api/auth/register":          "POST",
	"/api/auth/guest":             "POST",
	"/api/auth/2fa/confirm":       "POST",
	"/api/auth/2fa/login":         "POST",
	"/api/auth/2fa/verify":        "POST",
	"/api/auth/totp/setup":        "GET",
	"/api/auth/totp/confirm":      "POST",
	"/api/auth/face/device":       "GET",
	"/api/auth/face/capture":      "POST",
	"/api/auth/face/analyze":      "POST",
	"/api/auth/face/login-camera": "POST",
	"/api/auth/face":              "POST",
	"/api/auth/face/register":     "POST",
	"/api/auth/me":                "GET",
	"/api/auth/logout":            "POST",
	"/api/auth/dev":               "POST",
	"/api/seguridad":              "GET",
	"/api/anuncios":               "GET",
	"/api/ad-videos":              "GET",
	"/api/anuncios/qr":            "GET",
	"/api/tts":                    "GET",
	"/api/analitica/evento":       "POST",
	"/api/admin/login":            "POST",
	"/api/admin/logout":           "POST",
	"/api/admin/analitica":        "GET",
	"/api/admin/keys/rotate":      "POST",
	"/api/admin/users":            "GET",
	"/api/admin/users/clear":      "POST",
	"/api/admin/totp/setup":       "GET",
	"/api/admin/totp/confirm":     "POST",
}

// mismoOrigen bloquea POST cross-origin (anti-CSRF básico).
func mismoOrigen(r *http.Request) bool {
	if r.Method != http.MethodPost && r.Method != http.MethodPut && r.Method != http.MethodDelete {
		return true
	}
	origen := r.Header.Get("Origin")
	if origen == "" {
		return false // POST sin Origin no se acepta para operaciones de escritura
	}
	host := r.Host
	if strings.TrimPrefix(origen, "http://") == host || strings.TrimPrefix(origen, "https://") == host {
		return true
	}
	for _, scheme := range []string{"http://", "https://"} {
		if origen == scheme+"127.0.0.1:"+puertoGlobal || origen == scheme+"localhost:"+puertoGlobal {
			return true
		}
	}
	if os.Getenv("TOTEM_ALLOW_LAN") == "1" {
		// Dev/LAN: accept same-port origins from private IPv4 ranges.
		for _, scheme := range []string{"http://", "https://"} {
			prefix := scheme
			rest := strings.TrimPrefix(origen, prefix)
			if rest == origen {
				continue
			}
			h := rest
			if i := strings.Index(h, "/"); i >= 0 {
				h = h[:i]
			}
			if !strings.HasSuffix(h, ":"+puertoGlobal) {
				continue
			}
			ip := strings.TrimSuffix(h, ":"+puertoGlobal)
			if strings.HasPrefix(ip, "192.168.") || strings.HasPrefix(ip, "10.") || strings.HasPrefix(ip, "172.16.") || strings.HasPrefix(ip, "172.17.") || strings.HasPrefix(ip, "172.18.") || strings.HasPrefix(ip, "172.19.") || strings.HasPrefix(ip, "172.2") || strings.HasPrefix(ip, "172.30.") || strings.HasPrefix(ip, "172.31.") {
				return true
			}
		}
	}
	return false
}

var puertoGlobal = "8000"

func tipoContenidoJSON(r *http.Request) bool {
	ct := r.Header.Get("Content-Type")
	return strings.HasPrefix(ct, "application/json")
}

// rutaAPI autorizada?
func rutaAPIPermitida(r *http.Request) bool {
	if !strings.HasPrefix(r.URL.Path, "/api/") {
		return true
	}
	if metodo, ok := metodosPorRuta[r.URL.Path]; ok {
		if r.Method != metodo {
			return false
		}
		return true
	}
	// prefijos dinámicos no usados; por defecto negar API desconocida
	return false
}
