package main

import (
	"crypto/aes"
	"crypto/cipher"
	"crypto/rand"
	"crypto/subtle"
	"encoding/base64"
	"fmt"
	"os"
	"path/filepath"
	"strings"

	"golang.org/x/crypto/argon2"
)

// ===================== Argon2id =====================
// Argon2id para proteger secretos/datos sensibles y derivar claves.
// Parametros conservadores para un kiosko local. NO usar SHA crudo para passwords.
const (
	argonTime    uint32 = 1
	argonMemory  uint32 = 64 * 1024 // KiB
	argonThreads uint8  = 4
	argonKeyLen  uint32 = 32
	argonSaltLen int    = 16
)

// argon2Hash genera "saltB64$keyB64" con salt aleatorio.
func argon2Hash(secret string) (string, error) {
	salt := make([]byte, argonSaltLen)
	if _, err := rand.Read(salt); err != nil {
		return "", err
	}
	key := argon2.IDKey([]byte(secret), salt, argonTime, argonMemory, argonThreads, argonKeyLen)
	return base64.RawStdEncoding.EncodeToString(salt) + "$" + base64.RawStdEncoding.EncodeToString(key), nil
}

// argon2Verify compara en tiempo constante.
func argon2Verify(secret, encoded string) bool {
	partes := strings.SplitN(encoded, "$", 2)
	if len(partes) != 2 {
		return false
	}
	salt, err1 := base64.RawStdEncoding.DecodeString(partes[0])
	key, err2 := base64.RawStdEncoding.DecodeString(partes[1])
	if err1 != nil || err2 != nil {
		return false
	}
	calculada := argon2.IDKey([]byte(secret), salt, argonTime, argonMemory, argonThreads, uint32(len(key)))
	return subtle.ConstantTimeCompare(calculada, key) == 1
}

// argon2DeriveKey deriva una clave de longitud `length` (key derivation).
func argon2DeriveKey(secret string, salt []byte, length uint32) []byte {
	return argon2.IDKey([]byte(secret), salt, argonTime, argonMemory, argonThreads, length)
}

// ===================== AES-256-GCM =====================
// Cifrado autenticado de datos sensibles en reposo. Clave derivada con Argon2id.

func encryptGCM(clave []byte, texto string) (string, error) {
	bloque, err := aes.NewCipher(clave)
	if err != nil {
		return "", err
	}
	gcm, err := cipher.NewGCM(bloque)
	if err != nil {
		return "", err
	}
	nonce := make([]byte, gcm.NonceSize())
	if _, err := rand.Read(nonce); err != nil {
		return "", err
	}
	cifrado := gcm.Seal(nonce, nonce, []byte(texto), nil)
	return base64.StdEncoding.EncodeToString(cifrado), nil
}

func decryptGCM(clave []byte, cifradoB64 string) (string, error) {
	datos, err := base64.StdEncoding.DecodeString(cifradoB64)
	if err != nil {
		return "", err
	}
	bloque, err := aes.NewCipher(clave)
	if err != nil {
		return "", err
	}
	gcm, err := cipher.NewGCM(bloque)
	if err != nil {
		return "", err
	}
	if len(datos) < gcm.NonceSize() {
		return "", fmt.Errorf("cifrado invalido")
	}
	nonce, cuerpo := datos[:gcm.NonceSize()], datos[gcm.NonceSize():]
	texto, err := gcm.Open(nil, nonce, cuerpo, nil)
	if err != nil {
		return "", err
	}
	return string(texto), nil
}

// ===================== Clave maestra =====================
// `TOTEM_MASTER_KEY` (>=16 chars) o `TOTEM_KEY_FILE`. Si no existe, se genera
// `data/.totem.key` 0600. La clave de cifrado se deriva con Argon2id + salt.
func claveMaestra(directorioDatos string) ([]byte, error) {
	if env := os.Getenv("TOTEM_MASTER_KEY"); strings.TrimSpace(env) != "" {
		if len(env) < 16 {
			return nil, fmt.Errorf("TOTEM_MASTER_KEY demasiado corta (min 16)")
		}
		return argon2DeriveKey(env, []byte("totem-master-salt-v1"), 32), nil
	}
	rutaClave := os.Getenv("TOTEM_KEY_FILE")
	if rutaClave == "" {
		rutaClave = filepath.Join(directorioDatos, ".totem.key")
	}
	if datos, err := os.ReadFile(rutaClave); err == nil {
		limpio := strings.TrimSpace(string(datos))
		if limpio != "" {
			seed, err := base64.RawStdEncoding.DecodeString(limpio)
			if err == nil && len(seed) >= 16 {
				return argon2DeriveKey(string(seed), []byte("totem-key-file-v1"), 32), nil
			}
		}
	}
	seed := make([]byte, 32)
	if _, err := rand.Read(seed); err != nil {
		return nil, err
	}
	if err := os.MkdirAll(directorioDatos, 0o700); err != nil {
		return nil, err
	}
	_ = os.WriteFile(rutaClave, []byte(base64.RawStdEncoding.EncodeToString(seed)), 0o600)
	return argon2DeriveKey(string(seed), []byte("totem-key-file-v1"), 32), nil
}
