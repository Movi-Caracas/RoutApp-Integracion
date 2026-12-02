package main

import (
	"bufio"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"os"
	"path/filepath"
	"sync"
	"time"
)

// ===================== Replay protection + bloqueo progresivo =====================

type Replay struct {
	mu    sync.Mutex
	usados map[string]time.Time
	ruta  string
}

func NuevoReplay(ruta string) *Replay {
	r := &Replay{usados: make(map[string]time.Time), ruta: ruta}
	_ = os.MkdirAll(filepath.Dir(ruta), 0o700)
	r.cargar()
	return r
}

func (r *Replay) cargar() {
	f, err := os.Open(r.ruta); if err != nil { return }; defer f.Close()
	sc := bufio.NewScanner(f)
	for sc.Scan() {
		var rec struct{ K string `json:"k"`; T time.Time `json:"t"` }
		if json.Unmarshal(sc.Bytes(), &rec) == nil && rec.K != "" { r.usados[rec.K] = rec.T }
	}
}

func (r *Replay) consumir(clave string, ventana time.Duration) bool {
	r.mu.Lock(); defer r.mu.Unlock()
	ahora := time.Now()
	// limpiar
	for k, t := range r.usados { if ahora.Sub(t) > ventana*4 { delete(r.usados, k) } }
	if _, ok := r.usados[clave]; ok { return false }
	r.usados[clave] = ahora
	f, err := os.OpenFile(r.ruta, os.O_CREATE|os.O_APPEND|os.O_WRONLY, 0o600); if err == nil { defer f.Close(); b, _ := json.Marshal(map[string]any{"k": clave, "t": ahora}); _, _ = f.Write(append(b, '\n')) }
	return true
}

func hashCodigo(code string) string { sum := sha256.Sum256([]byte(code)); return hex.EncodeToString(sum[:]) }

// ===================== Bloqueo progresivo =====================

type Intento struct {
	Fallos int
	Ultimo time.Time
	BloqueadoHasta time.Time
	Bloqueos int
}

type Bloqueador struct {
	mu sync.Mutex
	m map[string]*Intento
	maxFallos int
	base time.Duration
	max time.Duration
}

func NuevoBloqueador() *Bloqueador { return &Bloqueador{m: make(map[string]*Intento), maxFallos: 5, base: time.Minute, max: 15 * time.Minute} }

func (b *Bloqueador) restante(clave string) time.Duration {
	b.mu.Lock(); defer b.mu.Unlock()
	it := b.m[clave]; if it == nil { return 0 }
	if rest := time.Until(it.BloqueadoHasta); rest > 0 { return rest }
	return 0
}

func (b *Bloqueador) fallo(clave string) {
	b.mu.Lock(); defer b.mu.Unlock()
	it := b.m[clave]; if it == nil { it = &Intento{}; b.m[clave] = it }
	it.Fallos++; it.Ultimo = time.Now()
	if it.Fallos >= b.maxFallos {
		it.Bloqueos++
		dur := b.base * time.Duration(1<<minInt(it.Bloqueos, 4)); if dur > b.max { dur = b.max }
		it.BloqueadoHasta = time.Now().Add(dur); it.Fallos = 0
	}
}

func (b *Bloqueador) exito(clave string) { b.mu.Lock(); delete(b.m, clave); b.mu.Unlock() }

func minInt(a, b int) int { if a < b { return a }; return b }
