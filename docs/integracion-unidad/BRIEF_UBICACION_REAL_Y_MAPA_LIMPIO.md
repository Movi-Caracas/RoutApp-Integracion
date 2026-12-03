# Brief de Desarrollo — Ubicación Real del Dispositivo (GPS + Usuario) y Mapa Limpio sin Saturación

> **Adaptado al ecosistema de Subagentes SambaNova + LiteLLM + Promptfoo y MCPs (`supabase_mcp`, `railway_mcp`, `chrome_devtools`).**
> **Repositorio:** `RoutApp-Integracion` (`main` en commit `e909798`)

---

## 0. Ecosistema de Agentes y MCP (Obligatorio para cualquier instancia)

Cualquier instancia/agente que ejecute este brief debe apoyarse en el ecosistema ya configurado en el entorno:

### A. Pipeline de Subagentes SambaNova (`.agents/rules/sambanova-pipeline.md`)
- **Proxy LiteLLM local:** `http://localhost:4000/v1` (configurado en `.sambanova-eval/litellm_config.yaml`).
  - `samba-instancia-1`: `sambanova/gpt-oss-120b`
  - `samba-instancia-2`: `sambanova/gemma-4-31B-it`
  - `samba-instancia-3`: `sambanova/MiniMax-M3.1-Flash`
- **Evaluador paralelo Promptfoo:** `.sambanova-eval/promptfooconfig.yaml` (ya enlazado a este brief `{{brief}}` + `.agents/rules/sambanova-pipeline.md` `{{reglas}}` + `.sambanova-eval/target_code.txt` `{{codigo}}`).
- **Métricas obligatorias de `.agents/rules/sambanova-pipeline.md`:**
  1. **Formato:** bloques de código limpios (` ```lenguaje `) sin relleno.
  2. **Integridad:** no eliminar lógica existente, comentarios importantes ni tipos/contratos previos.
  3. **Manejo de errores:** `try/catch` y validaciones de nulos/permisos en operaciones críticas o asíncronas (`navigator.geolocation`, `fetch`, BLE).
  4. **Clean Code:** funciones con responsabilidad única (**máximo 30 líneas por función**) y nombres descriptivos.
  5. **Cero dependencias fantasma:** usar únicamente paquetes ya declarados en `apps/routapp/package.json` (`react`, `leaflet`, `lucide-react`, `qrcode-generator`, etc.).
- **Protocolo de carrera en paralelo por archivo/bloque:**
  1. Verificar `http://localhost:4000/health` (si no responde, levantar `litellm --config .sambanova-eval/litellm_config.yaml --port 4000`).
  2. Copiar el archivo o bloque objetivo en `.sambanova-eval/target_code.txt`. *(Ojo: `SistemaApp.jsx` tiene ~3,200 líneas — pasar únicamente la función/sección objetivo, nunca el archivo completo de golpe).*
  3. Correr: `npx promptfoo@latest eval -c .sambanova-eval/promptfooconfig.yaml -o .sambanova-eval/results.json`
  4. Leer `.sambanova-eval/results.json`, descartar instancias con HTTP 429/error, elegir la solución ganadora (`pass: true`) y aplicarla al archivo real.
  5. Validar localmente con `node --check` y `npm run build:app`.

### B. Servidores MCP Disponibles (IDs exactos de Producción)
| MCP | Recurso / ID | Uso obligatorio en este brief |
|---|---|---|
| **`supabase_mcp`** | Proyecto `Movi-Caracas Piloto` (`project_id: "rmsevetgfqeiiqxspirb"`) | Verificar `gps_live_units` y `gps_telemetry_events` (`src = 'device_gps'` vs `'ble_bus_gps'`), limpiar registros de simulación viejos de Plaza Venezuela, comprobar `unidades` (`U-01`, `R1-07`). |
| **`railway_mcp`** | Proyecto `lucid-ambition` (`projectId: "97e7750c-3aaf-4c72-beba-d14280a31f85"`), env `production` (`environmentId: "5e3965ac-6334-40b8-bc7f-3288ce2cc745"`), `routapp-web` (`serviceId: "cd867a47-28fe-4a73-a19b-0448ad535788"`), `routapp-gateway` (`serviceId: "d28cb7b8-8078-4ddd-a226-3be18abdc210"`) | Disparar despliegue desde `main` (`connect-service-source`), revisar `list-deployments` y `get-logs` hasta confirmar `SUCCESS`. |
| **`chrome_devtools`** *(o subagente `browser`)* | `https://routapp-web-production.up.railway.app/sistema` | QA visual: comprobar que el mapa arranca limpio (cero rutas iluminadas, tráfico apagado), probar geolocalización del usuario y validar `GpsBlePanel`. |

---

## 1. Contexto Actual Verificado

1. **Localizador BLE Real (`BUS_GPS`, ESP32 + NEO-M8N):**
   - La conexión Bluetooth real (`Conectar Localizador BLE (BUS_GPS)`) en `apps/routapp/src/modules/sistema/components/GpsBlePanel.jsx` y `apps/routapp/public/sistema/js/legacy-modules/telemetry.js` **ya funciona** contra `POST /api/gps/fix` → Supabase `public.gps_live_units` + `public.gps_telemetry_events` → `GET /api/gps/live`.
   - El botón de prueba **"Simular recorrido BLE"** en `GpsBlePanel.jsx` (líneas `21–68` y `241–296`) usa hoy un arreglo fijo (`CARACAS_WAYPOINTS`: Plaza Venezuela `10.4965,-66.8835` → Chacaíto → Altamira → Los Dos Caminos) e inyecta `src: 'ble_bus_gps'`. Por eso la prueba arrojó un recorrido simulado por Plaza Venezuela en vez de la ubicación real del dispositivo.
2. **Backend de Rutas y Cercanía (Ya Implementado y Listo):**
   - `services/gateway/src/routes/consolidated.js` expone `GET /api/routes/nearest` (líneas `340–421`) sobre las **280 rutas consolidadas y 2,619 paradas** de Caracas.
   - Ya acepta `lat`, `lng` (destino) **y `originLat`, `originLng` (origen del usuario)**, prioriza rutas que conectan origen y destino, y devuelve `boarding: { stop, walk_leg }` + `nearest_stop` + `walk_leg`.
3. **Problema Actual en el Frontend (`apps/routapp/src/modules/sistema/SistemaApp.jsx`):**
   - **Origen fijo en Plaza Venezuela:** `here` inicia en `'pzvzla'` (línea `2912`) y `locateAndGuide()` (líneas `2988–3020`) siempre manda `NODES[R.current.here]` como origen; nunca usa `navigator.geolocation`.
   - **Mapa ultra saturado todo el tiempo:** `MapView` (líneas `613–638` y `699–702`) dibuja las 11 rutas base (`ROUTES`) con `opacity: 0.95` + `.rt-case` + `.metro-inner` permanentemente, y además monta la capa de tráfico `trafL` encendida por defecto (`trafL.addTo(map)`).

---

## 2. Problemática a Resolver (3 Requerimientos Obligatorios)

### Tarea 1 (Bloque SambaNova #1) — Prueba GPS usando la Ubicación Real del Dispositivo
**Archivos:** `apps/routapp/public/sistema/js/legacy-modules/telemetry.js` y `apps/routapp/src/modules/sistema/components/GpsBlePanel.jsx`

1. **Conservar intacto** el botón principal de hardware físico `"Conectar Localizador BLE (BUS_GPS)"` (`connectBusGpsBle`, `src: 'ble_bus_gps'`, `hardware: 'BUS_GPS'`).
2. **En `telemetry.js`:** permitir pasar `src` y `hardware` opcionales en `injectSimulatedBlePacket(packetBytes, { unitId, routeName, onFix, src = 'device_gps', hardware = 'DEVICE_GPS' })` (respetando `src: 'ble_bus_gps'` para `connectBusGpsBle`).
3. **En `GpsBlePanel.jsx`:**
   - Eliminar `CARACAS_WAYPOINTS` y el simulador de Plaza Venezuela.
   - Reemplazar ese botón por **"Usar GPS de este dispositivo (Prueba real)"** / **"Detener GPS del dispositivo"**.
   - Usar `navigator.geolocation.watchPosition(onPos, onErr, { enableHighAccuracy: true, maximumAge: 3000, timeout: 10000 })` (limpiando con `clearWatch` al detener, desmontar o conectar BLE físico).
   - Empaquetar cada lectura real (`lat`, `lon`, `speed`, `heading`, `accuracy`) con `encodeBusGpsPacket()` (15 bytes + CRC-8 Dallas) e inyectarla con `src: 'device_gps'`, `hardware: 'DEVICE_GPS'` hacia `POST /api/gps/fix` → Supabase.
   - Manejar errores (`PERMISSION_DENIED`, `POSITION_UNAVAILABLE`, `TIMEOUT`) con mensajes claros en español y funciones limpias ≤30 líneas.

### Tarea 2 (Bloque SambaNova #2) — Ubicación Real del Usuario para Determinar Dónde Está y Qué Ruta Debe Tomar
**Archivo:** `apps/routapp/src/modules/sistema/SistemaApp.jsx` (secciones `SistemaApp` líneas `2900–3040`, `RoutesTab` líneas `1714–1860`, `MapView` líneas `652–818`)

1. **Geolocalización real del usuario (`userLocation`, `userLocStatus`, `requestUserLocation`):**
   - Al cargar `/sistema`, solicitar `navigator.geolocation.getCurrentPosition` (con `try/catch` y manejo de permisos denegados).
   - Calcular el nodo más cercano en `NODES` (Haversine) para sincronizar `here` como respaldo.
   - En `locateAndGuide(destLat, destLng, label)`, enviar `originLat=userLocation.lat&originLng=userLocation.lng` a `GET /api/routes/nearest` (solo caer a `NODES[R.current.here]` si no hay `userLocation`).
2. **Marcador `"Tú estás aquí"` y botón `"Mi ubicación"` en `MapView`:**
   - Dibujar círculo de precisión (tope visual 150 m) + marcador azul pulsante **"Tú estás aquí"** (`zIndexOffset: 3400`).
   - Botón flotante **"Mi ubicación"** en `MapView` para actualizar/centrar en el usuario.
3. **Guía completa de abordaje en `RoutesTab` y `MapView` (`nearestL`):**
   - Mostrar claramente: ubicación actual del usuario + botón **"Ver rutas cerca de mí"** + qué ruta debe tomar + desde qué parada abordar (`boarding.stop.nombre`) + distancia/minutos caminando hasta la parada (`boarding.walk_leg`).
   - Dibujar en `MapView` (`nearestL`) el **tramo a pie de abordaje** (`boarding.walk_leg.points`, línea punteada azul/verde) + marcador **"Aborda aquí" (`A`)**, además de la ruta iluminada y el tramo a pie al destino (`walk_leg`), ajustando `fitBounds` a todo el recorrido.
   - Distinguir en el tooltip de unidades en vivo: `src === 'ble_bus_gps'` → `BUS_GPS BLE (Hardware)` vs `src === 'device_gps'` → `GPS Dispositivo`.

### Tarea 3 (Bloque SambaNova #3) — Iluminar Rutas SOLAMENTE Cuando Son Seleccionadas para Viajar (Cero Saturación)
**Archivo:** `apps/routapp/src/modules/sistema/SistemaApp.jsx` (`MapView`, líneas `613–641` y `699–702`)

1. **En reposo (sin `plan`, `routeFilter`, `extraGeoRoute` ni `nearestMatch`):**
   - **Ninguna ruta iluminada:** mantener ocultas (`opacity: 0`, `interactive: false`, sin `casing` ni `metroInner` visibles) todas las polilíneas de `ROUTES`.
   - **Capa de tráfico (`trafL`) APAGADA por defecto:** no añadir `trafL` al mapa al iniciar y dejar el botón `Tráfico` con `aria-pressed="false"` (encendido solo si el usuario lo pulsa manualmente).
2. **Al seleccionar ruta o viaje:**
   - `routeFilter`: ilumina **únicamente** esa ruta base (`opacity: 0.95` + `casing` + `metroInner` si es Metro) y hace `fitBounds`.
   - `plan` / `extraGeoRoute` / `nearestMatch`: ilumina **únicamente** el trazado seleccionado en `planL` / `extraL` / `nearestL`; las demás `ROUTES` permanecen ocultas.
   - Al pulsar **"Limpiar"** o **"Cerrar"**, el mapa vuelve a quedar limpio.

---

## 3. Verificación Obligatoria (Local + MCPs)

1. **Build & E2E local:**
   - `node --check apps/routapp/public/sistema/js/legacy-modules/telemetry.js`
   - `npm run build:app` (`tsc --noEmit && vite build` → exit 0)
   - `node scripts/verify_unidad_e2e.mjs` → **7/7 PASS**
2. **Verificación con `supabase_mcp` (`project_id: "rmsevetgfqeiiqxspirb"`):**
   - Limpiar registros viejos simulados de Plaza Venezuela si el usuario lo solicita y confirmar que al activar `"Usar GPS de este dispositivo"` llegan filas con `src = 'device_gps'` y coordenadas reales en `public.gps_live_units` y `public.gps_telemetry_events`.
3. **Verificación con `railway_mcp` (`projectId: "97e7750c-3aaf-4c72-beba-d14280a31f85"`):**
   - Tras `git push origin main`, verificar `routapp-web` (`cd867a47-...`) y `routapp-gateway` (`d28cb7b8-...`) en `SUCCESS` y correr `verify_unidad_e2e.mjs` contra `https://routapp-web-production.up.railway.app`.
4. **Verificación visual con `chrome_devtools`:**
   - Abrir `/sistema` sin selección → confirmar mapa limpio sin rutas iluminadas ni tráfico activo.
   - Seleccionar un destino → confirmar que se ilumina **únicamente** la ruta recomendada + tramos a pie desde la ubicación del usuario.

---

## 4. Prompt Listo para Pegar en Otra Instancia

```text
Lee .agents/rules/sambanova-pipeline.md y docs/integracion-unidad/BRIEF_UBICACION_REAL_Y_MAPA_LIMPIO.md.
Ejecuta las Tareas 1, 2 y 3 respetando estrictamente:
1) El pipeline de subagentes SambaNova (LiteLLM en localhost:4000 + promptfoo con .sambanova-eval/promptfooconfig.yaml) y sus 5 métricas de calidad (funciones <=30 líneas, try/catch, cero dependencias fantasma, integridad).
2) Reemplazar el simulador de Plaza Venezuela en GpsBlePanel.jsx por ubicación real del dispositivo (navigator.geolocation.watchPosition -> 15B CRC-8 -> src: 'device_gps'), manteniendo intacto el BLE real BUS_GPS.
3) Usar navigator.geolocation del usuario en SistemaApp.jsx para mostrar "Tú estás aquí", pasar originLat/originLng reales a GET /api/routes/nearest y dibujar tramo a pie de abordaje + ruta recomendada + tramo al destino.
4) Apagar todas las rutas base (ROUTES) y la capa de tráfico (trafL) por defecto en MapView para que SOLO se iluminen cuando son seleccionadas para viajar.
5) Validar con npm run build:app, node scripts/verify_unidad_e2e.mjs (7/7), supabase_mcp, railway_mcp y chrome_devtools.
```
