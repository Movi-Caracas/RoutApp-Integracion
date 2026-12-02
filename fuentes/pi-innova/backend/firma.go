package main

import (
	"crypto/ed25519"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"os"
	"path/filepath"
	"strings"
)

// claveFirma carga/genera clave **Ed25519 local**. `data/.totem-signing.key` 0600; `.pub`; `.kid`.
func claveFirma(dir string, nombre string) (ed25519.PrivateKey, ed25519.PublicKey, string, error) {
	base := nombre
	if base == "" {
		base = ".totem-signing"
	}
	kf := filepath.Join(dir, base+".key")
	pf := filepath.Join(dir, base+".pub")
	idf := filepath.Join(dir, base+".kid")

	if datos, err := os.ReadFile(kf); err == nil {
		priv, _ := base64.StdEncoding.DecodeString(strings.TrimSpace(string(datos)))
		if len(priv) == ed25519.PrivateKeySize {
			pub, _ := base64.StdEncoding.DecodeString(strings.TrimSpace(string(readOrEmpty(pf))))
			if len(pub) == ed25519.PublicKeySize {
				kid := strings.TrimSpace(string(readOrEmpty(idf)))
				if kid == "" {
					kid = kidDePub(pub)
				}
				return ed25519.PrivateKey(priv), ed25519.PublicKey(pub), kid, nil
			}
		}
	}
	pub, priv, err := ed25519.GenerateKey(rand.Reader)
	if err != nil {
		return nil, nil, "", err
	}
	kid := kidDePub(pub)
	_ = os.MkdirAll(dir, 0o700)
	_ = os.WriteFile(kf, []byte(base64.StdEncoding.EncodeToString(priv)), 0o600)
	_ = os.WriteFile(pf, []byte(base64.StdEncoding.EncodeToString(pub)), 0o600)
	_ = os.WriteFile(idf, []byte(kid), 0o600)
	_ = os.Chmod(kf, 0o600)
	return priv, pub, kid, nil
}

func kidDePub(pub []byte) string {
	sum := sha256.Sum256(pub)
	return base64.RawURLEncoding.EncodeToString(sum[:8])
}

func readOrEmpty(p string) []byte { b, _ := os.ReadFile(p); return b }

// rotarFirma genera clave nueva; la vieja queda como `*.old`. Devuelve kid nuevo.
func rotarFirma(dir, nombre string) (string, error) {
	base := nombre
	if base == "" {
		base = ".totem-signing"
	}
	kf := filepath.Join(dir, base+".key")
	pf := filepath.Join(dir, base+".pub")
	idf := filepath.Join(dir, base+".kid")
	_ = os.Rename(kf, kf+".old")
	_ = os.Rename(pf, pf+".old")
	_ = os.Rename(idf, idf+".old")
	pub, priv, err := ed25519.GenerateKey(rand.Reader)
	if err != nil {
		return "", err
	}
	kid := kidDePub(pub)
	_ = os.WriteFile(kf, []byte(base64.StdEncoding.EncodeToString(priv)), 0o600)
	_ = os.WriteFile(pf, []byte(base64.StdEncoding.EncodeToString(pub)), 0o600)
	_ = os.WriteFile(idf, []byte(kid), 0o600)
	return kid, nil
}
