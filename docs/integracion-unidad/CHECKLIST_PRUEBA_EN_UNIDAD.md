# Checklist de Prueba en Campo — En la Unidad de Transporte

> **Prioridad estricta:** Ejecuta el **Bloque 1 (Localizador GPS Bluetooth)** primero. Si el Bloque 1 no pasa, **detén la prueba** y diagnostica con la tabla de la sección 4 antes de probar el QR.

---

## 0. Preparación Previa (Antes de subir a la unidad)

- [ ] **URL de producción activa (HTTPS):** `https://routapp-web-production.up.railway.app` responde `200` y `/healthz` dice `ok: true`.
- [ ] **Dispositivo de la unidad (Conductor):**
  - Teléfono o tablet **Android** (o laptop Windows/Linux) con **Google Chrome o Microsoft Edge** actualizado. *(NO usar iPhone/iPad Safari: iOS no soporta Web Bluetooth).*
  - **Bluetooth encendido** y **Ubicación del sistema (Android Location)** activada *(Android exige permiso de Ubicación para escanear dispositivos BLE)*.
  - Datos móviles 4G/LTE activos y batería > 50 % (o cargador conectado).
  - Sesión iniciada con `conductor@routapp.ve` / `RoutApp2026!`.
- [ ] **Dispositivo de verificación externo (Otro Usuario / Pasajero):**
  - Segundo teléfono (en otra línea de datos, no en la misma pestaña) con sesión `pasajero@routapp.ve` / `RoutApp2026!`.
  - Brillo de pantalla al **80–100 %** (facilita la lectura del QR por el lector físico).
- [ ] **Hardware en la unidad:**
  - Módulo GPS **`BUS_GPS` (ESP32 + NEO-M8N)** alimentado y con antena GPS orientada hacia el parabrisas / cielo abierto (no debajo de metal).
  - **Lector QR físico** conectado por USB OTG o emparejado por Bluetooth en modo **HID (Teclado)** con distribución de teclado estándar (US/English recomendado) y sufijo **`Enter` (CR)** habilitado.

---

## 1. Bloque P0 (CRÍTICO): Prueba del Localizador GPS Bluetooth (`BUS_GPS`)

Ejecutar en orden exacto:

### 1.1 Emparejamiento BLE
- [ ] Encender el hardware `BUS_GPS` (ESP32 + NEO-M8N).
- [ ] En el Dispositivo de la unidad (Conductor), abrir **Ruta y GPS → Panel Localizador BLE**.
- [ ] Seleccionar Unidad **`U-01`** y Ruta **`R1`**.
- [ ] Pulsar **"Conectar Localizador BLE (`BUS_GPS`)"**.
- [ ] En el diálogo nativo de Chrome, seleccionar **`BUS_GPS`** y emparejar.
- [ ] **Verificar:** Estado cambia a `Conectado · esperando fix` o `FIX OK` / `ALTA PRECISIÓN`.

### 1.2 Recepción de paquetes binarios (15 bytes + CRC-8)
- [ ] Con la unidad al aire libre (o con la antena en el parabrisas), esperar hasta 60–90 s el *cold start* del módulo NEO-M8N.
- [ ] **Verificar en pantalla del Conductor:**
  - `Paquetes RX` incrementa de forma continua.
  - `Errores CRC` permanece en **`0`**.
  - Estado muestra **`FIX OK`** o **`ALTA PRECISIÓN`** (no `SIN FIX`).
  - `Latitud` y `Longitud` muestran coordenadas reales de tu ubicación actual (ej. Caracas ~`10.4x, -66.8x`).

### 1.3 Registro en servidor y visibilidad para otro usuario (PRUEBA DECISIVA)
- [ ] Verificar en el panel del Conductor que **`Último envío`** indica **`OK`** y la cola offline es **`0`**.
- [ ] En el **segundo teléfono (Pasajero)**, abrir el mapa y pulsar **"Centrar en unidad en vivo (`U-01`)"**.
- [ ] **Verificar:**
  - Aparece el marcador **`EN VIVO · U-01`** en la ubicación real donde está estacionada la unidad.
  - La antigüedad mostrada es **`hace <10 s`**.
- [ ] **Prueba en movimiento (mínimo 200–500 metros):**
  - Poner la unidad en marcha (o caminar/circular con el equipo).
  - Confirmar en el teléfono del **Conductor** que `Velocidad (km/h)` sube > 5 km/h y `Rumbo (°)` cambia al girar.
  - Confirmar en el teléfono del **Pasajero** que el marcador **`EN VIVO · U-01`** avanza suavemente por la calle real en el mapa.
- [ ] **Prueba de desconexión/reconexión:**
  - Apagar brevemente datos móviles 20 s mientras la unidad se mueve → confirmar que sube el contador de cola offline.
  - Reactivar datos móviles → confirmar que los puntos se vacían a Supabase y el Pasajero vuelve a ver la unidad actualizada.

> **GATE P0:** Si todos los puntos de 1.1 a 1.3 están marcados `[x]`, el localizador GPS está **APROBADO**. Proceder al Bloque 2.

---

## 2. Bloque P1: Prueba del Lector QR Físico (HID `MUNC2`)

### 2.1 Verificación rápida de configuración del lector físico
- [ ] En el Dispositivo de la unidad (Conductor), ir a **Validador QR / NFC**.
- [ ] Confirmar badge **`Lector físico HID: LISTO`** (en tablet Android, pulsar **"Enfocar lector físico"** si es necesario).

### 2.2 Escaneo de pasajero real
- [ ] En el teléfono del **Pasajero** (`pasajero@routapp.ve`), abrir **"Pagar pasaje"** para mostrar el código QR `MUNC2`.
- [ ] Acercar la pantalla al **lector QR físico** de la unidad y escanear.
- [ ] **Verificar:**
  - El validador responde en **< 1 segundo** con pantalla verde **`APROBADO`**, sonido de confirmación y datos del pasajero (`Maria Gonzalez` / cédula).
  - El aforo de la unidad `U-01` pasa de `0 / 32` a **`1 / 32`**.
  - En el teléfono del **Pasajero** (o en el mapa del otro usuario), el tooltip de `U-01` refleja el nuevo aforo.

### 2.3 Pruebas de seguridad y borde
- [ ] **Anti-doble abordaje:** volver a escanear el mismo QR inmediatamente (< 60 s) → el validador debe rechazar con **`PASE YA VALIDADO RECIENTEMENTE`** sin sumar otro pasajero.
- [ ] **Código ajeno:** escanear cualquier código QR externo (ej. de un producto o URL) → debe rechazar con **`El código no corresponde a un pase Movi UNC`** sin colgar el lector.
- [ ] **Cierre de ciclo:** al terminar la prueba, pulsar **"Finalizar ciclo"** (o reiniciar aforo) y confirmar que la unidad vuelve a `0 / 32`.

---

## 3. Diagnóstico Rápido de Fallas en Campo

| Síntoma | Causa más probable | Acción inmediata |
|---|---|---|
| No aparece `BUS_GPS` en el diálogo Bluetooth | Hardware apagado, ya conectado a otro teléfono, o sin permiso de Ubicación en Android | Reiniciar ESP32, cerrar otras pestañas BLE, activar GPS/Ubicación de Android |
| Chrome dice "Web Bluetooth no soportado" | Estás en iPhone/iOS o en una URL `http://` sin SSL | Cambiar a Chrome/Edge en Android y verificar `https://` |
| Conecta BLE pero dice `SIN FIX` todo el tiempo | Antena NEO-M8N cubierta por techo metálico o en arranque en frío | Colocar antena pegada al parabrisas a cielo abierto y esperar 60–90 s |
| `Errores CRC > 0` al recibir paquetes | Firmware del ESP32 enviando texto NMEA o paquete distinto a 15 bytes + CRC-8 Dallas | Anotar longitud recibida y revisar firmware contra `01_CONTRATO_HARDWARE_GPS_QR.md` §1.2 |
| Conductor ve coordenadas pero Pasajero NO ve `U-01` | Sin señal 4G en unidad, o error HTTP en `/api/gps/fix` | Revisar campo `Último envío` en el panel BLE y verificar logs de `routapp-gateway` en Railway |
| El lector QR pita pero la página no reacciona | Foco perdido en Android o el lector no envía tecla `Enter` al final | Tocar **"Enfocar lector físico"** y verificar en el campo de diagnóstico si llega el texto |
| El lector QR lee pero sale `FIRMA INVÁLIDA` | Teclado del lector físico en español alterando `.`, `-` o `_`, o CapsLock activado | Ver el texto crudo en diagnóstico; configurar lector HID a teclado **US / English** y sin CapsLock |

---

## 4. Dictamen Final de Prueba en Unidad

- **Fecha / Hora:** `____ / ____ / 2026 · __:__`
- **Unidad probada:** `U-01` · **Placa:** `________` · **Ruta:** `________`
- **Bloque 1 — Localizador GPS BLE (P0):** `[ ] APROBADO` / `[ ] FALLIDO`
- **Bloque 2 — Lector QR Físico HID (P1):** `[ ] APROBADO` / `[ ] FALLIDO`
- **Observaciones / Incidencias:**
  - `________________________________________________________________`
  - `________________________________________________________________`
