package main

import (
	"encoding/base64"
	"encoding/json"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strconv"
	"strings"
)

// GET /api/anuncios -> anuncios locales (datos simples). Sin remoto.
func (s *Servidor) handleAnuncios(w http.ResponseWriter, _ *http.Request) {
	ruta := s.AdsFile
	if ruta == "" {
		ruta = filepath.Join("data", "ads", "anuncios.json")
	}
	datos, err := os.ReadFile(ruta)
	if err != nil {
		escribirJSON(w, http.StatusOK, []any{})
		return
	}
	var lista []map[string]any
	if err := json.Unmarshal(datos, &lista); err != nil {
		escribirError(w, http.StatusInternalServerError, "anuncios invalidos")
		return
	}
	w.Header().Set("Cache-Control", "public, max-age=60")
	escribirJSON(w, http.StatusOK, lista)
}

// GET /api/ad-videos -> lista videos de data/ad-videos ordenados por prefijo numérico.
func (s *Servidor) handleAdVideos(w http.ResponseWriter, _ *http.Request) {
	dir := s.adVideosDir()
	entries, err := os.ReadDir(dir)
	if err != nil {
		escribirJSON(w, http.StatusOK, []any{})
		return
	}
	type vid struct {
		name  string
		num   int
		hasN  bool
	}
	reNum := regexp.MustCompile(`^(\d+)`)
	var vids []vid
	for _, e := range entries {
		if e.IsDir() { continue }
		name := e.Name()
		ext := strings.ToLower(filepath.Ext(name))
		switch ext {
		case ".mp4", ".webm", ".ogg", ".mov", ".m4v":
		default:
			continue
		}
		v := vid{name: name, num: 999999}
		if m := reNum.FindStringSubmatch(name); len(m) == 2 {
			if n, err := strconv.Atoi(m[1]); err == nil { v.num = n; v.hasN = true }
		}
		vids = append(vids, v)
	}
	sort.SliceStable(vids, func(i, j int) bool {
		if vids[i].num != vids[j].num { return vids[i].num < vids[j].num }
		return vids[i].name < vids[j].name
	})
	out := make([]map[string]any, 0, len(vids))
	for i, v := range vids {
		id := strings.TrimSuffix(v.name, filepath.Ext(v.name))
		out = append(out, map[string]any{
			"id":    "adv-" + id,
			"kind":  "totem",
			"tag":   map[string]string{"es": "ANUNCIO", "en": "AD", "zh": "广告", "ru": "РЕКЛАМА", "fa": "تبلیغ", "tr": "REKLAM"},
			"title": map[string]string{"es": "Anuncio", "en": "Ad", "zh": "广告", "ru": "Реклама", "fa": "تبلیغ", "tr": "Reklam"},
			"body":  map[string]string{"es": "", "en": "", "zh": "", "ru": "", "fa": "", "tr": ""},
			"place": map[string]string{"es": "", "en": "", "zh": "", "ru": "", "fa": "", "tr": ""},
			"accent":"#19d3da",
			"cta":   map[string]string{"es": "", "en": "", "zh": "", "ru": "", "fa": "", "tr": ""},
			"video": "/ad-videos/" + v.name,
			"order": i + 1,
		})
	}
	w.Header().Set("Cache-Control", "no-store")
	escribirJSON(w, http.StatusOK, out)
}

func (s *Servidor) adVideosDir() string {
	if v := strings.TrimSpace(os.Getenv("TOTEM_AD_VIDEOS_DIR")); v != "" { return v }
	ads := s.AdsFile
	if ads == "" { ads = filepath.Join("data", "ads", "anuncios.json") }
	candidates := []string{
		filepath.Clean(filepath.Join(filepath.Dir(ads), "..", "ad-videos")),
		filepath.Clean(filepath.Join("ad-videos")),
		filepath.Clean(filepath.Join(filepath.Dir(ads), "..", "..", "ad-videos")),
	}
	for _, c := range candidates {
		if st, err := os.Stat(c); err == nil && st.IsDir() {
			// prefer dir that has video files; otherwise first existing
			if entries, err := os.ReadDir(c); err == nil {
				for _, e := range entries {
					if e.IsDir() { continue }
					switch strings.ToLower(filepath.Ext(e.Name())) {
					case ".mp4", ".webm", ".ogg", ".mov", ".m4v":
						return c
					}
				}
			}
		}
	}
	for _, c := range candidates {
		if st, err := os.Stat(c); err == nil && st.IsDir() { return c }
	}
	return candidates[0]
}

// GET /ad-videos/<file> sirve archivos de video locales.
func (s *Servidor) handleAdVideoFile(w http.ResponseWriter, r *http.Request) {
	name := strings.TrimPrefix(r.URL.Path, "/ad-videos/")
	name = filepath.Base(name)
	if name == "." || name == "/" || name == "" {
		http.NotFound(w, r)
		return
	}
	ext := strings.ToLower(filepath.Ext(name))
	switch ext {
	case ".mp4", ".webm", ".ogg", ".mov", ".m4v":
	default:
		http.NotFound(w, r)
		return
	}
	full := filepath.Join(s.adVideosDir(), name)
	f, err := os.Open(full)
	if err != nil {
		http.NotFound(w, r)
		return
	}
	defer f.Close()
	st, err := f.Stat()
	if err != nil || st.IsDir() {
		http.NotFound(w, r)
		return
	}
	w.Header().Set("Cache-Control", "public, max-age=3600")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	http.ServeContent(w, r, name, st.ModTime(), f)
}

// GET /api/anuncios/qr?id=<ad>&url=<optional> -> QR PNG local del enlace del anuncio.
// El click/interés se registra por frontend vía /api/analitica/evento (tipo anuncio_info).
func (s *Servidor) handleAnuncioQR(w http.ResponseWriter, r *http.Request) {
	id := strings.TrimSpace(r.URL.Query().Get("id"))
	rawURL := strings.TrimSpace(r.URL.Query().Get("url"))
	if id == "" {
		escribirError(w, http.StatusBadRequest, "falta id de anuncio")
		return
	}
	// Solo permitir URLs https/http explícitas; si no, no generar QR externo.
	target := ""
	if rawURL != "" {
		u, err := url.Parse(rawURL)
		if err == nil && (u.Scheme == "https" || u.Scheme == "http") && u.Host != "" {
			target = u.String()
		}
	}
	if target == "" {
		// Sin URL del anunciante no generamos QR ciego.
		escribirError(w, http.StatusBadRequest, "anuncio sin enlace")
		return
	}
	png, err := qrPNGDataURL(target)
	if err != nil {
		escribirError(w, http.StatusInternalServerError, "no se pudo generar qr")
		return
	}
	// qrPNGDataURL retorna data:image/png;base64,...
	parts := strings.SplitN(png, ",", 2)
	if len(parts) != 2 {
		escribirError(w, http.StatusInternalServerError, "qr invalido")
		return
	}
	b, err := base64.StdEncoding.DecodeString(parts[1])
	if err != nil {
		escribirError(w, http.StatusInternalServerError, "qr invalido")
		return
	}
	w.Header().Set("Content-Type", "image/png")
	w.Header().Set("Cache-Control", "no-store")
	_, _ = w.Write(b)
}
