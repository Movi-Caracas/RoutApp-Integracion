package main

import (
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestNormalizar(t *testing.T) {
	tests := []struct {
		in, want string
	}{
		{"Árbol Ñandú", "arbol nandu"},
		{"HÓSPITAL", "hospital"},
		{"ya normal", "ya normal"},
		{"", ""},
	}
	for _, tt := range tests {
		if got := normalizar(tt.in); got != tt.want {
			t.Fatalf("normalizar(%q) = %q, want %q", tt.in, got, tt.want)
		}
	}
}

func TestContieneAlguno(t *testing.T) {
	if !contieneAlguno("quiero ir caminando al parque", "carro", "caminando") {
		t.Fatal("expected match")
	}
	if contieneAlguno("quiero ir en bus", "carro", "caminando") {
		t.Fatal("unexpected match")
	}
	// contieneAlguno normaliza opciones; el texto de entrada debe venir normalizado como en el código.
	if !contieneAlguno(normalizar("Buenos Días"), "buenos dias") {
		t.Fatal("expected normalized match")
	}
}

func TestModoPorTexto(t *testing.T) {
	tests := []struct {
		in, want string
	}{
		{"quiero ir caminando", "walk"},
		{"voy a pie", "walk"},
		{"vamos en carro", "drive"},
		{"prefiero ir en auto", "drive"},
		{"como llego en bus", "bus"},
		{"ruta al museo", "bus"},
	}
	for _, tt := range tests {
		if got := modoPorTexto(tt.in); got != tt.want {
			t.Fatalf("modoPorTexto(%q) = %q, want %q", tt.in, got, tt.want)
		}
	}
}

func TestFormatearKm(t *testing.T) {
	tests := []struct {
		metros float64
		want   string
	}{
		{500, "500 metros"},
		{999, "1000 metros"},
		{1000, "1 kilómetros"},
		{1500, "1,5 kilómetros"},
		{2340, "2,3 kilómetros"},
	}
	for _, tt := range tests {
		if got := formatearKm(tt.metros); got != tt.want {
			t.Fatalf("formatearKm(%v) = %q, want %q", tt.metros, got, tt.want)
		}
	}
}

func TestFormatearDuracion(t *testing.T) {
	tests := []struct {
		minutos float64
		want    string
	}{
		{0.5, "menos de un minuto"},
		{1, "1 minuto"},
		{12.4, "12,4 minutos"},
		{60, "1 hora"},
		{75, "1 hora y 15 minutos"},
		{125, "2 horas y 5 minutos"},
	}
	for _, tt := range tests {
		if got := formatearDuracion(tt.minutos); got != tt.want {
			t.Fatalf("formatearDuracion(%v) = %q, want %q", tt.minutos, got, tt.want)
		}
	}
}

func TestTrimFlotante(t *testing.T) {
	tests := []struct {
		in   float64
		want string
	}{
		{36, "36"},
		{36.5, "36.5"},
		{36.25, "36.25"},
		{0, "0"},
	}
	for _, tt := range tests {
		if got := trimFlotante(tt.in); got != tt.want {
			t.Fatalf("trimFlotante(%v) = %q, want %q", tt.in, got, tt.want)
		}
	}
}

func TestRound1(t *testing.T) {
	tests := []struct {
		in   float64
		want float64
	}{
		{1.24, 1.2},
		{1.25, 1.3},
		{2.0, 2.0},
	}
	for _, tt := range tests {
		if got := round1(tt.in); got != tt.want {
			t.Fatalf("round1(%v) = %v, want %v", tt.in, got, tt.want)
		}
	}
}

func TestSanearEntradaLog(t *testing.T) {
	got := sanearEntradaLog("  hola   mundo  ")
	if got != "hola mundo" {
		t.Fatalf("sanear espacios: %q", got)
	}

	secret := sanearEntradaLog("mi password: supersecreto123")
	if strings.Contains(strings.ToLower(secret), "supersecreto123") {
		t.Fatalf("secret no redactado: %q", secret)
	}
	if !strings.Contains(secret, "[REDACTADO]") {
		t.Fatalf("secreto sin marcador: %q", secret)
	}

	email := sanearEntradaLog("escribe a persona@example.com por favor")
	if strings.Contains(email, "persona@example.com") {
		t.Fatalf("email no redactado: %q", email)
	}

	tarjeta := sanearEntradaLog("mi tarjeta es 4111 1111 1111 1111")
	if strings.Contains(tarjeta, "4111") {
		t.Fatalf("tarjeta no redactada: %q", tarjeta)
	}

	largo := strings.Repeat("a", 400)
	truncado := sanearEntradaLog(largo)
	if len([]rune(truncado)) > 281 {
		t.Fatalf("sanear no truncó: %d", len([]rune(truncado)))
	}
}

func TestChatLogAgregarYRecientes(t *testing.T) {
	dir := t.TempDir()
	ruta := filepath.Join(dir, "chatlog.json")
	log := NuevoChatLog(ruta, 3)

	log.Agregar("user", "hola")
	log.Agregar("assistant", "respuesta")
	log.Agregar("system", "ignorar")
	log.Agregar("user", "   ")

	recientes := log.Recientes(10)
	if len(recientes) != 2 {
		t.Fatalf("esperaba 2 entradas, got %d", len(recientes))
	}
	if recientes[0].Role != "user" || recientes[1].Role != "assistant" {
		t.Fatalf("roles inesperados: %+v", recientes)
	}

	log.Agregar("user", "dos")
	log.Agregar("assistant", "tres")
	log.Agregar("user", "cuatro")
	recientes = log.Recientes(10)
	if len(recientes) != 3 {
		t.Fatalf("esperaba recorte a max 3, got %d", len(recientes))
	}
	if recientes[0].Content != "dos" || recientes[2].Content != "cuatro" {
		t.Fatalf("recorte inesperado: %+v", recientes)
	}
}

func TestChatLogResumenParaContexto(t *testing.T) {
	dir := t.TempDir()
	ruta := filepath.Join(dir, "chatlog.json")
	entradas := []EntradaChatLog{
		{Timestamp: "2026-12-01T10:15:00-04:00", Role: "user", Content: "¿Cómo llego al Parque del Este?"},
		{Timestamp: "2026-12-01T10:16:00-04:00", Role: "assistant", Content: "Puedes ir en bus o caminando."},
	}
	datos, err := json.Marshal(entradas)
	if err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(ruta, datos, 0o600); err != nil {
		t.Fatal(err)
	}
	log := NuevoChatLog(ruta, 20)
	resumen := log.ResumenParaContexto(5)
	if resumen == "" {
		t.Fatal("resumen vacío")
	}
	if !strings.Contains(resumen, "Usuario") || !strings.Contains(resumen, "Laura") {
		t.Fatalf("resumen sin roles: %q", resumen)
	}
	if !strings.Contains(resumen, "Parque del Este") {
		t.Fatalf("resumen sin contenido: %q", resumen)
	}
	if len(resumen) > 900 {
		t.Fatalf("resumen demasiado grande: %d", len(resumen))
	}
}

func TestChatLogCorruptoYLimpiar(t *testing.T) {
	dir := t.TempDir()
	ruta := filepath.Join(dir, "chatlog.json")
	if err := os.WriteFile(ruta, []byte("{no-json"), 0o600); err != nil {
		t.Fatal(err)
	}
	log := NuevoChatLog(ruta, 10)
	if got := log.Recientes(5); len(got) != 0 {
		t.Fatalf("esperaba vacío ante corrupción, got %+v", got)
	}
	log.Agregar("user", "hola")
	if log.Len() != 1 {
		t.Fatalf("esperaba len 1, got %d", log.Len())
	}
	log.Limpiar()
	if log.Len() != 0 {
		t.Fatalf("esperaba len 0 tras limpiar, got %d", log.Len())
	}
}
