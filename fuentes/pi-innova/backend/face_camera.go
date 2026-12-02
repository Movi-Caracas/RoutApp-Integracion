package main

import (
	"runtime"
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"sync"
	"time"
)

// Resolución cacheada del intérprete con cv2 (se resuelve una sola vez).
var (
	facePythonOnce     sync.Once
	facePythonResolved string
)

type faceCamResult struct {
	OK           bool     `json:"ok"`
	Error        string   `json:"error,omitempty"`
	FaceImage    string   `json:"face_image,omitempty"`
	PreviewImage string   `json:"preview_image,omitempty"`
	Hash         string   `json:"hash,omitempty"`
	FrameImage   string   `json:"frame_image,omitempty"`
	Match        bool     `json:"match,omitempty"`
	Distance     int      `json:"distance,omitempty"`
	Threshold    int      `json:"threshold,omitempty"`
	Device       string   `json:"device,omitempty"`
	Box          any      `json:"box,omitempty"`
	Quality      float64  `json:"quality,omitempty"`
	Issues       []string `json:"issues,omitempty"`
	Embedding    string   `json:"embedding,omitempty"`
	HasEmbedding bool     `json:"has_embedding,omitempty"`
	Score        float64  `json:"score,omitempty"`
}

func (s *Servidor) facePython() string {
	if v := strings.TrimSpace(os.Getenv("TOTEM_FACE_PYTHON")); v != "" { return v }
	if runtime.GOOS == "windows" {
		for _, c := range []string{`runtime\python\python.exe`, "python.exe", "python"} {
			if _, err := exec.LookPath(c); err == nil { return c }
		}
		return "python"
	}
	// Candidatos: venv del proyecto, venv viejo en /tmp y el python del sistema.
	// Se elige el primero que tenga cv2 instalado (si no, la captura traza en
	// `import cv2` y el registro de la cámara falla).
	raiz, _ := filepath.Abs(".")
	cands := []string{
		filepath.Join(raiz, ".venv", "bin", "python"),
		filepath.Join(filepath.Dir(raiz), ".venv", "bin", "python"),
		"/tmp/tvenv/bin/python",
		"python3",
		"python",
	}
	facePythonOnce.Do(func() {
		for _, c := range cands {
			p := c
			if !strings.Contains(p, string(filepath.Separator)) {
				if e, err := exec.LookPath(p); err != nil { continue } else { p = e }
			} else if _, err := os.Stat(p); err != nil {
				continue
			}
			ctx, cancel := context.WithTimeout(context.Background(), 6*time.Second)
			if err := exec.CommandContext(ctx, p, "-c", "import cv2").Run(); err == nil {
				facePythonResolved = p
				cancel()
				return
			}
			cancel()
		}
		facePythonResolved = "python3"
	})
	return facePythonResolved
}

func (s *Servidor) faceScript() string {
	if v := strings.TrimSpace(os.Getenv("TOTEM_FACE_SCRIPT")); v != "" { return v }
	cands := []string{
		filepath.Join("scripts", "face_camera.py"),
		filepath.Join(filepath.Dir(s.AdsFile), "..", "..", "scripts", "face_camera.py"),
	}
	for _, c := range cands {
		if _, err := os.Stat(c); err == nil { return c }
	}
	return filepath.Join("scripts", "face_camera.py")
}

func (s *Servidor) faceDevice() string {
	if v := strings.TrimSpace(os.Getenv("TOTEM_FACE_DEVICE")); v != "" { return v }
	if runtime.GOOS == "windows" {
		return "0"
	}
	if _, err := os.Stat("/dev/v4l/by-id/usb-WebCamera_WebCamera_2502131600-video-index0"); err == nil {
		return "/dev/v4l/by-id/usb-WebCamera_WebCamera_2502131600-video-index0"
	}
	if _, err := os.Stat("/dev/video2"); err == nil { return "/dev/video2" }
	return "/dev/video0"
}

func (s *Servidor) runFaceCamera(ctx context.Context, mode, against string, extra ...string) (faceCamResult, error) {
	return s.runFaceCameraWithInput(ctx, mode, against, "", extra...)
}

func (s *Servidor) runFaceCameraWithInput(ctx context.Context, mode, against, stdinData string, extra ...string) (faceCamResult, error) {
	py := s.facePython()
	script := s.faceScript()
	device := s.faceDevice()
	args := []string{script, "--device", device, "--mode", mode}
	if mode == "verify" && strings.TrimSpace(against) != "" {
		args = append(args, "--against", against)
	}
	args = append(args, extra...)
	cmd := exec.CommandContext(ctx, py, args...)
	var out, errb bytes.Buffer
	cmd.Stdout = &out
	cmd.Stderr = &errb
	if stdinData != "" { cmd.Stdin = strings.NewReader(stdinData) }
	if err := cmd.Run(); err != nil {
		// script may print JSON on error
		var r faceCamResult
		if jerr := json.Unmarshal(bytes.TrimSpace(out.Bytes()), &r); jerr == nil && r.Error != "" {
			return r, fmt.Errorf("%s", r.Error)
		}
		msg := strings.TrimSpace(errb.String())
		if msg == "" { msg = err.Error() }
		return faceCamResult{OK: false, Error: msg}, fmt.Errorf("%s", msg)
	}
	var r faceCamResult
	if err := json.Unmarshal(bytes.TrimSpace(out.Bytes()), &r); err != nil {
		return faceCamResult{OK: false, Error: "respuesta facial invalida"}, err
	}
	return r, nil
}

func (s *Servidor) handleFaceCapture(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	ctx, cancel := context.WithTimeout(r.Context(), 12*time.Second)
	defer cancel()
	res, err := s.runFaceCamera(ctx, "capture", "", "--timeout", "2.2", "--stable", "2")
	if err != nil || !res.OK {
		msg := res.Error
		if msg == "" && err != nil { msg = err.Error() }
		if msg == "" { msg = "no se pudo capturar rostro" }
		resp := map[string]any{"ok": false, "error": msg, "device": s.faceDevice()}
		if res.FrameImage != "" { resp["frame_image"] = res.FrameImage }
		escribirJSON(w, http.StatusOK, resp)
		return
	}
	preview := res.PreviewImage
	if preview == "" { preview = res.FaceImage }
	escribirJSON(w, http.StatusOK, map[string]any{"ok": true, "face_image": res.FaceImage, "preview_image": preview, "hash": res.Hash, "box": res.Box, "device": res.Device, "quality": res.Quality, "issues": res.Issues, "embedding": res.Embedding, "has_embedding": res.HasEmbedding})
}

func (s *Servidor) handleFaceAnalyze(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	r.Body = http.MaxBytesReader(w, r.Body, 2<<20)
	var req struct { Image string `json:"image"` }
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil || strings.TrimSpace(req.Image) == "" {
		escribirError(w, http.StatusBadRequest, "imagen requerida")
		return
	}
	if !strings.HasPrefix(req.Image, "data:image/") {
		escribirError(w, http.StatusBadRequest, "imagen invalida")
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 8*time.Second)
	defer cancel()
	res, err := s.runFaceCameraWithInput(ctx, "analyze", "", req.Image)
	if err != nil || !res.OK {
		msg := res.Error
		if msg == "" && err != nil { msg = err.Error() }
		if msg == "" { msg = "no se detectó rostro" }
		resp := map[string]any{"ok": false, "error": msg}
		if res.FrameImage != "" { resp["frame_image"] = res.FrameImage }
		escribirJSON(w, http.StatusOK, resp)
		return
	}
	preview := res.PreviewImage
	if preview == "" { preview = res.FaceImage }
	escribirJSON(w, http.StatusOK, map[string]any{"ok": true, "face_image": res.FaceImage, "preview_image": preview, "hash": res.Hash, "box": res.Box, "quality": res.Quality, "issues": res.Issues, "embedding": res.Embedding, "has_embedding": res.HasEmbedding})
}

func (s *Servidor) handleFaceLoginCamera(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	// La cámara USB es hardware físico del tótem: no exponerla a clientes remotos.
	host := r.RemoteAddr
	if i := strings.LastIndex(host, ":"); i >= 0 {
		host = host[:i]
	}
	host = strings.Trim(host, "[]")
	if host != "127.0.0.1" && host != "::1" && host != "localhost" {
		escribirJSON(w, http.StatusForbidden, map[string]any{"success": false, "fallback": "totp", "reason": "cámara del servidor solo disponible en el tótem local"})
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 12*time.Second)
	defer cancel()
	cap, err := s.runFaceCamera(ctx, "capture", "", "--timeout", "2.2", "--stable", "2")
	if err != nil || !cap.OK || cap.FaceImage == "" {
		msg := cap.Error
		if msg == "" && err != nil { msg = err.Error() }
		if msg == "" { msg = "no se pudo capturar rostro" }
		resp := map[string]any{"success": false, "fallback": "totp", "reason": msg, "device": s.faceDevice()}
		if cap.FrameImage != "" { resp["frame_image"] = cap.FrameImage }
		if cap.PreviewImage != "" { resp["preview_image"] = cap.PreviewImage }
		escribirJSON(w, http.StatusUnauthorized, resp)
		return
	}
	probe := cap.Embedding
	if probe == "" { probe = cap.FaceImage }
	u, score := s.Auth.buscarPorFaceImageScore(probe)
	if u == nil {
		resp := map[string]any{"success": false, "fallback": "totp", "reason": "rostro no reconocido", "device": cap.Device, "score": score}
		preview := cap.PreviewImage
		if preview == "" { preview = cap.FaceImage }
		if preview != "" { resp["preview_image"] = preview }
		if cap.FrameImage != "" { resp["frame_image"] = cap.FrameImage }
		escribirJSON(w, http.StatusUnauthorized, resp)
		return
	}
	token := s.Auth.CrearSesion(u.ID, "face_id")
	preview := cap.PreviewImage
	if preview == "" { preview = cap.FaceImage }
	escribirJSON(w, http.StatusOK, map[string]any{"success": true, "token": token, "user": publico(u), "via": "face_camera_opencv", "device": cap.Device, "preview_image": preview, "score": score})
}

func (s *Servidor) handleFaceDevice(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	device := s.faceDevice()
	_, err := os.Stat(device)
	escribirJSON(w, http.StatusOK, map[string]any{
		"ok": err == nil,
		"device": device,
		"preferred_label_hints": []string{"WebCamera", "USB2.0 HD UVC", "USB Camera"},
		"avoid_label_hints": []string{"Sonix", "Integrated", "Built-in", "Laptop"},
	})
}
