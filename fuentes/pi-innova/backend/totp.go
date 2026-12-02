package main

import (
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha1"
	"crypto/sha256"
	"crypto/sha512"
	"encoding/base32"
	"encoding/binary"
	"fmt"
	"hash"
	"net/url"
	"strings"
	"time"
)

const (
	totpDigits    int = 6
	totpPeriod    int = 30
	totpWindow    int = 1 // ±1 intervalo de tolerancia
	totpSecretLen int = 20
)

var base32NoPad = base32.StdEncoding.WithPadding(base32.NoPadding)

func normalizarTOTPAlg(alg string) string {
	switch strings.ToUpper(strings.TrimSpace(alg)) {
	case "SHA256":
		return "SHA256"
	case "SHA512":
		return "SHA512"
	default:
		return "SHA1"
	}
}

func totpHash(alg string) func() hash.Hash {
	switch normalizarTOTPAlg(alg) {
	case "SHA256":
		return sha256.New
	case "SHA512":
		return sha512.New
	default:
		return sha1.New
	}
}

// generateTOTPSecret genera un secreto compartido (20 bytes) para TOTP.
func generateTOTPSecret() ([]byte, error) {
	s := make([]byte, totpSecretLen)
	if _, err := rand.Read(s); err != nil {
		return nil, err
	}
	return s, nil
}

func base32Secret(secret []byte) string {
	return base32NoPad.EncodeToString(secret)
}

// totpCode RFC 6238 (HMAC configurable, dígitos, contador).
func totpCode(secret []byte, counter uint64, digits int, alg string) string {
	var buf [8]byte
	binary.BigEndian.PutUint64(buf[:], counter)
	mac := hmac.New(totpHash(alg), secret)
	mac.Write(buf[:])
	sum := mac.Sum(nil)
	offset := sum[len(sum)-1] & 0x0f
	valor := (uint32(sum[offset])&0x7f)<<24 |
		(uint32(sum[offset+1])&0xff)<<16 |
		(uint32(sum[offset+2])&0xff)<<8 |
		(uint32(sum[offset+3]) & 0xff)
	mod := uint32(1)
	for i := 0; i < digits; i++ {
		mod *= 10
	}
	return fmt.Sprintf("%0*d", digits, valor%mod)
}

func totpAt(secret []byte, t time.Time, period, digits int, alg string) string {
	counter := uint64(t.Unix()) / uint64(period)
	return totpCode(secret, counter, digits, alg)
}

// matchTOTPStep devuelve el paso temporal aceptado. Tiempo constante.
func matchTOTPStep(secret []byte, code string, window, period, digits int, alg string) (uint64, bool) {
	code = strings.TrimSpace(strings.ReplaceAll(code, " ", ""))
	if len(code) != digits {
		return 0, false
	}
	ahora := time.Now()
	base := uint64(ahora.Unix()) / uint64(period)
	for i := -window; i <= window; i++ {
		counter := uint64(int64(base) + int64(i))
		esperado := totpCode(secret, counter, digits, alg)
		if hmac.Equal([]byte(code), []byte(esperado)) {
			return counter, true
		}
	}
	return 0, false
}

// verifyTOTP acepta ±window intervalos; normaliza espacios. Tiempo constante.
func verifyTOTP(secret []byte, code string, window, period, digits int, alg string) bool {
	_, ok := matchTOTPStep(secret, code, window, period, digits, alg)
	return ok
}

// otpauthURI para QR `otpauth://totp/<issuer>:<account>?secret=...&issuer=...&...`.
func otpauthURI(issuer, account string, secret []byte, alg string) string {
	alg = normalizarTOTPAlg(alg)
	label := url.PathEscape(issuer) + ":" + url.PathEscape(account)
	q := url.Values{}
	q.Set("secret", base32Secret(secret))
	q.Set("issuer", issuer)
	q.Set("algorithm", alg)
	q.Set("digits", fmt.Sprintf("%d", totpDigits))
	q.Set("period", fmt.Sprintf("%d", totpPeriod))
	return "otpauth://totp/" + label + "?" + q.Encode()
}
