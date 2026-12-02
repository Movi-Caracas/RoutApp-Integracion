# PC 1 — Agente A3: API de Parada Inteligente (PI-INNOVA en Node)

> **Rama:** `feat/pc1-gateway-parada` (desde `main`)
> **Lee SOLO:** `docs/integracion/01_CONTRATO_CONGELADO.md`, este archivo y los `.go` necesarios en `fuentes/pi-innova/backend/` (`api.go`, `mapdata.go`, `agente.go`, `dolar.go`, `ads.go`, `places.go`).
> **Regla de tokens:** NO leas archivos JSON completos de `fuentes/pi-innova/data/maps/*`; inspecciona solo las primeras 15-20 líneas si necesitas ver claves.

## Propiedad Exclusiva (SOLO edita estas rutas)
- `services/gateway/src/parada/*`

## Prohibido tocar
`services/gateway/src/server.js`, `services/gateway/src/routes/*`, `apps/*`, `supabase/*`, `fuentes/*` (solo lectura).

## Contrato de Exportación (OBLIGATORIO)
`services/gateway/src/parada/index.js` exporta:
```js
export function createParadaRouter({ dataDir, adVideosDir } = {})
```
- `dataDir` por defecto: `services/gateway/data` con fallback automático a `fuentes/pi-innova/data`.
- `adVideosDir` por defecto: `apps/routapp/public/parada/ad-videos` con fallback automático a `fuentes/pi-innova/frontend/public/ad-videos`.

## Tareas (dentro de `services/gateway/src/parada/`)
1. **Router principal (`index.js`):**
   - `GET /salud` → `{ estado: "ok", version: "1.0.0", mapa: "osm-local" }`
   - `GET /configuracion` → `{ version, modelo_ia, ollama, mapa, dolar, fuente_ruta: "osm-local" }`
   - `GET /sensores/ultrasonico` → `{ habilitado: false, distancia_cm: null, presencia: false }`
   - `GET /mapa`, `GET /metro`, `GET /metrobus`, `GET /bus`, `GET /pois` (caché en memoria de los JSON locales).
   - `GET /dolar` y `GET /dolar/oficial` (desde `data/dolar/dolares.json`).
   - `GET /anuncios`, `GET /ad-videos` (lista `.mp4`) y `GET /ad-videos/:file` (streaming seguro sin path traversal).
2. **Motor de Rutas A\* (`routing.js`):**
   - Porta `mapdata.go` sobre `caracas.json` para `GET /rutas?destino=<id>&modo=bus|walk|drive&desde=<id?>` (los 9 destinos de Caracas: `chacao`, `plaza_venezuela`, `la_hoyada`, `sabana_grande`, `las_mercedes`, `coche`, `los_simbolos`, `el_valle`, `ucv`).
3. **Lugares cercanos (`places.js`):**
   - `GET /places` filtrando `lugares_directorio.json` por cercanía/destino/categoría.
4. **Chat Laura en backend (`chat.js`):**
   - `POST /chat` y `GET /chat/salud`.
   - Intención local primero (saludo, ruta real a destino, precio dólar oficial).
   - Fallback a Ollama desde backend (`OLLAMA_CLOUD_URL` + `OLLAMA_API_KEY` si existen en `process.env`, si no `OLLAMA_BASE_URL` local) y respuesta acotada si Ollama está apagado. **Cero llaves expuestas al cliente.**
5. **Analítica básica (`analytics.js`):**
   - `POST /analitica/evento` y `GET /analitica/resumen`.

## Verificación antes de commit
- `node --check services/gateway/src/parada/*.js`
- Corre una prueba rápida en Node importando `createParadaRouter()` y verificando `GET /salud`, `GET /rutas?destino=la_hoyada&modo=bus`, `GET /dolar/oficial` y `POST /chat` (`"¿cuál es el dólar hoy?"`).
- Haz commit en `feat/pc1-gateway-parada`, haz `git push -u origin feat/pc1-gateway-parada` y reporta en ≤8 líneas.
