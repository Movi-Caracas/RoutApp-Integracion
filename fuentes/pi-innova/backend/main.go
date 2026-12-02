package main

import (
	"context"
	"crypto/tls"
	"fmt"
	"log"
	"net/http"
	"os"
	"os/signal"
	"path/filepath"
	"syscall"
	"time"
)

func resolverRuta(ruta string) string {
	if filepath.IsAbs(ruta) {
		return ruta
	}
	if _, err := os.Stat(ruta); err == nil {
		return ruta
	}
	alterna := filepath.Join("..", ruta)
	if _, err := os.Stat(alterna); err == nil {
		return alterna
	}
	return ruta
}

func main() {
	puerto := variable("TOTEM_PORT", "8080")
	host := variable("TOTEM_HOST", "127.0.0.1")
	dirEstatico := resolverRuta(variable("TOTEM_STATIC_DIR", "frontend/dist"))
	dirDatos := resolverRuta(variable("TOTEM_DATA_DIR", "data"))
	puertoGlobal = puerto
	rutaMapa := resolverRuta(variable("TOTEM_MAP_FILE", "data/maps/caracas.json"))
	rutaDolar := resolverRuta(variable("TOTEM_DOLAR_FILE", "data/dolar/dolares.json"))
	rutaAds := resolverRuta(variable("TOTEM_ADS_FILE", "data/ads/anuncios.json"))
	rutaMetro := resolverRuta(variable("TOTEM_METRO_FILE", "data/maps/metro_wiki.json"))
	rutaMetrobus := resolverRuta(variable("TOTEM_METROBUS_FILE", "data/maps/metrobus_rutas.json"))
	rutaBus := resolverRuta(variable("TOTEM_BUS_FILE", "data/maps/bus_rutas.json"))
	rutaPoi := resolverRuta(variable("TOTEM_POI_FILE", "data/maps/pois_caracas.json"))
	rutaLugares := resolverRuta(variable("TOTEM_PLACES_FILE", "data/maps/lugares_directorio.json"))
	ollamaURL := variable("TOTEM_OLLAMA_URL", "http://127.0.0.1:11434")
	modelo := variable("TOTEM_OLLAMA_MODEL", "qwen2.5:0.5b")
	version := variable("TOTEM_VERSION", "0.6.0")

	log.Printf("cargando red vial local desde %s", rutaMapa)
	grafo, err := cargarGrafo(rutaMapa)
	if err != nil {
		log.Fatalf("no se pudo cargar el mapa local: %v", err)
	}
	log.Printf("red vial cargada: %d nodos", len(grafo.nodos))

	directorio, err := cargarDirectorioLugares(rutaLugares)
	if err != nil {
		log.Printf("directorio de lugares no disponible (%s): %v", rutaLugares, err)
	} else {
		log.Printf("directorio de lugares cargado: %d referencias desde PBF", len(directorio))
	}

	claveEnc, err := claveMaestra(dirDatos)
	if err != nil {
		log.Fatalf("no se pudo obtener clave maestra: %v", err)
	}
	auth := NuevoAuth(dirDatos, claveEnc)

	adminUser := variable("TOTEM_ADMIN_USER", "analista")
	adminPass := variable("TOTEM_ADMIN_PASSWORD", "analista1")
	analitica, err := NuevaAnalitica(filepath.Join(dirDatos, "analytics"), claveEnc, adminUser, adminPass)
	if err != nil {
		log.Fatalf("no se pudo iniciar analitica: %v", err)
	}
	log.Printf("panel de analitica (oculto) en https://127.0.0.1:%s/admin/ usuario temporal %s", puerto, adminUser)

	var faceID ProveedorFaceID = FaceIDLocal{}
	if variable("TOTEM_FACEID_MOCK", "") != "" {
		faceID = FaceIDMock{}
		log.Printf("ADVERTENCIA: Face ID mock activo (solo pruebas, NO produccion)")
	}

	sensorUS := NuevoSensorUltrasonico()
	defer sensorUS.Cerrar()
	if st := sensorUS.Estado(); st.Habilitado {
		log.Printf("sensor ultrasónico: habilitado=%v puerto=%s dispositivo=%s umbral=%.0fcm", st.Habilitado, st.Puerto, st.Dispositivo, st.UmbralCM)
	} else {
		log.Printf("sensor ultrasónico: deshabilitado por TOTEM_SENSOR_ULTRASONICO")
	}

	servidor := &Servidor{
		Grafo:      grafo,
		Auth:       auth,
		FaceID:     faceID,
		Analitica:  analitica,
		Places:     newPlacesCache(filepath.Join(dirDatos, "places_cache.json"), 15*time.Minute),
		limit:      nuevoLimitador(),
		Ollama:     NuevoOllama(ollamaURL, modelo),
		StaticDir:  dirEstatico,
		MapaRuta:   rutaMapa,
		DolarFile:  rutaDolar,
		AdsFile:    rutaAds,
		MetroFile:    rutaMetro,
		MetrobusFile: rutaMetrobus,
		BusFile:      rutaBus,
		PoiFile:      rutaPoi,
		Directorio: directorio,
		Version:    version,
		ModeloIA:   modelo,
		OllamaBase: ollamaURL,
		SensorUS:   sensorUS,
		ChatLog:    NuevoChatLog(filepath.Join(dirDatos, "logs", "laura_chat.json"), 20),
	}

	mux := http.NewServeMux()
	servidor.rutas(mux)

	httpServer := &http.Server{
		Addr:              host + ":" + puerto,
		Handler:           servidor.seguridad(mux),
		ReadHeaderTimeout: 5 * time.Second,
		ReadTimeout:       30 * time.Second,
		WriteTimeout:      150 * time.Second,
		IdleTimeout:       60 * time.Second,
		MaxHeaderBytes:    1 << 14,
		TLSConfig:         &tls.Config{MinVersion: tls.VersionTLS12},
	}

	errores := make(chan error, 1)
	tlsCert := variable("TOTEM_TLS_CERT", "")
	tlsKey := variable("TOTEM_TLS_KEY", "")
	tlsActivo := variable("TOTEM_TLS", "1") != "0" // **TLS por defecto**
	scheme := "https"
	go func() {
		if !tlsActivo {
			scheme = "http"
			log.Printf("ADVERTENCIA: TLS desactivado (TOTEM_TLS=0); escuchando http://127.0.0.1:%s/ui/", puerto)
			errores <- httpServer.ListenAndServe()
			return
		}
		cert, key, err := asegurarCertTLS(dirDatos, tlsCert, tlsKey)
		if err != nil {
			errores <- fmt.Errorf("no se pudo preparar TLS local: %w", err)
			return
		}
		log.Printf("totem go escuchando en https://%s:%s/ui/ (TLS por defecto; cert %s)", host, puerto, cert)
		errores <- httpServer.ListenAndServeTLS(cert, key)
	}()
	_ = scheme

	salida := make(chan os.Signal, 1)
	signal.Notify(salida, syscall.SIGINT, syscall.SIGTERM)

	select {
	case err := <-errores:
		if err != nil && err != http.ErrServerClosed {
			log.Fatalf("servidor detenido: %v", err)
		}
	case <-salida:
		log.Printf("deteniendo servidor")
		ctx, cancelar := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancelar()
		if err := httpServer.Shutdown(ctx); err != nil {
			log.Printf("error al detener: %v", err)
		}
	}
}
