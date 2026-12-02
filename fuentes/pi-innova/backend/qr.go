package main

import (
	"encoding/base64"

	qrcode "github.com/skip2/go-qrcode"
)

// qrPNGDataURL genera QR PNG local como data URL (`data:image/png;base64,...`).
// Sin CDN. CSP `img-src 'self' data:`.
func qrPNGDataURL(contenido string) (string, error) {
	png, err := qrcode.Encode(contenido, qrcode.Medium, 256)
	if err != nil {
		return "", err
	}
	return "data:image/png;base64," + base64.StdEncoding.EncodeToString(png), nil
}
