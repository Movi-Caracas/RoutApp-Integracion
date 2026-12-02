package main

import (
	"bufio"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"os"
	"path/filepath"
	"sync"
	"time"
)

// ===================== Auditoría local (append-only, anonimizada) =====================

type Audit struct {
	mu   sync.Mutex
	ruta string
	clave []byte
}

func NuevaAudit(ruta string, clave []byte) *Audit {
	_ = os.MkdirAll(filepath.Dir(ruta), 0o700)
	return &Audit{ruta: ruta, clave: clave}
}

func (a *Audit) hash(s string) string {
	if s == "" { return "" }
	m := hmac.New(sha256.New, a.clave); m.Write([]byte(s)); return hex.EncodeToString(m.Sum(nil))[:16]
}

func (a *Audit) Evento(evento, userID, ip, resultado, jti, sid string) {
	if a == nil { return }
	rec := map[string]any{
		"ts": time.Now().UTC().Format(time.RFC3339Nano),
		"evento": evento, "user": a.hash(userID), "ip": a.hash(ip),
		"resultado": resultado, "jti": jti, "sid": sid,
	}
	linea, _ := json.Marshal(rec)
	a.mu.Lock(); defer a.mu.Unlock()
	f, err := os.OpenFile(a.ruta, os.O_CREATE|os.O_APPEND|os.O_WRONLY, 0o600); if err != nil { return }
	defer f.Close(); _, _ = f.Write(append(linea, '\n'))
}

func (a *Audit) Ultimos(n int) []map[string]any {
	if a == nil { return nil }
	f, err := os.Open(a.ruta); if err != nil { return nil }; defer f.Close()
	var out []map[string]any
	sc := bufio.NewScanner(f); sc.Buffer(make([]byte, 0, 64*1024), 1024*1024)
	for sc.Scan() { var m map[string]any; if json.Unmarshal(sc.Bytes(), &m) == nil { out = append(out, m) } }
	if len(out) > n { out = out[len(out)-n:] }
	return out
}


