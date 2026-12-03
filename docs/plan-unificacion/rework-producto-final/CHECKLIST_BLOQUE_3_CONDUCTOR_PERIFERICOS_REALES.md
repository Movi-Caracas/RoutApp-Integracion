# Checklist Bloque 3 — Conductor en Una Sola Pestaña + Periféricos Reales + Cero Cámara 3D

> **Objetivo:** Reemplazar toda la vista múltiple y simulada del conductor por **una única pestaña operativa de producto final** con todos los periféricos reales funcionando y **eliminando por completo la visión/conteo por cámara 3D**.

## Tareas Técnicas

- [x] **3.1 Erradicar la visión por cámara 3D (frontend y referencias):**
  - [x] Eliminar de `SistemaApp.jsx` los componentes y funciones de cámara 3D: `DepthView`, `BusTopView`, `CapacityMatrix`, `camReading`, `CAMQ`, `simulateObject`, `simulateGroup`, `TURBO` y `drv_wim` ("cámara 3D"), así como `CamPanel`, `stepBuses`, `randomIncident` y `simulateMetroInc`.
  - [x] Eliminar textos y contadores que mencionen "cámara 3D", "puerta delantera/trasera cámara", "niño/maleta/mascota filtrado" o "vista cenital de cámara".
- [x] **3.2 Consolidar al Conductor en una sola pestaña unificada (`DriverSingleTabView`):**
  - [x] Mostrar una **sola vista/pestaña principal** (`DriverSingleTabView.jsx`) en `BusKit()` y `MobileKit()` con estética de Parada (sin sub-tabs dispersos de prueba ni navegación redundante), integrando en tarjetas ordenadas:
    1. **Estado de Unidad y Aforo Real:** selector de unidad y ruta reales, ocupación en vivo consultada y actualizada contra `GET /api/v1/unidades/:id/aforo`, `POST /api/v1/unidades/:id/confirmar-descenso` y `POST /api/v1/unidades/:id/finalizar-ciclo`.
    2. **Periférico GPS Bluetooth (`GpsBlePanel`):** conexión real Web Bluetooth (`BUS_GPS` ESP32 + NEO-M8N) y envío real a `/api/gps/live` + `/api/telemetry`.
    3. **Periférico Validador QR HID (`QrHidValidator`):** lectura por escáner HID / credencial HMAC-SHA256 y validación real contra `POST /api/v1/viajes/abordar`, refresco de aforo/GPS y feedback sonoro/visual inmediato.
    4. **Mapa y Ruta Activa:** mapa en vivo de la unidad conectada (`/api/gps/live`) dentro de la misma pestaña, sin incidentes ni buses simulados.
- [x] **3.3 Verificar endpoints reales de periféricos en `services/gateway`:**
  - [x] Confirmado en `services/gateway/src/routes/gps.js`, `occupancy.js` y en vivo contra `http://127.0.0.1:8000` (`GET /api/gps/live`, `GET /api/v1/unidades/U-01/aforo`, `POST /api/v1/unidades/U-01/finalizar-ciclo`) con respuesta `200 OK`.

## Verificación del Bloque 3
- [x] Cero ocurrencias de `DepthView`, `BusTopView`, `CapacityMatrix`, `CAMQ`, `cámara 3D` o `drv_wim` en `apps/routapp/src/` (`GREP_3D_COUNT=0`).
- [x] Vista del conductor consolidada en 1 sola pestaña limpia con `GpsBlePanel`, `QrHidValidator`, aforo real y GPS en vivo operando contra el gateway.
- [x] `npm run build:app` (`exit code 0`, `2819 modules`, `13.69s`) y `npm run verify` (`25/25 pruebas aprobadas`) en verde.
- [x] `sonar analyze` sin secretos en los archivos del bloque (`0` secretos; análisis local Vortex omitido por conexión).
