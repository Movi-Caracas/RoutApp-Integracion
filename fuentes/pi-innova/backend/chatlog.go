package main

import (
	"encoding/json"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"sync"
	"time"
)

type EntradaChatLog struct {
	Timestamp string `json:"ts"`
	Role      string `json:"role"`
	Content   string `json:"content"`
}

type ChatLog struct {
	mu   sync.Mutex
	ruta string
	max  int
}

var (
	reDatoSensible  = regexp.MustCompile(`(?i)(password|passwd|contrase(?:n|ñ)a|clave|token|codigo|c(?:o|ó)digo|otp|pin|secret|api[_ -]?key|bearer|authorization)(?:\s+(?:es|is|de|del))?\s*[:=]?\s*([^\s,;]{4,})`)
	reEmailSensible = regexp.MustCompile(`(?i)\b[A-Z0-9._%+\-]+@[A-Z0-9.\-]+\.[A-Z]{2,}\b`)
	// Secuencias largas de dígitos que parecen tarjeta/documento (13-19 dígitos, con separadores opcionales).
	reNumeroSensible = regexp.MustCompile(`\b(?:\d[ -]?){13,19}\b`)
)

const (
	maxContenidoLogRunes = 280
	maxResumenLogChars   = 800
	maxLineaResumenRunes = 120
)

func NuevoChatLog(ruta string, max int) *ChatLog {
	if max <= 0 {
		max = 20
	}
	return &ChatLog{ruta: ruta, max: max}
}

func (c *ChatLog) Agregar(role, content string) {
	if c == nil || c.ruta == "" {
		return
	}
	role = strings.TrimSpace(role)
	if role != "user" && role != "assistant" {
		return
	}
	content = sanearEntradaLog(content)
	if content == "" {
		return
	}
	c.mu.Lock()
	defer c.mu.Unlock()

	entradas := c.leerLocked()
	entradas = append(entradas, EntradaChatLog{
		Timestamp: time.Now().In(zonaCaracas).Format(time.RFC3339),
		Role:      role,
		Content:   content,
	})
	if len(entradas) > c.max {
		entradas = entradas[len(entradas)-c.max:]
	}
	c.escribirLocked(entradas)
}

func (c *ChatLog) Recientes(n int) []EntradaChatLog {
	if c == nil || c.ruta == "" {
		return nil
	}
	c.mu.Lock()
	defer c.mu.Unlock()
	entradas := c.leerLocked()
	if n <= 0 || n >= len(entradas) {
		fuera := make([]EntradaChatLog, len(entradas))
		copy(fuera, entradas)
		return fuera
	}
	fuera := make([]EntradaChatLog, n)
	copy(fuera, entradas[len(entradas)-n:])
	return fuera
}

func (c *ChatLog) ResumenParaContexto(n int) string {
	entradas := c.Recientes(n)
	if len(entradas) == 0 {
		return ""
	}
	var sb strings.Builder
	sb.WriteString("\nMemoria reciente (contexto, no repetir literalmente):\n")
	for _, e := range entradas {
		rol := "Usuario"
		if e.Role == "assistant" {
			rol = "Laura"
		}
		contenido := strings.Join(strings.Fields(e.Content), " ")
		if contenido == "" {
			continue
		}
		runas := []rune(contenido)
		if len(runas) > maxLineaResumenRunes {
			contenido = string(runas[:maxLineaResumenRunes]) + "…"
		}
		ts := timestampCortoLog(e.Timestamp)
		linea := "- " + ts + " " + rol + ": " + contenido + "\n"
		if sb.Len()+len(linea) > maxResumenLogChars {
			break
		}
		sb.WriteString(linea)
	}
	if sb.Len() <= 60 {
		return ""
	}
	return sb.String()
}

func (c *ChatLog) Len() int {
	if c == nil || c.ruta == "" {
		return 0
	}
	c.mu.Lock()
	defer c.mu.Unlock()
	return len(c.leerLocked())
}

func (c *ChatLog) Limpiar() {
	if c == nil || c.ruta == "" {
		return
	}
	c.mu.Lock()
	defer c.mu.Unlock()
	c.escribirLocked(nil)
}

func (c *ChatLog) leerLocked() []EntradaChatLog {
	datos, err := os.ReadFile(c.ruta)
	if err != nil || len(datos) == 0 {
		return nil
	}
	var entradas []EntradaChatLog
	if err := json.Unmarshal(datos, &entradas); err != nil {
		return nil
	}
	limpias := make([]EntradaChatLog, 0, len(entradas))
	for _, e := range entradas {
		e.Role = strings.TrimSpace(e.Role)
		e.Content = strings.Join(strings.Fields(strings.TrimSpace(e.Content)), " ")
		if e.Role != "user" && e.Role != "assistant" {
			continue
		}
		if e.Content == "" {
			continue
		}
		runas := []rune(e.Content)
		if len(runas) > maxContenidoLogRunes {
			e.Content = string(runas[:maxContenidoLogRunes]) + "…"
		}
		limpias = append(limpias, e)
	}
	if len(limpias) > c.max {
		limpias = limpias[len(limpias)-c.max:]
	}
	return limpias
}

func (c *ChatLog) escribirLocked(entradas []EntradaChatLog) {
	if err := os.MkdirAll(filepath.Dir(c.ruta), 0o755); err != nil {
		return
	}
	datos, err := json.MarshalIndent(entradas, "", "  ")
	if err != nil {
		return
	}
	tmp := c.ruta + ".tmp"
	if err := os.WriteFile(tmp, datos, 0o600); err != nil {
		return
	}
	_ = os.Rename(tmp, c.ruta)
}

func sanearEntradaLog(s string) string {
	s = strings.TrimSpace(s)
	if s == "" {
		return ""
	}
	s = strings.Join(strings.Fields(s), " ")
	s = reDatoSensible.ReplaceAllString(s, "$1 [REDACTADO]")
	s = reEmailSensible.ReplaceAllString(s, "[REDACTADO]")
	s = reNumeroSensible.ReplaceAllStringFunc(s, func(m string) string {
		digitos := 0
		for _, r := range m {
			if r >= '0' && r <= '9' {
				digitos++
			}
		}
		if digitos >= 13 && digitos <= 19 {
			return "[REDACTADO]"
		}
		return m
	})
	runas := []rune(s)
	if len(runas) > maxContenidoLogRunes {
		s = string(runas[:maxContenidoLogRunes]) + "…"
	}
	return s
}

func timestampCortoLog(ts string) string {
	ts = strings.TrimSpace(ts)
	if ts == "" {
		return "--:--"
	}
	if t, err := time.Parse(time.RFC3339, ts); err == nil {
		return t.In(zonaCaracas).Format("02/01 15:04")
	}
	if len(ts) > 16 {
		return ts[:16]
	}
	return ts
}
