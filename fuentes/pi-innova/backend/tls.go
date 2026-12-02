package main

import (
	"crypto/rsa"
	"crypto/rand"
	"crypto/x509"
	"crypto/x509/pkix"
	"encoding/pem"
	"math/big"
	"net"
	"os"
	"path/filepath"
	"time"
)

// asegurarCertTLS usa TOTEM_TLS_CERT/KEY o genera un certificado local
// auto-firmado (127.0.0.1, localhost, ::1). TLS por defecto.
func asegurarCertTLS(dir, cert, key string) (string, string, error) {
	if cert != "" && key != "" {
		return cert, key, nil
	}
	base := filepath.Join(dir, "tls")
	cf := filepath.Join(base, "totem.crt")
	kf := filepath.Join(base, "totem.key")
	if cert == "" { cert = cf }
	if key == "" { key = kf }
	if _, err := os.Stat(cert); err == nil {
		if _, err := os.Stat(key); err == nil {
			return cert, key, nil
		}
	}
	if err := os.MkdirAll(base, 0o700); err != nil { return "", "", err }

	// RSA-2048 (amplia compatibilidad de navegadores); NO Ed25519 para certificado TLS.
	priv, err := rsa.GenerateKey(rand.Reader, 2048)
	if err != nil { return "", "", err }
	pub := priv.Public()
	serial, _ := rand.Int(rand.Reader, new(big.Int).Lsh(big.NewInt(1), 128))
	ips := []net.IP{net.ParseIP("127.0.0.1"), net.ParseIP("::1")}
	ifaces, _ := net.InterfaceAddrs()
	for _, a := range ifaces {
		if ipn, ok := a.(*net.IPNet); ok {
			ip := ipn.IP.To4()
			if ip != nil && !ip.IsLoopback() { ips = append(ips, ip) }
		}
	}
	tpl := &x509.Certificate{
		SerialNumber: serial,
		Subject: pkix.Name{Organization: []string{"Parada Inteligente"}, CommonName: "totem-local"},
		NotBefore: time.Now().Add(-time.Hour),
		NotAfter: time.Now().Add(365 * 24 * time.Hour),
		KeyUsage: x509.KeyUsageDigitalSignature | x509.KeyUsageKeyEncipherment,
		ExtKeyUsage: []x509.ExtKeyUsage{x509.ExtKeyUsageServerAuth},
		BasicConstraintsValid: true,
		DNSNames: []string{"localhost"},
		IPAddresses: ips,
	}
	der, err := x509.CreateCertificate(rand.Reader, tpl, tpl, pub, priv)
	if err != nil { return "", "", err }
	certOut, err := os.OpenFile(cert, os.O_WRONLY|os.O_CREATE|os.O_TRUNC, 0o600); if err != nil { return "", "", err }
	defer certOut.Close()
	_ = pem.Encode(certOut, &pem.Block{Type: "CERTIFICATE", Bytes: der})
	keyOut, err := os.OpenFile(key, os.O_WRONLY|os.O_CREATE|os.O_TRUNC, 0o600); if err != nil { return "", "", err }
	defer keyOut.Close()
	privDer, err := x509.MarshalPKCS8PrivateKey(priv); if err != nil { return "", "", err }
	_ = pem.Encode(keyOut, &pem.Block{Type: "PRIVATE KEY", Bytes: privDer})
	_ = os.Chmod(cert, 0o600); _ = os.Chmod(key, 0o600)
	return cert, key, nil
}
