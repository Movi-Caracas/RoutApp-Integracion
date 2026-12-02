package main

// Puente de debug: la sesión de OpenCode (u otro proceso local) publica
// entradas en /api/debug/log y el panel Debug de la app las consume desde
// /api/debug/logs. Así el debug automático queda visible dentro del kiosco.

import (
	"encoding/json"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"time"
)

type entradaDebug struct {
	ID         int64  `json:"id"`
	TS         int64  `json:"ts"`
	Method     string `json:"method"`
	URL        string `json:"url"`
	Status     int    `json:"status,omitempty"`
	OK         bool   `json:"ok"`
	DurationMS int    `json:"durationMs,omitempty"`
	Body       string `json:"body,omitempty"`
	Error      string `json:"error,omitempty"`
	Fuente     string `json:"fuente,omitempty"`
}

var (
	debugMu       sync.Mutex
	debugSeq      int64
	debugEntradas []entradaDebug
	debugCargado  bool
)

func archivoDebug() string {
	return filepath.Join("data", "logs", "app-debug.jsonl")
}

func cargarDebug() {
	debugMu.Lock()
	defer debugMu.Unlock()
	if debugCargado {
		return
	}
	debugCargado = true
	datos, err := os.ReadFile(archivoDebug())
	if err != nil {
		return
	}
	for _, linea := range strings.Split(string(datos), "\n") {
		if strings.TrimSpace(linea) == "" {
			continue
		}
		var e entradaDebug
		if json.Unmarshal([]byte(linea), &e) != nil {
			continue
		}
		if e.ID > debugSeq {
			debugSeq = e.ID
		}
		debugEntradas = append(debugEntradas, e)
	}
	if len(debugEntradas) > 500 {
		debugEntradas = debugEntradas[len(debugEntradas)-500:]
	}
}

func debugDesdeLocalhost(r *http.Request) bool {
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		return false
	}
	ip := net.ParseIP(strings.Trim(host, "[]"))
	return ip != nil && ip.IsLoopback()
}

func (s *Servidor) handleDebugPublicar(w http.ResponseWriter, r *http.Request) {
	// Solo procesos de la propia máquina pueden inyectar logs ( anti-CSRF ).
	if !debugDesdeLocalhost(r) {
		escribirError(w, http.StatusForbidden, "debug solo desde localhost")
		return
	}
	if token := strings.TrimSpace(os.Getenv("TOTEM_DEBUG_TOKEN")); token != "" && r.Header.Get("X-Totem-Debug-Token") != token {
		escribirError(w, http.StatusForbidden, "token de debug invalido")
		return
	}
	r.Body = http.MaxBytesReader(w, r.Body, 1<<18)
	defer r.Body.Close()
	var e entradaDebug
	if err := json.NewDecoder(r.Body).Decode(&e); err != nil {
		escribirError(w, http.StatusBadRequest, "cuerpo invalido")
		return
	}
	e.ID = 0
	if e.TS <= 0 {
		e.TS = time.Now().UnixMilli()
	}
	if strings.TrimSpace(e.Method) == "" {
		e.Method = "SESION"
	}
	if strings.TrimSpace(e.Fuente) == "" {
		e.Fuente = "sesion-opencode"
	}
	if e.Body = strings.TrimSpace(e.Body); len(e.Body) > 2000 {
		e.Body = e.Body[:2000] + "…"
	}
	if e.URL = strings.TrimSpace(e.URL); len(e.URL) > 500 {
		e.URL = e.URL[:500]
	}
	if e.Fuente = strings.TrimSpace(e.Fuente); len(e.Fuente) > 80 {
		e.Fuente = e.Fuente[:80]
	}
	if e.Error = strings.TrimSpace(e.Error); len(e.Error) > 500 {
		e.Error = e.Error[:500]
	}

	cargarDebug()
	debugMu.Lock()
	debugSeq++
	e.ID = debugSeq
	debugEntradas = append(debugEntradas, e)
	if len(debugEntradas) > 500 {
		debugEntradas = debugEntradas[len(debugEntradas)-500:]
	}
	debugMu.Unlock()

	if err := os.MkdirAll(filepath.Dir(archivoDebug()), 0o700); err == nil {
		if f, err := os.OpenFile(archivoDebug(), os.O_CREATE|os.O_WRONLY|os.O_APPEND, 0o600); err == nil {
			if linea, err := json.Marshal(e); err == nil {
				_, _ = f.Write(append(linea, '\n'))
			}
			_ = f.Close()
		}
	}
	escribirJSON(w, http.StatusOK, map[string]any{"ok": true, "id": e.ID})
}

func (s *Servidor) handleDebugObtener(w http.ResponseWriter, r *http.Request) {
	cargarDebug()
	desde, _ := strconv.ParseInt(r.URL.Query().Get("desde"), 10, 64)
	debugMu.Lock()
	salida := make([]entradaDebug, 0, 50)
	for _, e := range debugEntradas {
		if e.ID > desde {
			salida = append(salida, e)
		}
	}
	ultimo := debugSeq
	debugMu.Unlock()
	escribirJSON(w, http.StatusOK, map[string]any{"entradas": salida, "ultimo": ultimo})
}
