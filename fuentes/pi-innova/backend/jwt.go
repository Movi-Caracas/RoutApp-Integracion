package main

import (
	"crypto/ed25519"
	"encoding/base64"
	"encoding/json"
	"errors"
	"strings"
	"time"
)

const jwtAlg = "EdDSA"

// JWTClaims claims mínimos, sin PII. Sin MFA: `mfa=false`.
type JWTClaims struct {
	Iss   string   `json:"iss"`
	Sub   string   `json:"sub"`
	Aud   string   `json:"aud"`
	Exp   int64    `json:"exp"`
	Nbf   int64    `json:"nbf"`
	Iat   int64    `json:"iat"`
	JTI   string   `json:"jti"`
	Sid   string   `json:"sid"`
	Kid   string   `json:"kid,omitempty"`
	AMR   []string `json:"amr,omitempty"`
	MFA   bool     `json:"mfa"`
	Scope string   `json:"scope,omitempty"`
}

func b64url(b []byte) string { return base64.RawURLEncoding.EncodeToString(b) }

func b64urlDecode(s string) ([]byte, error) { return base64.RawURLEncoding.DecodeString(s) }

// crearJWT firma con **Ed25519** (clave asimétrica local). Sin `alg=none`.
func crearJWT(priv ed25519.PrivateKey, kid string, claims JWTClaims) (string, error) {
	header := map[string]any{"alg": jwtAlg, "typ": "JWT", "kid": kid}
	h, _ := json.Marshal(header)
	p, _ := json.Marshal(claims)
	msg := b64url(h) + "." + b64url(p)
	sig := ed25519.Sign(priv, []byte(msg))
	return msg + "." + b64url(sig), nil
}

func verificarJWT(pub ed25519.PublicKey, token string, now time.Time) (*JWTClaims, error) {
	parts := strings.Split(token, ".")
	if len(parts) != 3 {
		return nil, errors.New("jwt formato invalido")
	}
	headerJSON, err := b64urlDecode(parts[0])
	if err != nil {
		return nil, err
	}
	var header struct {
		Alg string `json:"alg"`
		Typ string `json:"typ"`
		Kid string `json:"kid"`
	}
	if json.Unmarshal(headerJSON, &header) != nil || header.Alg != jwtAlg || (header.Typ != "" && header.Typ != "JWT") {
		return nil, errors.New("jwt alg invalido")
	}
	sig, err := b64urlDecode(parts[2])
	if err != nil {
		return nil, err
	}
	msg := parts[0] + "." + parts[1]
	if !ed25519.Verify(pub, []byte(msg), sig) {
		return nil, errors.New("jwt firma invalida")
	}
	payload, err := b64urlDecode(parts[1])
	if err != nil {
		return nil, err
	}
	var claims JWTClaims
	if json.Unmarshal(payload, &claims) != nil {
		return nil, errors.New("jwt payload invalido")
	}
	if claims.Exp != 0 && now.Unix() >= claims.Exp {
		return nil, errors.New("jwt expirado")
	}
	if claims.Nbf != 0 && now.Unix() < claims.Nbf {
		return nil, errors.New("jwt aun no valido")
	}
	if claims.Sub == "" || claims.Sid == "" || claims.JTI == "" {
		return nil, errors.New("jwt claims incompletos")
	}
	if claims.Iss != "totem" || claims.Aud != "totem" {
		return nil, errors.New("jwt iss/aud invalido")
	}
	if header.Kid == "" {
		return nil, errors.New("jwt kid ausente")
	}
	claims.Kid = header.Kid
	return &claims, nil
}

func nuevoJTI() string { return nuevoToken() }

