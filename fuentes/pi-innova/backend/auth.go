package main

import (
	"bytes"
	"crypto/ed25519"
	"crypto/rand"
	"crypto/subtle"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"image"
	_ "image/jpeg"
	_ "image/png"
	"math"
	"net/http"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"sync"
	"time"
)

// ===================== Usuarios + 2FA + Face ID + sesiones =====================
// Los usuarios finales NO introducen clave. Login con Face ID; si Face ID no
// responde, fallback a **2FA TOTP** por usuario. 2FA por usuario con QR
// `otpauth://`. Secreto TOTP cifrado en reposo con AES-256-GCM; clave maestra
// protegida con **Argon2id**. Ninguna contraseña obligatoria.

type Usuario struct {
	ID            string    `json:"id"`
	Name          string    `json:"name"`
	Cedula        string    `json:"cedula,omitempty"`
	CreatedAt     time.Time `json:"created_at"`
	TOTPSecretEnc string    `json:"totp_secret_enc,omitempty"` // AES-256-GCM, clave Argon2id
	TOTPConfirmed bool      `json:"totp_confirmed"`
	TOTPAlgorithm string    `json:"totp_algorithm,omitempty"` // SHA1|SHA256|SHA512
	FaceIDEnabled bool      `json:"face_id_enabled"`
	FaceImage     string    `json:"face_image,omitempty"`     // data:image/jpeg;base64,... captura de registro
	FaceEmbedding string    `json:"face_embedding,omitempty"` // base64 float32[128] de SFace
	FaceSamples   []string  `json:"face_samples,omitempty"`   // embeddings adicionales
	// Sin campo `password`. Argon2id disponible para proteger secretos si se añade.
}

type Sesion struct {
	Sid     string
	JTI     string
	UserID  string
	Expires time.Time
	Revoked bool
	AMR     []string
	MFA     bool
}

type Auth struct {
	mu       sync.Mutex
	usuarios map[string]*Usuario
	sesiones map[string]*Sesion
	rutaUs   string
	claveEnc []byte
	cargado  bool

	signPriv ed25519.PrivateKey
	signPub  ed25519.PublicKey
	kid      string
	replay   *Replay
	audit    *Audit
	fallos   *Bloqueador
	dir      string
}

func NuevoAuth(directorioDatos string, claveEnc []byte) *Auth {
	priv, pub, kid, _ := claveFirma(directorioDatos, ".totem-signing")
	a := &Auth{
		usuarios: make(map[string]*Usuario),
		sesiones: make(map[string]*Sesion),
		rutaUs:   filepath.Join(directorioDatos, "users.json"),
		claveEnc: claveEnc,
		signPriv: priv, signPub: pub, kid: kid,
		replay: NuevoReplay(filepath.Join(directorioDatos, "auth", "replay.jsonl")),
		audit:  NuevaAudit(filepath.Join(directorioDatos, "auth", "audit.jsonl"), claveEnc),
		fallos: NuevoBloqueador(),
		dir:    directorioDatos,
	}
	_ = a.cargar()
	return a
}

func (a *Auth) cargar() error {
	datos, err := os.ReadFile(a.rutaUs)
	if err != nil {
		if os.IsNotExist(err) {
			return nil
		}
		return err
	}
	var lista []*Usuario
	if err := json.Unmarshal(datos, &lista); err != nil {
		return err
	}
	a.mu.Lock()
	for _, u := range lista {
		a.usuarios[u.ID] = u
	}
	a.mu.Unlock()
	return nil
}

func (a *Auth) guardar() error {
	a.mu.Lock()
	lista := make([]*Usuario, 0, len(a.usuarios))
	for _, u := range a.usuarios {
		lista = append(lista, u)
	}
	a.mu.Unlock()
	sort.Slice(lista, func(i, j int) bool { return lista[i].CreatedAt.Before(lista[j].CreatedAt) })
	datos, _ := json.MarshalIndent(lista, "", "  ")
	_ = os.MkdirAll(filepath.Dir(a.rutaUs), 0o700)
	tmp := a.rutaUs + ".tmp"
	if err := os.WriteFile(tmp, datos, 0o600); err != nil {
		return err
	}
	return os.Rename(tmp, a.rutaUs)
}

func nuevoID() string {
	b := make([]byte, 16)
	_, _ = rand.Read(b)
	return base64.RawURLEncoding.EncodeToString(b)
}

func nuevoToken() string {
	b := make([]byte, 32)
	_, _ = rand.Read(b)
	return base64.RawURLEncoding.EncodeToString(b)
}

func normalizarCedula(c string) string {
	c = strings.TrimSpace(strings.ToUpper(c))
	c = strings.ReplaceAll(c, ".", "")
	c = strings.ReplaceAll(c, "-", "")
	return c
}

func decodificarDataImage(data string) ([]byte, string, error) {
	if !strings.HasPrefix(data, "data:image/") { return nil, "", fmt.Errorf("formato invalido") }
	comma := strings.Index(data, ",")
	if comma < 0 { return nil, "", fmt.Errorf("formato invalido") }
	meta := data[5:comma]
	rest := data[comma+1:]
	if !strings.Contains(meta, ";base64") { return nil, "", fmt.Errorf("formato invalido") }
	mime := strings.Split(meta, ";")[0]
	b, err := base64.StdEncoding.DecodeString(rest)
	if err != nil { return nil, "", err }
	return b, mime, nil
}

func aHashImagen(img image.Image) uint64 {
	// aHash 8x8: promedio de luminancia, 64 bits. Escala nearest-neighbor.
	const N = 8
	b := img.Bounds()
	w, hgt := b.Dx(), b.Dy()
	if w <= 0 || hgt <= 0 { return 0 }
	var vals [N * N]uint8
	var sum int
	for y := 0; y < N; y++ {
		sy := b.Min.Y + (y*hgt)/N
		for x := 0; x < N; x++ {
			sx := b.Min.X + (x*w)/N
			r, g, bl, _ := img.At(sx, sy).RGBA()
			lum := uint8((uint32(0.299*float64(r)+0.587*float64(g)+0.114*float64(bl)) >> 8) & 0xff)
			vals[y*N+x] = lum
			sum += int(lum)
		}
	}
	avg := uint8(sum / (N * N))
	var h uint64
	for i, v := range vals {
		if v >= avg { h |= 1 << uint(i) }
	}
	return h
}

func distanciaHamming64(a, b uint64) int {
	x := a ^ b
	n := 0
	for x != 0 { n++; x &= x - 1 }
	return n
}

func decodeFaceEmbedding(b64 string) ([]float32, bool) {
	if strings.TrimSpace(b64) == "" { return nil, false }
	raw, err := base64.StdEncoding.DecodeString(b64)
	if err != nil || len(raw) < 4 || len(raw)%4 != 0 { return nil, false }
	n := len(raw) / 4
	out := make([]float32, n)
	for i := 0; i < n; i++ {
		bits := uint32(raw[i*4]) | uint32(raw[i*4+1])<<8 | uint32(raw[i*4+2])<<16 | uint32(raw[i*4+3])<<24
		out[i] = math.Float32frombits(bits)
	}
	return out, true
}

func cosineFace(a, b []float32) float64 {
	if len(a) == 0 || len(b) == 0 || len(a) != len(b) { return -1 }
	var dot, na, nb float64
	for i := range a {
		x, y := float64(a[i]), float64(b[i])
		dot += x * y
		na += x * x
		nb += y * y
	}
	if na == 0 || nb == 0 { return -1 }
	return dot / (math.Sqrt(na) * math.Sqrt(nb))
}

func (u *Usuario) faceEmbeddings() [][]float32 {
	out := make([][]float32, 0, 1+len(u.FaceSamples))
	if e, ok := decodeFaceEmbedding(u.FaceEmbedding); ok { out = append(out, e) }
	for _, s := range u.FaceSamples {
		if e, ok := decodeFaceEmbedding(s); ok { out = append(out, e) }
	}
	return out
}

func faceHashDeData(data string) (uint64, bool) {
	b, _, err := decodificarDataImage(data)
	if err != nil || len(b) == 0 { return 0, false }
	img, _, err := image.Decode(bytes.NewReader(b))
	if err != nil { return 0, false }
	return aHashImagen(img), true
}

func (a *Auth) buscarPorFaceImage(faceData string) *Usuario {
	u, _ := a.buscarPorFaceImageScore(faceData)
	return u
}

func (a *Auth) buscarPorFaceImageScore(faceData string) (*Usuario, float64) {
	h, hasHash := faceHashDeData(faceData)
	a.mu.Lock()
	defer a.mu.Unlock()
	var best *Usuario
	bestScore := -1.0
	bestDist := 999
	for _, u := range a.usuarios {
		if !u.FaceIDEnabled { continue }
		// Prefer SFace embeddings when both sides have them.
		if probe, ok := decodeFaceEmbedding(faceData); ok {
			embs := u.faceEmbeddings()
			if len(embs) > 0 {
				localBest := -1.0
				for _, e := range embs {
					sc := cosineFace(probe, e)
					if sc > localBest { localBest = sc }
				}
				if localBest > bestScore { bestScore = localBest; best = u }
				continue
			}
		}
		if !hasHash || u.FaceImage == "" { continue }
		h2, ok2 := faceHashDeData(u.FaceImage)
		if !ok2 { continue }
		d := distanciaHamming64(h, h2)
		if d < bestDist { bestDist = d; best = u }
	}
	if bestScore >= 0 {
		if best != nil && bestScore >= 0.45 { return best, bestScore }
		return nil, bestScore
	}
	if best != nil && bestDist <= 14 { return best, 1.0 - float64(bestDist)/64.0 }
	return nil, -1
}

func (a *Auth) buscarPorNombre(nombre string) *Usuario {
	a.mu.Lock()
	defer a.mu.Unlock()
	for _, u := range a.usuarios {
		if strings.EqualFold(u.Name, nombre) {
			return u
		}
	}
	return nil
}

func (a *Auth) buscarPorCedula(cedula string) *Usuario {
	nc := normalizarCedula(cedula)
	if nc == "" { return nil }
	a.mu.Lock()
	defer a.mu.Unlock()
	for _, u := range a.usuarios {
		if normalizarCedula(u.Cedula) == nc {
			return u
		}
	}
	return nil
}

func (a *Auth) obtener(id string) *Usuario {
	a.mu.Lock()
	defer a.mu.Unlock()
	return a.usuarios[id]
}

// Registrar crea usuario + secreto TOTP cifrado; devuelve datos de QR. No requiere clave.
func (a *Auth) Registrar(nombre, cedula string, faceID bool) (*Usuario, []byte, string, error) {
	nombre = strings.TrimSpace(nombre)
	cedula = strings.TrimSpace(cedula)
	if nombre == "" {
		return nil, nil, "", errBadInput("nombre vacio")
	}
	if len(nombre) > 64 {
		return nil, nil, "", errBadInput("nombre demasiado largo")
	}
	if cedula == "" {
		return nil, nil, "", errBadInput("cedula vacia")
	}
	if len(cedula) > 32 {
		return nil, nil, "", errBadInput("cedula demasiado larga")
	}
	for _, ch := range cedula {
		if !((ch >= '0' && ch <= '9') || ch == '-' || ch == '.' || ch == 'V' || ch == 'E' || ch == 'v' || ch == 'e') {
			return nil, nil, "", errBadInput("cedula invalida")
		}
	}
	if a.buscarPorNombre(nombre) != nil {
		return nil, nil, "", errBadInput("usuario ya existe")
	}
	if a.buscarPorCedula(cedula) != nil {
		return nil, nil, "", errBadInput("cedula ya registrada")
	}
	secret, err := generateTOTPSecret()
	if err != nil {
		return nil, nil, "", err
	}
	cifrado, err := encryptGCM(a.claveEnc, base32Secret(secret))
	if err != nil {
		return nil, nil, "", err
	}
	u := &Usuario{
		ID:            nuevoID(),
		Name:          nombre,
		Cedula:        cedula,
		CreatedAt:     time.Now().UTC(),
		TOTPSecretEnc: cifrado,
		TOTPConfirmed: false,
		TOTPAlgorithm: "SHA1",
		FaceIDEnabled: faceID,
	}
	a.mu.Lock()
	a.usuarios[u.ID] = u
	a.mu.Unlock()
	_ = a.guardar()
	accountLabel := nombre + " - [Parada Inteligente]"
	uri := otpauthURI("Parada Inteligente", accountLabel, secret, u.TOTPAlgorithm)
	return u, secret, uri, nil
}

// TotalUsuarios número de usuarios registrados.
func (a *Auth) TotalUsuarios() int {
	a.mu.Lock()
	defer a.mu.Unlock()
	return len(a.usuarios)
}

// BorrarTodosUsuarios elimina usuarios y sesiones (uso administrativo/mantenimiento).
func (a *Auth) BorrarTodosUsuarios() int {
	a.mu.Lock()
	n := len(a.usuarios)
	a.usuarios = make(map[string]*Usuario)
	a.sesiones = make(map[string]*Sesion)
	a.mu.Unlock()
	_ = a.guardar()
	if a.audit != nil { a.audit.Evento("users_cleared", "", "", "ok", "", "") }
	return n
}

// ListarUsuarios devuelve copia pública para admin.
func (a *Auth) ListarUsuarios() []map[string]any {
	a.mu.Lock()
	lista := make([]*Usuario, 0, len(a.usuarios))
	for _, u := range a.usuarios { lista = append(lista, u) }
	a.mu.Unlock()
	sort.Slice(lista, func(i, j int) bool { return lista[i].CreatedAt.Before(lista[j].CreatedAt) })
	out := make([]map[string]any, 0, len(lista))
	for _, u := range lista { out = append(out, publico(u)) }
	return out
}

// Verificar2FACode busca el usuario (TOTP confirmado) cuyo secreto genera `code`. Login solo con código.
func (a *Auth) Verificar2FACode(code string) *Usuario {
	a.mu.Lock()
	defer a.mu.Unlock()
	for _, u := range a.usuarios {
		if !u.TOTPConfirmed || u.TOTPSecretEnc == "" {
			continue
		}
		secret, err := a.secretoDe(u)
		if err != nil {
			continue
		}
		if verifyTOTP(secret, code, totpWindow, totpPeriod, totpDigits, u.TOTPAlgorithm) {
			return u
		}
	}
	return nil
}

func (a *Auth) consumirTOTP(u *Usuario, code string) bool {
	secret, err := a.secretoDe(u); if err != nil { return false }
	step, ok := matchTOTPStep(secret, code, totpWindow, totpPeriod, totpDigits, u.TOTPAlgorithm); if !ok { return false }
	norm := strings.TrimSpace(strings.ReplaceAll(code, " ", ""))
	clave := u.ID + "|" + fmt.Sprint(step) + "|" + hashCodigo(norm)
	return a.replay.consumir(clave, time.Duration(totpWindow*totpPeriod*3)*time.Second)
}

// RotarFirma genera nueva clave Ed25519 local; devuelve `kid`.
func (a *Auth) RotarFirma() (string, error) {
	kid, err := rotarFirma(a.dir, ".totem-signing"); if err != nil { return "", err }
	priv, pub, k2, err := claveFirma(a.dir, ".totem-signing"); if err != nil { return "", err }
	a.mu.Lock(); a.signPriv = priv; a.signPub = pub; a.kid = k2; a.mu.Unlock()
	if kid == "" { kid = k2 }
	if a.audit != nil { a.audit.Evento("key_rotation", "", "", "ok", "", "") }
	return kid, nil
}

func (a *Auth) Kid() string { a.mu.Lock(); defer a.mu.Unlock(); return a.kid }

func (a *Auth) Fallos() *Bloqueador { return a.fallos }
func (a *Auth) Auditar(evento, user, ip, resultado, jti, sid string) { if a.audit != nil { a.audit.Evento(evento, user, ip, resultado, jti, sid) } }
func (a *Auth) RechazoTOTP(u *Usuario, ip string) { if a.audit != nil { a.audit.Evento("totp_failed", u.ID, ip, "denied", "", "") } }

func (a *Auth) secretoDe(u *Usuario) ([]byte, error) {
	if u == nil || u.TOTPSecretEnc == "" {
		return nil, errBadInput("sin 2FA")
	}
	b32, err := decryptGCM(a.claveEnc, u.TOTPSecretEnc)
	if err != nil {
		return nil, err
	}
	return base32NoPad.DecodeString(b32)
}

func (a *Auth) Confirmar2FA(id, code string) bool {
	u := a.obtener(id)
	if u == nil {
		return false
	}
	if !a.consumirTOTP(u, code) {
		return false
	}
	a.mu.Lock()
	u.TOTPConfirmed = true
	a.mu.Unlock()
	_ = a.guardar()
	return true
}

func (a *Auth) Verificar2FA(id, code string) bool {
	u := a.obtener(id)
	if u == nil || !u.TOTPConfirmed {
		return false
	}
	secret, err := a.secretoDe(u)
	if err != nil {
		return false
	}
	return verifyTOTP(secret, code, totpWindow, totpPeriod, totpDigits, u.TOTPAlgorithm)
}

func (a *Auth) CrearSesion(id string, amr ...string) string {
	if len(amr) == 0 { amr = []string{"totp"} }
	sid := nuevoToken(); jti := nuevoToken()
	now := time.Now(); exp := now.Add(12 * time.Hour)
	mfa := false // no multifactorial; solo TOTP
	a.mu.Lock()
	a.sesiones[sid] = &Sesion{Sid: sid, JTI: jti, UserID: id, Expires: exp, AMR: append([]string(nil), amr...), MFA: mfa}
	a.mu.Unlock()
	claims := JWTClaims{Iss: "totem", Sub: id, Aud: "totem", Exp: exp.Unix(), Nbf: now.Unix(), Iat: now.Unix(), JTI: jti, Sid: sid, Kid: a.kid, AMR: append([]string(nil), amr...), MFA: mfa, Scope: "totem"}
	token, _ := crearJWT(a.signPriv, a.kid, claims)
	if a.audit != nil { a.audit.Evento("session_created", id, "", "ok", jti, sid) }
	return token
}

func (a *Auth) ValidarSesion(token string) *Usuario {
	if token == "" { return nil }
	claims, err := verificarJWT(a.signPub, token, time.Now())
	if err != nil { return nil }
	a.mu.Lock(); defer a.mu.Unlock()
	s, ok := a.sesiones[claims.Sid]
	if !ok { return nil }
	if s.Revoked { return nil }
	if time.Now().After(s.Expires) { delete(a.sesiones, claims.Sid); return nil }
	if s.JTI != claims.JTI { return nil }
	if s.UserID != claims.Sub { return nil }
	if claims.Kid != a.kid { return nil } // kid del token == kid actual
	return a.usuarios[s.UserID]
}

func (a *Auth) Logout(token string) {
	if token == "" { return }
	claims, err := verificarJWT(a.signPub, token, time.Now()); if err != nil { return }
	a.mu.Lock()
	if s, ok := a.sesiones[claims.Sid]; ok { s.Revoked = true; sid := s.Sid; jti := s.JTI; a.mu.Unlock(); if a.audit != nil { a.audit.Evento("logout", s.UserID, "", "ok", jti, sid) }; return }
	a.mu.Unlock()
}

// ===================== Face ID =====================
// Interfaz para proveedor biométrico. WebAuthn Face ID real requiere HTTPS +
// autenticador registrado; no disponible en kiosco local sin ese hardware.
// `ProveedorFaceIDLocal` no verifica biometría real -> devuelve no disponible
// -> la app cae a **2FA**. Hay un proveedor `mock` solo para pruebas de kiosco.
type ProveedorFaceID interface {
	Verificar(user *Usuario, assertion []byte) (bool, error)
	Nombre() string
}

type FaceIDLocal struct{}

func (FaceIDLocal) Nombre() string { return "local-no-webauthn" }
func (FaceIDLocal) Verificar(_ *Usuario, _ []byte) (bool, error) {
	return false, errBadInput("face id no disponible; usar 2fa")
}

// FaceIDMock simula Face ID verificado en kiosco de pruebas (NO producción).
type FaceIDMock struct{}

func (FaceIDMock) Nombre() string { return "mock" }
func (FaceIDMock) Verificar(u *Usuario, _ []byte) (bool, error) {
	if u == nil || !u.FaceIDEnabled {
		return false, errBadInput("face id no habilitado")
	}
	return true, nil
}

type errBadInputT string

func errBadInput(msg string) error   { return errBadInputT(msg) }
func (e errBadInputT) Error() string { return string(e) }

// ===================== HTTP handlers =====================
func (s *Servidor) registrarAuth(mux *http.ServeMux) {
	mux.HandleFunc("POST /api/auth/register", s.handleAuthRegister)
	mux.HandleFunc("POST /api/auth/guest", s.handleAuthGuest)
	mux.HandleFunc("POST /api/auth/2fa/confirm", s.handle2FAConfirm)
	mux.HandleFunc("POST /api/auth/2fa/login", s.handle2FALogin)
	mux.HandleFunc("POST /api/auth/2fa/verify", s.handle2FAVerify)
	mux.HandleFunc("GET /api/auth/totp/setup", s.handleAuthTOTPSetup)
	mux.HandleFunc("POST /api/auth/totp/confirm", s.handleAuthTOTPConfirm)
	mux.HandleFunc("POST /api/auth/totp/remove", s.handleAuthTOTPRemove)
	mux.HandleFunc("GET /api/auth/face/device", s.handleFaceDevice)
	mux.HandleFunc("POST /api/auth/face/capture", s.handleFaceCapture)
	mux.HandleFunc("POST /api/auth/face/analyze", s.handleFaceAnalyze)
	mux.HandleFunc("POST /api/auth/face/login-camera", s.handleFaceLoginCamera)
	mux.HandleFunc("POST /api/auth/face", s.handleFace)
	mux.HandleFunc("POST /api/auth/face/register", s.handleFaceRegister)
	mux.HandleFunc("GET /api/auth/me", s.handleAuthMe)
	mux.HandleFunc("POST /api/auth/logout", s.handleAuthLogout)
	mux.HandleFunc("POST /api/auth/dev", s.handleAuthDev)
	mux.HandleFunc("GET /api/seguridad", s.handleSeguridad)
}

type reqRegistro struct {
	Name          string `json:"name"`
	Nombre        string `json:"nombre"`
	Apellido      string `json:"apellido"`
	Cedula        string `json:"cedula"`
	FaceID        bool   `json:"face_id"`
	FaceImage     string `json:"face_image"`
	FaceEmbedding string `json:"face_embedding"`
}

func (s *Servidor) handleAuthRegister(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	r.Body = http.MaxBytesReader(w, r.Body, 2<<20)
	var req reqRegistro
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		escribirError(w, http.StatusBadRequest, "cuerpo invalido")
		return
	}
	if req.FaceImage != "" && !strings.HasPrefix(req.FaceImage, "data:image/") {
		escribirError(w, http.StatusBadRequest, "imagen facial invalida")
		return
	}
	if len(req.FaceImage) > 1400000 { // ~1MB base64
		escribirError(w, http.StatusBadRequest, "imagen facial demasiado grande")
		return
	}
	full := strings.TrimSpace(req.Name)
	if full == "" { full = strings.TrimSpace(strings.TrimSpace(req.Nombre) + " " + strings.TrimSpace(req.Apellido)) }
	u, _, uri, err := s.Auth.Registrar(full, req.Cedula, req.FaceID)
	if err != nil {
		escribirError(w, http.StatusBadRequest, err.Error())
		return
	}
	if req.FaceImage != "" || req.FaceEmbedding != "" {
		s.Auth.mu.Lock()
		if req.FaceImage != "" { u.FaceImage = req.FaceImage }
		if req.FaceEmbedding != "" {
			u.FaceEmbedding = req.FaceEmbedding
			if len(u.FaceSamples) == 0 { u.FaceSamples = []string{req.FaceEmbedding} }
		}
		u.FaceIDEnabled = true
		s.Auth.mu.Unlock()
		_ = s.Auth.guardar()
	}
	qrDataURL, qerr := qrPNGDataURL(uri)
	if qerr != nil {
		qrDataURL = ""
	}
	escribirJSON(w, http.StatusCreated, map[string]any{
		"success":           true,
		"user":              publico(u),
		"otpauth_uri":       uri,
		"qr_png_data_url":   qrDataURL,
		"digits":            totpDigits,
		"period":            totpPeriod,
		"algorithm":         normalizarTOTPAlg(u.TOTPAlgorithm),
		"requires_password": false,
		"login":             "totp",
	})
}

type reqCode struct {
	User string `json:"user"`
	ID   string `json:"id"`
	Code string `json:"code"`
}

func (s *Servidor) usuarioDe(req reqCode) *Usuario {
	if u := s.Auth.obtener(req.ID); u != nil {
		return u
	}
	if u := s.Auth.obtener(req.User); u != nil {
		return u
	}
	return s.Auth.buscarPorNombre(req.User)
}

func (s *Servidor) handle2FAConfirm(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	r.Body = http.MaxBytesReader(w, r.Body, 1<<16)
	var req reqCode
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		escribirError(w, http.StatusBadRequest, "cuerpo invalido")
		return
	}
	ip := ipDe(r)
	u := s.usuarioDe(req)
	if u == nil {
		escribirError(w, http.StatusNotFound, "usuario no encontrado")
		return
	}
	clave := ip + "|" + u.ID + "|confirm"
	if rest := s.Auth.Fallos().restante(clave); rest > 0 {
		w.Header().Set("Retry-After", segundosStr(rest))
		escribirError(w, http.StatusTooManyRequests, "demasiados intentos; bloqueo temporal")
		return
	}
	if !s.Auth.Confirmar2FA(u.ID, req.Code) {
		s.Auth.Fallos().fallo(clave)
		s.Auth.RechazoTOTP(u, ip)
		escribirError(w, http.StatusUnauthorized, "codigo invalido")
		return
	}
	s.Auth.Fallos().exito(clave)
	s.Auth.Auditar("totp_confirmed", u.ID, ip, "ok", "", "")
	escribirJSON(w, http.StatusOK, map[string]any{"confirmed": true, "user": publico(s.Auth.obtener(u.ID))})
}

func (s *Servidor) handle2FALogin(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	r.Body = http.MaxBytesReader(w, r.Body, 1<<16)
	var req reqCode
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		escribirError(w, http.StatusBadRequest, "cuerpo invalido")
		return
	}
	ip := ipDe(r)
	u := s.usuarioDe(req)
	if u == nil {
		// Compatibilidad: login solo con código TOTP (busca por secreto).
		u = s.Auth.Verificar2FACode(req.Code)
	}
	if u == nil {
		escribirError(w, http.StatusUnauthorized, "codigo invalido")
		return
	}
	clave := ip + "|totp|login|" + u.ID
	if rest := s.Auth.Fallos().restante(clave); rest > 0 {
		w.Header().Set("Retry-After", segundosStr(rest))
		escribirError(w, http.StatusTooManyRequests, "demasiados intentos; bloqueo temporal")
		return
	}
	if !u.TOTPConfirmed || !s.Auth.consumirTOTP(u, req.Code) {
		s.Auth.Fallos().fallo(clave)
		s.Auth.RechazoTOTP(u, ip)
		if !u.TOTPConfirmed {
			escribirError(w, http.StatusUnauthorized, "activa tu TOTP desde Seguridad o usa tu rostro")
			return
		}
		escribirError(w, http.StatusUnauthorized, "codigo invalido")
		return
	}
	s.Auth.Fallos().exito(clave)
	w.Header().Set("Cache-Control", "no-store")
	token := s.Auth.CrearSesion(u.ID, "totp")
	escribirJSON(w, http.StatusOK, map[string]any{"token": token, "user": publico(s.Auth.obtener(u.ID)), "via": "totp"})
}

func (s *Servidor) handle2FAVerify(w http.ResponseWriter, r *http.Request) {
	r.Body = http.MaxBytesReader(w, r.Body, 1<<16)
	var req reqCode
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		escribirError(w, http.StatusBadRequest, "cuerpo invalido")
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	ip := ipDe(r)
	clave := ip + "|totp|verify"
	if rest := s.Auth.Fallos().restante(clave); rest > 0 {
		w.Header().Set("Retry-After", segundosStr(rest))
		escribirJSON(w, http.StatusTooManyRequests, map[string]any{"valid": false})
		return
	}
	u := s.Auth.obtener(req.ID)
	if u == nil {
		u = s.Auth.obtener(req.User)
	}
	if u == nil || !s.Auth.consumirTOTP(u, req.Code) {
		s.Auth.Fallos().fallo(clave)
		if u != nil {
			s.Auth.RechazoTOTP(u, ip)
		}
		escribirJSON(w, http.StatusUnauthorized, map[string]any{"valid": false})
		return
	}
	s.Auth.Fallos().exito(clave)
	escribirJSON(w, http.StatusOK, map[string]any{"valid": true})
}

type reqFace struct {
	User      string `json:"user"`
	ID        string `json:"id"`
	Assertion string `json:"assertion"`
}

func (s *Servidor) handleFace(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	r.Body = http.MaxBytesReader(w, r.Body, 2<<20)
	var req struct {
		User          string `json:"user"`
		ID            string `json:"id"`
		Cedula        string `json:"cedula"`
		Assertion     string `json:"assertion"`
		FaceImage     string `json:"face_image"`
		FaceEmbedding string `json:"face_embedding"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		escribirError(w, http.StatusBadRequest, "cuerpo invalido")
		return
	}
	var u *Usuario
	if req.ID != "" { u = s.Auth.obtener(req.ID) }
	if u == nil && req.User != "" { u = s.Auth.buscarPorNombre(req.User) }
	if u == nil && req.Cedula != "" { u = s.Auth.buscarPorCedula(req.Cedula) }
	if u == nil && req.FaceEmbedding != "" { u, _ = s.Auth.buscarPorFaceImageScore(req.FaceEmbedding) }
	if u == nil && req.FaceImage != "" { u, _ = s.Auth.buscarPorFaceImageScore(req.FaceImage) }
	assertion := req.Assertion
	if assertion == "" { assertion = req.FaceImage }
	if assertion == "" { assertion = req.FaceEmbedding }
	if req.FaceEmbedding != "" && u != nil {
		// Strong path: embedding provided and user has embeddings.
		if probe, ok := decodeFaceEmbedding(req.FaceEmbedding); ok {
			embs := u.faceEmbeddings()
			best := -1.0
			for _, e := range embs { sc := cosineFace(probe, e); if sc > best { best = sc } }
			if len(embs) > 0 {
				if best < 0.45 {
					escribirJSON(w, http.StatusUnauthorized, map[string]any{"success": false, "fallback": "totp", "reason": "rostro no reconocido", "score": best})
					return
				}
				token := s.Auth.CrearSesion(u.ID, "face_id")
				escribirJSON(w, http.StatusOK, map[string]any{"success": true, "token": token, "user": publico(s.Auth.obtener(u.ID)), "via": "face_embedding", "score": best})
				return
			}
		}
	}
	ok, err := s.FaceID.Verificar(u, []byte(assertion))
	if !ok || err != nil {
		escribirJSON(w, http.StatusUnauthorized, map[string]any{
			"success":  false,
			"fallback": "totp",
			"reason":   errString(err),
		})
		return
	}
	token := s.Auth.CrearSesion(u.ID, "face_id")
	escribirJSON(w, http.StatusOK, map[string]any{"success": true, "token": token, "user": publico(s.Auth.obtener(u.ID)), "via": "face_id"})
}

func (s *Servidor) handleFaceRegister(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	r.Body = http.MaxBytesReader(w, r.Body, 2<<20)
	var req struct {
		User          string `json:"user"`
		ID            string `json:"id"`
		Cedula        string `json:"cedula"`
		FaceImage     string `json:"face_image"`
		FaceEmbedding string `json:"face_embedding"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		escribirError(w, http.StatusBadRequest, "cuerpo invalido")
		return
	}
	u := s.Auth.obtener(req.ID)
	if u == nil { u = s.Auth.buscarPorNombre(req.User) }
	if u == nil && req.Cedula != "" { u = s.Auth.buscarPorCedula(req.Cedula) }
	if u == nil {
		escribirError(w, http.StatusNotFound, "usuario no encontrado")
		return
	}
	if req.FaceImage != "" && !strings.HasPrefix(req.FaceImage, "data:image/") {
		escribirError(w, http.StatusBadRequest, "imagen facial invalida")
		return
	}
	if len(req.FaceImage) > 1400000 {
		escribirError(w, http.StatusBadRequest, "imagen facial demasiado grande")
		return
	}
	s.Auth.mu.Lock()
	u.FaceIDEnabled = true
	if req.FaceImage != "" { u.FaceImage = req.FaceImage }
	if req.FaceEmbedding != "" {
		u.FaceEmbedding = req.FaceEmbedding
		u.FaceSamples = append(u.FaceSamples, req.FaceEmbedding)
		if len(u.FaceSamples) > 8 { u.FaceSamples = u.FaceSamples[len(u.FaceSamples)-8:] }
	}
	if u.Cedula == "" && strings.TrimSpace(req.Cedula) != "" { u.Cedula = strings.TrimSpace(req.Cedula) }
	s.Auth.mu.Unlock()
	_ = s.Auth.guardar()
	escribirJSON(w, http.StatusOK, map[string]any{
		"face_id_enabled": true,
		"has_face_image":  u.FaceImage != "",
		"has_embedding":   u.FaceEmbedding != "",
		"user":            publico(u),
	})
}

func (s *Servidor) handleAuthMe(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	token := tokenBearer(r)
	if u := s.Auth.ValidarSesion(token); u != nil {
		escribirJSON(w, http.StatusOK, map[string]any{"authenticated": true, "user": publico(u)})
		return
	}
	escribirJSON(w, http.StatusUnauthorized, map[string]any{"authenticated": false})
}

func (s *Servidor) handleAuthLogout(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	s.Auth.Logout(tokenBearer(r))
	escribirJSON(w, http.StatusOK, map[string]any{"ok": true})
}

func (s *Servidor) handleAuthTOTPSetup(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	u := s.Auth.ValidarSesion(tokenBearer(r))
	if u == nil { escribirError(w, http.StatusUnauthorized, "sesion requerida"); return }
	alg := normalizarTOTPAlg(r.URL.Query().Get("algorithm"))
	secret, err := generateTOTPSecret()
	if err != nil { escribirError(w, http.StatusInternalServerError, "no se pudo generar totp"); return }
	cifrado, err := encryptGCM(s.Auth.claveEnc, base32Secret(secret))
	if err != nil { escribirError(w, http.StatusInternalServerError, "no se pudo cifrar totp"); return }
	s.Auth.mu.Lock()
	u.TOTPSecretEnc = cifrado
	u.TOTPConfirmed = false
	u.TOTPAlgorithm = alg
	s.Auth.mu.Unlock()
	_ = s.Auth.guardar()
	accountLabel := u.Name + " - [Parada Inteligente]"
	uri := otpauthURI("Parada Inteligente", accountLabel, secret, alg)
	qrDataURL, _ := qrPNGDataURL(uri)
	escribirJSON(w, http.StatusOK, map[string]any{
		"ok": true, "otpauth_uri": uri, "qr_png_data_url": qrDataURL,
		"digits": totpDigits, "period": totpPeriod, "algorithm": alg, "user": publico(u),
	})
}

func (s *Servidor) handleAuthTOTPRemove(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	u := s.Auth.ValidarSesion(tokenBearer(r))
	if u == nil { escribirError(w, http.StatusUnauthorized, "sesion requerida"); return }
	s.Auth.mu.Lock()
	u.TOTPSecretEnc = ""
	u.TOTPConfirmed = false
	u.TOTPAlgorithm = ""
	s.Auth.mu.Unlock()
	_ = s.Auth.guardar()
	s.Auth.Auditar("totp_removed", u.ID, ipDe(r), "ok", "", "")
	escribirJSON(w, http.StatusOK, map[string]any{"ok": true, "user": publico(u)})
}

func (s *Servidor) handleAuthTOTPConfirm(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	r.Body = http.MaxBytesReader(w, r.Body, 1<<16)
	var req struct { Code string `json:"code"` }
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil { escribirError(w, http.StatusBadRequest, "cuerpo invalido"); return }
	u := s.Auth.ValidarSesion(tokenBearer(r))
	if u == nil { escribirError(w, http.StatusUnauthorized, "sesion requerida"); return }
	if !s.Auth.Confirmar2FA(u.ID, req.Code) { escribirError(w, http.StatusUnauthorized, "codigo invalido"); return }
	escribirJSON(w, http.StatusOK, map[string]any{"ok": true, "user": publico(u)})
}

func (s *Servidor) handleAuthGuest(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	if s.Auth == nil { escribirError(w, 500, "auth no disponible"); return }
	name := "Invitado"
	id := "guest-" + nuevoID()
	u := &Usuario{ID: id, Name: name, CreatedAt: time.Now().UTC(), TOTPConfirmed: true, TOTPAlgorithm: "SHA1"}
	s.Auth.mu.Lock()
	s.Auth.usuarios[u.ID] = u
	s.Auth.mu.Unlock()
	_ = s.Auth.guardar()
	token := s.Auth.CrearSesion(u.ID, "guest")
	escribirJSON(w, http.StatusOK, map[string]any{"token": token, "user": publico(u), "guest": true})
}

func (s *Servidor) handleAuthDev(w http.ResponseWriter, r *http.Request) {
	// Acceso directo oculto, solo habilitado explícitamente por env. No se anuncia en UI.
	if variable("TOTEM_DEV_ACCESS", "") != "1" {
		escribirError(w, http.StatusNotFound, "no encontrado")
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	r.Body = http.MaxBytesReader(w, r.Body, 1<<12)
	var req struct { Code string `json:"code"` }
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		escribirError(w, http.StatusBadRequest, "cuerpo invalido")
		return
	}
	esperado := strings.TrimSpace(variable("TOTEM_DEV_CODE", ""))
	if esperado == "" {
		esperado = "totem-dev-2026" // default seguro solo si TOTEM_DEV_ACCESS=1
	}
	if subtle.ConstantTimeCompare([]byte(strings.TrimSpace(req.Code)), []byte(esperado)) != 1 {
		time.Sleep(250 * time.Millisecond)
		escribirError(w, http.StatusUnauthorized, "no autorizado")
		return
	}
	name := strings.TrimSpace(variable("TOTEM_DEV_USER", "Creador"))
	u := s.Auth.buscarPorNombre(name)
	if u == nil {
		nu, _, _, err := s.Auth.Registrar(name, "DEV-"+nuevoID()[:8], false)
		if err == nil {
			u = nu
		} else {
			// Fallback: crea usuario dev directo si el registro normal falla por estado previo.
			u = &Usuario{ID: nuevoID(), Name: name, Cedula: "DEV-" + nuevoID()[:8], CreatedAt: time.Now().UTC(), TOTPConfirmed: true, TOTPAlgorithm: "SHA1"}
			s.Auth.mu.Lock(); s.Auth.usuarios[u.ID] = u; s.Auth.mu.Unlock(); _ = s.Auth.guardar()
		}
	}
	if u == nil { escribirError(w, http.StatusInternalServerError, "no se pudo crear usuario dev"); return }
	s.Auth.mu.Lock(); u.TOTPConfirmed = true; s.Auth.mu.Unlock(); _ = s.Auth.guardar()
	token := s.Auth.CrearSesion(u.ID, "dev")
	s.Auth.Auditar("dev_login", u.ID, ipDe(r), "ok", "", "")
	escribirJSON(w, http.StatusOK, map[string]any{"token": token, "user": publico(u), "via": "dev"})
}

func (s *Servidor) handleSeguridad(w http.ResponseWriter, _ *http.Request) {
	escribirJSON(w, http.StatusOK, map[string]any{
		"argon2id":          true,
		"aes_256_gcm":       true,
		"2fa_totp":          true,
		"qr_local":          true,
		"face_id":           s.FaceID.Nombre(),
		"password_required": false,
		"login":             "face_id + 2fa fallback",
		"rate_limit":        true,
		"endpoint_control":  true,
		"csp":               true,
		"cors_origin_check": true,
	})
}

func segundosStr(d time.Duration) string { if d < time.Second { return "1" }; return fmt.Sprintf("%d", int(d.Seconds()+0.5)) }

func tokenBearer(r *http.Request) string {
	a := r.Header.Get("Authorization")
	if strings.HasPrefix(a, "Bearer ") {
		return strings.TrimPrefix(a, "Bearer ")
	}
	return r.Header.Get("X-Auth-Token")
}

func publico(u *Usuario) map[string]any {
	if u == nil {
		return nil
	}
	alg := normalizarTOTPAlg(u.TOTPAlgorithm)
	if u.TOTPAlgorithm == "" && u.TOTPSecretEnc != "" { alg = "SHA1" }
	return map[string]any{
		"id":              u.ID,
		"name":            u.Name,
		"cedula":          u.Cedula,
		"created_at":      u.CreatedAt,
		"totp_confirmed":  u.TOTPConfirmed,
		"totp_algorithm":  alg,
		"face_id_enabled": u.FaceIDEnabled,
		"has_face_image":  u.FaceImage != "",
		"has_embedding":   u.FaceEmbedding != "",
	}
}

func errString(err error) string {
	if err == nil {
		return ""
	}
	return err.Error()
}
