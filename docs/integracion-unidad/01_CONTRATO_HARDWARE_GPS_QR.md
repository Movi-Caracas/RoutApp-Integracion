# Contrato Congelado — Hardware GPS BLE (`BUS_GPS`) y Lector QR Físico (`MUNC2` HID)

> **OBLIGATORIO PARA TODOS LOS AGENTES:** No cambiar nombres de endpoints, campos JSON, UUIDs BLE, prefijos QR ni firmas de hooks/componentes sin actualizar este archivo.

---

## 1. Localizador GPS Bluetooth (`BUS_GPS` — ESP32 + NEO-M8N) [P0]

### 1.1 Parámetros Web Bluetooth (ya definidos en `telemetry.js`)
- **Nombre anunciado (`namePrefix`):** `BUS_GPS`
- **Service UUID (Nordic UART Service):** `6e400001-b5a3-f393-e0a9-e50e24dcca9e`
- **TX Characteristic UUID (Notify):** `6e400003-b5a3-f393-e0a9-e50e24dcca9e`
- **Requisitos de navegador:** HTTPS obligatorio + Chrome o Edge (Android / Desktop). No soportado en Safari/iOS.

### 1.2 Estructura del Paquete Binario (15 bytes, Little-Endian)

| Offset | Tipo | Tamaño | Campo | Conversión / Regla |
|---|---|---|---|---|
| `0` | `Uint8` | 1 byte | `flag` | `0` = SIN FIX, `1` = FIX OK (`acc = 10 m`), `2` = ALTA PRECISIÓN (`acc = 3 m`) |
| `1..4` | `Int32 LE` | 4 bytes | `latI` | `lat = latI / 1e7` (grados decimales, rango `-90..90`) |
| `5..8` | `Int32 LE` | 4 bytes | `lonI` | `lon = lonI / 1e7` (grados decimales, rango `-180..180`) |
| `9..10` | `Uint16 LE` | 2 bytes | `velU` | `speedKmh = velU / 10`, `speed_ms = speedKmh / 3.6` |
| `11..12` | `Uint16 LE` | 2 bytes | `rumboU` | `heading = rumboU / 10` (grados `0..360`) |
| `13` | `Uint8` | 1 byte | `seq` | Contador secuencial `0..255` |
| `14` | `Uint8` | 1 byte | `crc` | **CRC-8 Dallas/Maxim** (polinomio reflejado `0x8C`, init `0x00`) sobre `bytes[0..13]` |

> **Regla de validación:** Si `bytes.length !== 15` o `crc8Dallas(bytes.subarray(0, 14)) !== bytes[14]`, descartar paquete. Si `flag === 0`, actualizar estado visual a `SIN FIX` pero **NO** publicar coordenadas en `gps_live_units`.

---

## 2. Contrato HTTP de Telemetría GPS (`services/gateway`) [P0]

Todas las llamadas desde el frontend son **same-origin** (`/api/...`), proxeadas en producción por `apps/routapp/server.mjs` hacia `routapp-gateway`.

### 2.1 `POST /api/gps/fix` (Envío inmediato de posición en vivo desde la unidad)

**Request JSON:**
```json
{
  "unit_id": "U-01",
  "lat": 10.4965,
  "lon": -66.8835,
  "speed_ms": 5.56,
  "speed_kmh": 20.0,
  "heading": 92.5,
  "accuracy_m": 3,
  "src": "ble_bus_gps",
  "hardware": "BUS_GPS",
  "route_name": "R1",
  "seq": 42,
  "recorded_at": "2026-12-02T12:45:00.000Z"
}
```
- Validaciones obligatorias: `unit_id` string no vacío; `lat` finito en `[-90, 90]`; `lon` finito en `[-180, 180]`.
- Acciones en backend:
  1. Actualiza caché en memoria de `liveUnits` (para respuesta instantánea y modo demo offline).
  2. Si Supabase está configurado:
     - **UPSERT** en `public.gps_live_units` (conflicto `unit_id`, header `Prefer: resolution=merge-duplicates,return=representation`) incluyendo `occupancy_aboard` y `occupancy_capacity` actuales de esa unidad si existe en `occupancyService`.
     - **INSERT** en `public.gps_telemetry_events`.
  3. Opcionalmente invoca `occupancyService.procesarTelemetria(unit_id, ...)` si la unidad está registrada (sin fallar si no existe).

**Response `200 OK`:**
```json
{
  "ok": true,
  "source": "supabase",
  "unit": {
    "unit_id": "U-01",
    "lat": 10.4965,
    "lon": -66.8835,
    "speed_ms": 5.56,
    "heading": 92.5,
    "accuracy_m": 3,
    "src": "ble_bus_gps",
    "route_name": "R1",
    "occupancy_aboard": 0,
    "occupancy_capacity": 32,
    "recorded_at": "2026-12-02T12:45:00.000Z",
    "updated_at": "2026-12-02T12:45:00.120Z"
  }
}
```

### 2.2 `GET /api/gps/live` (Consulta de unidades activas para otro usuario / mapa)

- Query opcionales:
  - `?unit_id=U-01` (filtra una unidad específica)
  - `?max_age_sec=300` (por defecto `300` s = 5 min; usar `0` para traer todas sin filtrar antigüedad)
- Lee desde `public.gps_live_units` en Supabase (con fallback a caché en memoria si Supabase no está configurado o falla).
- Incluye bandera `stale: boolean` (`true` si `Date.now() - recorded_at > 60_000 ms`).

**Response `200 OK`:**
```json
{
  "ok": true,
  "source": "supabase",
  "server_time": "2026-12-02T12:45:02.000Z",
  "units": [
    {
      "unit_id": "U-01",
      "lat": 10.4965,
      "lon": -66.8835,
      "speed_ms": 5.56,
      "speed_kmh": 20.0,
      "heading": 92.5,
      "accuracy_m": 3,
      "src": "ble_bus_gps",
      "route_name": "R1",
      "occupancy_aboard": 5,
      "occupancy_capacity": 32,
      "recorded_at": "2026-12-02T12:45:00.000Z",
      "updated_at": "2026-12-02T12:45:00.120Z",
      "age_sec": 2,
      "stale": false
    }
  ]
}
```

### 2.3 `GET /api/gps/history/:unitId?limit=50` (Verificación de traza histórica)
- Devuelve los últimos `limit` (máx. 200) eventos de `public.gps_telemetry_events` ordenados por `recorded_at DESC`.

### 2.4 `POST /api/telemetry/batch` (Corrección obligatoria de esquema)
- **Bug actual:** `telemetry.js` agrega `queuedAt` al objeto, columna que NO existe en `public.user_telemetry`.
- **Regla congelada:** El backend **SIEMPRE sanitiza** cada elemento de `records[]` antes de insertarlo en `public.user_telemetry`, conservando **únicamente** las columnas válidas:
  - `unit_id`, `event_type`, `payload`, `recorded_at` (y opcionalmente `user_id`, `route_id`).
- Además, por cada registro con `event_type === 'gps_fix'` y `payload.lat`/`payload.lon` válidos, el backend **también** actualiza `gps_live_units` (con el más reciente por `unit_id`) e inserta en `gps_telemetry_events`.

---

## 3. Lector QR Físico HID y Pases `MUNC2` (Basado en `qr-validation.js`) [P1]

### 3.1 Formato del Token QR (`MUNC2`, HMAC-SHA256)
Conservado exactamente de `apps/routapp/public/sistema/js/legacy-modules/qr-validation.js`:
- **Formato:** `MUNC2.<base64url(JSON)>.<base64url(hmacSha256(secretKey, body)[0..15])>`
- **Payload JSON:**
  ```json
  {
    "v": 2,
    "i": "UNC-<16 chars base64url>",
    "n": "Maria Gonzalez",
    "c": "20111222",
    "r": "pasajero"
  }
  ```
- **Secreto por defecto (piloto):** `MOVI-UNC-PILOTO-DEMO-2026` (configurable en `MoviQR.configure({ secretKey })`).
- **Compatibilidad retro:** `MoviQR.readToken()` sigue aceptando `MUNC1` (ventana 30 s) y `MUNC2` (credencial personal permanente firmada).
- **Anti-doble escaneo en unidad:** El validador de la unidad debe rechazar el mismo `payload.i` (o token crudo) si ya fue escaneado en la misma unidad dentro de los últimos **60 segundos** (configurable), mostrando `"PASE YA VALIDADO RECIENTEMENTE"` sin sumar doble pasajero.

### 3.2 Protocolo del Lector Físico (Modo Teclado HID)
- El lector físico USB o Bluetooth emula pulsaciones de teclado a alta velocidad y finaliza con `Enter`.
- `MoviLegacy.qr.createHidBuffer()` acumula caracteres con timeout de `1500 ms` entre teclas, exige prefijo `MUNC1.` o `MUNC2.` y emite el string completo al recibir `Enter`.
- **Resiliencia de layout de teclado (IMPORTANTE para campo):**
  - Algunos lectores HID con teclado en español cambian `.` o `-` o `_` o cambian mayúsculas si CapsLock está activo. El componente `QrHidValidator` debe incluir un **input enfocable opcional / modo escucha global** + diagnóstico visual del último string crudo recibido (enmascarado/truncado) para detectar en 2 segundos si el lector físico está mal configurado en idioma.
- **Evento DOM global emitido por `attachHidScanner`:** `window` recibe `CustomEvent('movi:qr-scanned', { detail: { raw, parsed } })`.

### 3.3 Endpoints de Aforo Transaccional (`/api/v1/*`)
- **`POST /api/v1/viajes/abordar`**
  ```json
  {
    "unidad_id": "U-01",
    "ruta_id": "R1",
    "pasajero_id": "UNC-xxxxxxxxxxxx",
    "perfil_tarifario": "GENERAL",
    "metodo_validacion": "QR_HID"
  }
  ```
  - Perfiles válidos: `GENERAL | ESTUDIANTE | ADULTO_MAYOR | DISCAPACIDAD`.
  - Si Supabase está configurado, persiste en `public.viaje_pasajero_activo` y hace UPSERT en `public.ocupacion_unidad` + actualiza `occupancy_aboard` / `occupancy_capacity` en `public.gps_live_units`.
- **`GET /api/v1/unidades/:unidadId/aforo`**
  - Devuelve el snapshot de ocupación (lee de Supabase si el proceso se reinició y la RAM está vacía, para no perder aforo ante reinicios).
- **Unidades registradas por defecto en el gateway y en `supabase/seed.sql`:**
  - `U-01` (Placa `UNC-101`, Ruta `R1`, Capacidad `32`, Prioritario `6`) — **Unidad principal de prueba en campo**.
  - `R1-07` (alias / unidad demo de `SistemaApp.jsx`, Capacidad `42`, Prioritario `4`).

---

## 4. Contrato de Interfaz entre Agente 2 y Agente 3 (React)

Para que **Agente 2** y **Agente 3** trabajen sin conflictos de archivos:

### 4.1 `apps/routapp/src/modules/sistema/hooks/useLiveGps.js` (Propiedad de Agente 2)
```js
/**
 * Hook de lectura de unidades GPS reales desde GET /api/gps/live.
 * @param {object} opts { enabled?: boolean, intervalMs?: number, unitId?: string }
 * @returns {{
 *   liveUnits: Array<{
 *     unit_id: string, lat: number, lon: number, speed_kmh: number,
 *     heading: number, accuracy_m: number|null, src: string, route_name: string|null,
 *     occupancy_aboard: number|null, occupancy_capacity: number|null,
 *     recorded_at: string, age_sec: number, stale: boolean
 *   }>,
 *   loading: boolean,
 *   error: string|null,
 *   lastSyncAt: number|null,
 *   refresh: () => Promise<void>
 * }}
 */
export function useLiveGps(opts = {}) { ... }
```

### 4.2 `apps/routapp/src/modules/sistema/components/GpsBlePanel.jsx` (Propiedad de Agente 2)
```jsx
/**
 * Panel completo de conexión al hardware localizador BLE BUS_GPS + simulador BLE 15 bytes.
 * Props:
 * - unitId: string (default 'U-01')
 * - routeName: string (default 'R1')
 * - onLiveFix?: (record) => void
 */
export default function GpsBlePanel({ unitId = 'U-01', routeName = 'R1', onLiveFix }) { ... }
```

### 4.3 `apps/routapp/src/modules/sistema/components/QrHidValidator.jsx` (Propiedad de Agente 3)
```jsx
/**
 * Panel validador de lector físico QR HID (MUNC2 HMAC-SHA256) + simulador HID.
 * Props:
 * - unitId: string (default 'U-01')
 * - routeId: string (default 'R1')
 * - onValidated?: (result) => void
 */
export default function QrHidValidator({ unitId = 'U-01', routeId = 'R1', onValidated }) { ... }
```

---

## 5. Cuentas de Prueba (ya existentes en Supabase `public.movi_users`)

| Rol de prueba | Correo | Contraseña | `es_parada` | Uso en la prueba |
|---|---|---|---|---|
| **Dispositivo en la unidad (Conductor)** | `conductor@routapp.ve` | `RoutApp2026!` | `false` | Conecta el BLE `BUS_GPS` + recibe lecturas del lector físico QR HID |
| **Otro usuario (Pasajero)** | `pasajero@routapp.ve` | `RoutApp2026!` | `false` | Muestra su QR `MUNC2` + verifica en el mapa que aparece la ubicación real de `U-01` |
| **Supervisor / Admin** | `admin@routapp.ve` | `Admin2026!` | `false` | Panel web para monitorear la unidad real |
