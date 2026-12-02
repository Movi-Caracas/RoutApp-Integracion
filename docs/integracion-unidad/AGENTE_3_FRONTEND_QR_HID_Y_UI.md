# Agente 3 — Lector QR Físico HID (`MUNC2`) + Cableado UI en `SistemaApp.jsx` [PRIORIDAD P1]

> **Rama Git:** `feat/unidad-frontend-qr-ui` (crear desde `main`, o rebase sobre `feat/unidad-frontend-gps-ble` para build final)
> **Lee SOLO:** `docs/integracion-unidad/01_CONTRATO_HARDWARE_GPS_QR.md`, este archivo, `apps/routapp/public/sistema/js/legacy-modules/qr-validation.js`, `apps/routapp/src/modules/sistema/index.tsx` y las líneas específicas de `apps/routapp/src/modules/sistema/SistemaApp.jsx` indicadas abajo.
> **Regla de tokens:** **PROHIBIDO** leer `SistemaApp.jsx` completo de golpe o abrir `rutapp-data.js` / `components.css`. Usa `read_file` solo en los rangos de líneas señalados.

---

## Propiedad Exclusiva (SOLO edita o crea estas rutas)
- `apps/routapp/public/sistema/js/legacy-modules/qr-validation.js`
- `apps/routapp/src/modules/sistema/components/QrHidValidator.jsx` *(NUEVO)*
- `apps/routapp/src/modules/sistema/SistemaApp.jsx`
- `apps/routapp/src/modules/sistema/index.tsx`

## Prohibido tocar
`telemetry.js`, `GpsBlePanel.jsx`, `useLiveGps.js` (son de Agente 2), `services/*`, `scripts/*`, `fuentes/*`.

---

## Problemas Actuales Confirmados que Debes Corregir

1. **QR incompatible y sin lector físico:**
   - `SistemaApp.jsx` (líneas 465-468 y 1378-1408) genera tokens `MOVI:<base64>.<fnv>` que NO coinciden con el código legado `qr-validation.js` (`MUNC2.<base64url>.<hmac16>`).
   - `ValidatorPanel` (líneas 1940-1967) y `validate()` (líneas 2345-2379) solo leen `tokenRef.current` de la misma pestaña y **no escuchan ningún lector físico HID**.
2. **Mapa y vistas de conductor/pasajero sin GPS real:**
   - `MapView` (líneas 542-653) solo dibuja los buses simulados (`buses`); no muestra las unidades reales recibidas por `useLiveGps` (`GET /api/gps/live`).
   - `BusKit` (líneas 1991-2024) y `MobileKit` (líneas 2028-2057) no montan `GpsBlePanel` ni `QrHidValidator`.

---

## Tareas Exactas

### 1. Reforzar `apps/routapp/public/sistema/js/legacy-modules/qr-validation.js` (Mantener compatibilidad 100% con código anterior)
- Mantener intactos `sha256`, `hmac`, `credentialId`, `makeToken`, `readToken`, `createHidBuffer`, `attachHidScanner` y `secretKey: 'MOVI-UNC-PILOTO-DEMO-2026'`.
- Agregar en `MoviQR`:
  - `normalizeRawScan(raw)`: limpia espacios/saltos de línea `\r\n` y repara sustituciones comunes de teclado español en lectores HID si ocurrieran (ej. `'` → `-` o `¿` → `_` solo si la lectura cruda falla firma, intentando decodificar primero el texto original intacto).
  - En `attachHidScanner({ onScan, target, allowFocusedInputId })`: permitir opcionalmente leer cuando el foco está dentro de un `<input id="qr-hid-capture">` dedicado (útil en tablets Android donde un input oculto/enfocado asegura que el lector Bluetooth HID entregue los eventos `keydown`).

### 2. Crear `apps/routapp/src/modules/sistema/components/QrHidValidator.jsx`
Componente React que cumple la firma congelada (`01_CONTRATO_HARDWARE_GPS_QR.md` sección 4.3):
```jsx
export default function QrHidValidator({ unitId = 'U-01', routeId = 'R1', onValidated })
```
Funcionalidades obligatorias:
1. **Escucha activa del lector físico QR HID:**
   - Al montar, ejecuta `window.MoviLegacy.qr.attachHidScanner({ onScan, allowFocusedInputId: 'qr-hid-input' })` y limpia el listener al desmontar.
   - Incluye un campo de captura HID (`id="qr-hid-input"`, con botón **"Enfocar lector físico"**) para entornos Android/tablet donde el lector HID Bluetooth requiere foco explícito, además de aceptar pegado manual + `Enter` para diagnóstico.
   - Indicador visual claro: **`Lector físico HID: LISTO (esperando escaneo MUNC2...)`**.
2. **Validación criptográfica + Anti-doble escaneo + Backend:**
   - Valida con `window.MoviLegacy.qr.readToken(raw)` (HMAC-SHA256).
   - Mantiene mapa local anti-duplicado de 60 s por `payload.i` (credencial `UNC-...`).
   - Si es válido:
     - Llama a `POST /api/v1/viajes/abordar` vía `window.MoviLegacy.api.boardTrip({ unidad_id: unitId, ruta_id: routeId, pasajero_id: payload.i, perfil_tarifario: mapRolToPerfil(payload.r), metodo_validacion: 'QR_HID' })`.
     - Si el backend responde `409 DUPLICATE_BOARDING`, muestra alerta roja/ámbar `"PASE YA VALIDADO RECIENTEMENTE"`.
     - Si responde `201` (o si está sin señal, aplica validación local offline en cola), muestra pantalla verde **`APROBADO`** con nombre (`payload.n`), cédula (`payload.c`), perfil (`payload.r`), ID de credencial (`payload.i`), tiempo de lectura en ms y el nuevo aforo real (`aforo_actual / capacidad_total`).
     - Reproduce sonido de confirmación / rechazo (Web Audio beep) e invoca `onValidated(result)`.
   - Muestra el historial de las últimas 10 lecturas HID (hora, pasajero, estado OK/Rechazado, código de error si falló firma o formato) y el último raw truncado para depurar el lector físico en campo.
3. **Botón de Simulación HID (sin lector físico):**
   - Botón **"Simular escaneo lector HID"** que genera un token `MUNC2` real con `MoviLegacy.qr.makeToken(...)` y despacha eventos `KeyboardEvent('keydown')` tecla por tecla + `'Enter'` sobre `document`, verificando de verdad el buffer HID completo.
   - Botón **"Simular firma inválida"** para comprobar el rechazo inmediato.

### 3. Cablear GPS BLE + Mapa Real + QR `MUNC2` en `SistemaApp.jsx` e `index.tsx`
Revisar y editar solo las secciones necesarias de `apps/routapp/src/modules/sistema/SistemaApp.jsx`:

1. **Imports arriba del archivo:**
   - Importar `GpsBlePanel` desde `./components/GpsBlePanel.jsx`, `QrHidValidator` desde `./components/QrHidValidator.jsx` y `useLiveGps` desde `./hooks/useLiveGps.js`.
2. **Emisión de QR `MUNC2` compatible con lector físico (Pasajero — líneas 464-468 y 1384-1409):**
   - En `makeToken(user, ctr)` (o `genToken`), si `window.MoviLegacy?.qr?.makeToken` está disponible, generar el QR con formato **`MUNC2`** real usando los datos del usuario autenticado (`cedula`, `nombres`, `apellidos`, `rol`) para que el lector físico en la unidad pueda leer directamente la pantalla del pasajero.
   - Mostrar en `PaySheet` un botón adicional **"Copiar token MUNC2 (prueba)"** y el identificador `UNC-...` para facilitar pruebas cruzadas entre dos dispositivos.
   - Mantener fallback al formato previo solo si `MoviLegacy.qr` no estuviera cargado.
3. **Panel Conductor (`BusKit` líneas 1991-2024 y `MobileKit` líneas 2028-2057):**
   - En la pestaña **`Ruta y GPS`** (`sec === 'mapa'`) — y como **primera pestaña o acceso destacado al entrar como conductor**: montar `<GpsBlePanel unitId="U-01" routeName={currentRoute} />` arriba del mapa para que el chofer conecte el BLE `BUS_GPS` apenas abra la app.
   - En la pestaña **`Validador QR / NFC`** (`sec === 'val'`): montar `<QrHidValidator unitId="U-01" routeId={currentRoute} />` junto al `ValidatorPanel` existente (o reemplazando la sección de lectura simulada como modo principal "Lector Físico HID" manteniendo la simulación como respaldo).
4. **Visualización de Unidades GPS Reales para Otro Usuario (`MapView` líneas 542-653 y vista Pasajero):**
   - Llamar `const { liveUnits, lastSyncAt, error: gpsError } = useLiveGps({ enabled: true, intervalMs: 2500 });` en `SistemaApp` y pasarlo en el contexto `AppCtx` (`liveUnits`, `gpsLastSyncAt`, `gpsError`).
   - En `MapView`: renderizar una capa dedicada `liveBusM` para cada unidad en `liveUnits` con marcador de alta visibilidad (borde verde/azul pulsante, etiqueta **`EN VIVO · U-01`**, `zIndexOffset: 3500`, tooltip con velocidad km/h, precisión ±m, aforo `occupancy_aboard/occupancy_capacity`, fuente `BUS_GPS BLE` y antigüedad `hace Xs`).
   - Agregar un botón/chip en la vista Pasajero y en `MapView`: **"Centrar en unidad en vivo (`U-01`)"** + indicador `"GPS en vivo: U-01 activa (hace Xs)"` o `"Esperando señal GPS de unidad..."` para que el otro usuario compruebe en 1 segundo que está viendo la ubicación real y no una unidad simulada.
   - *(Importante)*: permitir que las unidades simuladas sigan funcionando como fondo o puedan ocultarse con un switch **"Solo GPS real"** durante las pruebas en la unidad para cero confusión visual.

---

## Verificación Obligatoria antes de Commit

1. Comprobar que el build compila limpio:
   ```powershell
   npm run build:app
   ```
2. Verificar manualmente (o con navegador) que:
   - Al entrar como `pasajero@routapp.ve`, "Pagar pasaje" genera un QR cuyo contenido empieza por `MUNC2.` y es válido con `MoviLegacy.qr.readToken()`.
   - Al entrar como `conductor@routapp.ve`, aparece **GpsBlePanel** (botón Conectar BLE `BUS_GPS` + Simular BLE) y **QrHidValidator** (botón Simular escaneo HID).
   - Al pulsar "Simular recorrido BLE" en una pestaña (Conductor), la otra pestaña (Pasajero) muestra el marcador **`EN VIVO · U-01`** moviéndose en las coordenadas recibidas del servidor.
3. Hacer commit en `feat/unidad-frontend-qr-ui` y reportar en ≤8 líneas.
