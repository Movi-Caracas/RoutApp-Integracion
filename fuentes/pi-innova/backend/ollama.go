package main

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"regexp"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"
)

const (
	ollamaDefaultTemperature = 0.5
	ollamaDefaultNumPredict  = 240
	ollamaDefaultNumCtx      = 2048
	ollamaDefaultKeepAlive   = "10m"
	ollamaDefaultTimeoutS    = 120
	ollamaMaxResponseRunes   = 1200
	ollamaMaxErrorBody       = 512
	ollamaMaxRetries         = 2
)

var (
	ollamaBackoffs          = []time.Duration{250 * time.Millisecond, 750 * time.Millisecond}
	reThinkBlock            = regexp.MustCompile(`(?is)<think\b[^>]*>.*?</think>`)
	reThinkingBlock         = regexp.MustCompile(`(?is)<thinking\b[^>]*>.*?</thinking>`)
	reReasoningBlock        = regexp.MustCompile(`(?is)<reasoning\b[^>]*>.*?</reasoning>`)
	reThinkTag              = regexp.MustCompile(`(?is)</?(?:think|thinking|reasoning)\b[^>]*>`)
	errOllamaRespuestaVacia = errors.New("ollama devolvió una respuesta vacía")
)

type Ollama struct {
	BaseURL     string
	Modelo      string
	Cliente     *http.Client
	Temperature float64
	NumPredict  int
	NumCtx      int
	KeepAlive   string
}

type Mensaje struct {
	Role    string `json:"role"`
	Content string `json:"content"`
}

type solicitudOllama struct {
	Model    string         `json:"model"`
	Messages []Mensaje      `json:"messages"`
	Stream   bool           `json:"stream"`
	Think    *bool          `json:"think,omitempty"`
	Options  map[string]any `json:"options,omitempty"`
}

type respuestaOllama struct {
	Message Mensaje `json:"message"`
	Done    bool    `json:"done"`
}

type ollamaTagsRespuesta struct {
	Models []struct {
		Name string `json:"name"`
	} `json:"models"`
}

func NuevoOllama(baseURL, modelo string) *Ollama {
	timeoutS := ollamaEnvInt("TOTEM_OLLAMA_TIMEOUT_S", ollamaDefaultTimeoutS)
	if timeoutS <= 0 {
		timeoutS = ollamaDefaultTimeoutS
	}
	temperature := ollamaEnvFloat("TOTEM_OLLAMA_TEMPERATURE", ollamaDefaultTemperature)
	numPredict := ollamaEnvInt("TOTEM_OLLAMA_NUM_PREDICT", ollamaDefaultNumPredict)
	if numPredict <= 0 {
		numPredict = ollamaDefaultNumPredict
	}
	numCtx := ollamaEnvInt("TOTEM_OLLAMA_NUM_CTX", ollamaDefaultNumCtx)
	if numCtx <= 0 {
		numCtx = ollamaDefaultNumCtx
	}
	keepAlive := strings.TrimSpace(os.Getenv("TOTEM_OLLAMA_KEEP_ALIVE"))
	if keepAlive == "" {
		keepAlive = ollamaDefaultKeepAlive
	}
	return &Ollama{
		BaseURL:     strings.TrimRight(strings.TrimSpace(baseURL), "/"),
		Modelo:      strings.TrimSpace(modelo),
		Cliente:     &http.Client{Timeout: time.Duration(timeoutS) * time.Second},
		Temperature: temperature,
		NumPredict:  numPredict,
		NumCtx:      numCtx,
		KeepAlive:   keepAlive,
	}
}

func ollamaEnvInt(nombre string, defecto int) int {
	valor := strings.TrimSpace(os.Getenv(nombre))
	if valor == "" {
		return defecto
	}
	n, err := strconv.Atoi(valor)
	if err != nil {
		return defecto
	}
	return n
}

func ollamaEnvFloat(nombre string, defecto float64) float64 {
	valor := strings.TrimSpace(os.Getenv(nombre))
	if valor == "" {
		return defecto
	}
	n, err := strconv.ParseFloat(valor, 64)
	if err != nil || n < 0 || n > 2 {
		return defecto
	}
	return n
}

func (o *Ollama) Chat(ctx context.Context, mensajes []Mensaje, modelo string) (string, error) {
	if modelo == "" {
		modelo = o.Modelo
	}
	modelo = strings.TrimSpace(modelo)
	if modelo == "" {
		return "", fmt.Errorf("ollama chat: modelo no configurado")
	}

	think := false
	cuerpo := solicitudOllama{
		Model:    modelo,
		Messages: mensajes,
		Stream:   false,
		Think:    &think,
		Options: map[string]any{
			"temperature": o.Temperature,
			"num_predict": o.NumPredict,
			"num_ctx":     o.NumCtx,
			"keep_alive":  o.KeepAlive,
		},
	}
	datos, err := json.Marshal(cuerpo)
	if err != nil {
		return "", fmt.Errorf("ollama chat: no se pudo codificar la solicitud: %w", err)
	}

	var ultimoErr error
	intentos := ollamaMaxRetries + 1
	for intento := 0; intento < intentos; intento++ {
		if err := ctx.Err(); err != nil {
			return "", fmt.Errorf("ollama chat: contexto cancelado: %w", err)
		}

		contenido, reintentar, err := o.ejecutarChat(ctx, datos)
		if err == nil {
			limpio := limpiarRespuestaModelo(contenido)
			if limpio == "" {
				return "", errOllamaRespuestaVacia
			}
			return limpio, nil
		}
		ultimoErr = err
		if !reintentar || intento == intentos-1 {
			break
		}
		if err := esperarBackoff(ctx, ollamaBackoffs[intento]); err != nil {
			return "", fmt.Errorf("ollama chat: contexto cancelado durante reintento: %w", err)
		}
	}

	if ultimoErr != nil {
		return "", ultimoErr
	}
	return "", fmt.Errorf("ollama chat: error desconocido")
}

func (o *Ollama) ejecutarChat(ctx context.Context, datos []byte) (string, bool, error) {
	solicitud, err := http.NewRequestWithContext(ctx, http.MethodPost, o.BaseURL+"/api/chat", bytes.NewReader(datos))
	if err != nil {
		return "", false, fmt.Errorf("ollama chat: no se pudo crear la solicitud: %w", err)
	}
	solicitud.Header.Set("Content-Type", "application/json")

	respuesta, err := o.Cliente.Do(solicitud)
	if err != nil {
		if ctx.Err() != nil {
			return "", false, fmt.Errorf("ollama chat: contexto cancelado: %w", ctx.Err())
		}
		return "", true, fmt.Errorf("ollama chat: error de red: %w", err)
	}
	defer respuesta.Body.Close()

	if respuesta.StatusCode != http.StatusOK {
		detalle := leerDetalleError(respuesta.Body)
		reintentar := respuesta.StatusCode == http.StatusTooManyRequests || respuesta.StatusCode >= 500
		if detalle != "" {
			return "", reintentar, fmt.Errorf("ollama chat: estado %d: %s", respuesta.StatusCode, detalle)
		}
		return "", reintentar, fmt.Errorf("ollama chat: estado %d", respuesta.StatusCode)
	}

	var salida respuestaOllama
	if err := json.NewDecoder(respuesta.Body).Decode(&salida); err != nil {
		if ctx.Err() != nil {
			return "", false, fmt.Errorf("ollama chat: contexto cancelado: %w", ctx.Err())
		}
		return "", true, fmt.Errorf("ollama chat: respuesta inválida: %w", err)
	}
	return salida.Message.Content, false, nil
}

func esperarBackoff(ctx context.Context, d time.Duration) error {
	if d <= 0 {
		return nil
	}
	t := time.NewTimer(d)
	defer t.Stop()
	select {
	case <-ctx.Done():
		return ctx.Err()
	case <-t.C:
		return nil
	}
}

func leerDetalleError(r io.Reader) string {
	texto, err := io.ReadAll(io.LimitReader(r, ollamaMaxErrorBody))
	if err != nil {
		return ""
	}
	detalle := strings.Join(strings.Fields(string(texto)), " ")
	detalle = strings.TrimSpace(detalle)
	return truncarRunes(detalle, 240)
}

func (o *Ollama) Salud(ctx context.Context) error {
	_, err := o.obtenerTags(ctx)
	if err != nil {
		return fmt.Errorf("ollama salud: %w", err)
	}
	return nil
}

// TieneModelo comprueba que el modelo configurado esté disponible en Ollama.
// La coincidencia es conservadora para evitar falsos positivos: se acepta
// nombre exacto, o equivalencia por sufijo ":latest" (Ollama lo omite a veces).
// No se acepta coincidencia por prefijo base (p.ej. "qwen2.5:0.5b" no coincide
// con "qwen2.5:0.5b-instruct") porque puede seleccionar un modelo distinto.
func (o *Ollama) TieneModelo(ctx context.Context, modelo string) (bool, error) {
	tags, err := o.obtenerTags(ctx)
	if err != nil {
		return false, fmt.Errorf("ollama tags: %w", err)
	}
	if modelo == "" {
		modelo = o.Modelo
	}
	modelo = strings.TrimSpace(modelo)
	if modelo == "" {
		return false, nil
	}
	for _, nombre := range tags {
		if ollamaModeloCoincide(nombre, modelo) {
			return true, nil
		}
	}
	return false, nil
}

func (o *Ollama) obtenerTags(ctx context.Context) ([]string, error) {
	solicitud, err := http.NewRequestWithContext(ctx, http.MethodGet, o.BaseURL+"/api/tags", nil)
	if err != nil {
		return nil, fmt.Errorf("no se pudo crear la solicitud: %w", err)
	}
	respuesta, err := o.Cliente.Do(solicitud)
	if err != nil {
		if ctx.Err() != nil {
			return nil, fmt.Errorf("contexto cancelado: %w", ctx.Err())
		}
		return nil, fmt.Errorf("error de red: %w", err)
	}
	defer respuesta.Body.Close()
	if respuesta.StatusCode != http.StatusOK {
		detalle := leerDetalleError(respuesta.Body)
		if detalle != "" {
			return nil, fmt.Errorf("estado %d: %s", respuesta.StatusCode, detalle)
		}
		return nil, fmt.Errorf("estado %d", respuesta.StatusCode)
	}
	var tags ollamaTagsRespuesta
	if err := json.NewDecoder(respuesta.Body).Decode(&tags); err != nil {
		return nil, fmt.Errorf("respuesta inválida: %w", err)
	}
	nombres := make([]string, 0, len(tags.Models))
	for _, m := range tags.Models {
		if n := strings.TrimSpace(m.Name); n != "" {
			nombres = append(nombres, n)
		}
	}
	return nombres, nil
}

func ollamaModeloCoincide(instalado, esperado string) bool {
	a := normalizarNombreModelo(instalado)
	b := normalizarNombreModelo(esperado)
	if a == "" || b == "" {
		return false
	}
	if a == b {
		return true
	}
	return ollamaNombreSinLatest(a) == ollamaNombreSinLatest(b)
}

func normalizarNombreModelo(nombre string) string {
	return strings.ToLower(strings.TrimSpace(nombre))
}

func ollamaNombreSinLatest(nombre string) string {
	if strings.HasSuffix(nombre, ":latest") {
		return strings.TrimSuffix(nombre, ":latest")
	}
	return nombre
}

// limpiarRespuestaModelo elimina bloques de razonamiento, recorta espacios y
// limita la longitud para uso en voz/UI.
func limpiarRespuestaModelo(s string) string {
	if s == "" {
		return ""
	}
	limpio := reThinkBlock.ReplaceAllString(s, "")
	limpio = reThinkingBlock.ReplaceAllString(limpio, "")
	limpio = reReasoningBlock.ReplaceAllString(limpio, "")
	limpio = reThinkTag.ReplaceAllString(limpio, "")
	limpio = strings.ReplaceAll(limpio, "\r\n", "\n")
	limpio = strings.TrimSpace(limpio)
	limpio = truncarRunes(limpio, ollamaMaxResponseRunes)
	return strings.TrimSpace(limpio)
}

func truncarRunes(s string, max int) string {
	if max <= 0 || utf8.RuneCountInString(s) <= max {
		return s
	}
	runas := []rune(s)
	return string(runas[:max])
}
