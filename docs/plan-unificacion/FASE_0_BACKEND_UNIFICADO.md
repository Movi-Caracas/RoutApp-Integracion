# Fase 0 — Auditoría y Unificación de Backend (`services/gateway`)

## 1. Ejecución
- **Agente:** Externo vía **OpenCode** (`.\start-opencode.ps1` → `http://localhost:4000`, modelo `gemini-pro` o `openrouter-nemotron-550b`).
- **MCPs de apoyo:** `context7` (Express / Node / Supabase docs), `supabase_mcp` (solo lectura si se verifica esquema).

## 2. Archivos en Alcance
- `services/gateway/src/server.js`
- `services/gateway/src/routes/consolidated.js`
- `services/gateway/src/routes/gps.js`
- `services/gateway/src/routes/occupancy.js`
- `services/gateway/src/routes/ai.js`
- `services/gateway/src/routes/auth.js`
- `services/gateway/src/parada/routing.js`
- `services/gateway/src/parada/chat.js`
- `services/gateway/src/parada/index.js`
- `scripts/verify_integration.mjs`

## 3. Tareas Obligatorias
1. **Auditoría de arranque y salud:** Confirmar que todo `services/gateway` arranca limpio sin errores ni rutas muertas.
2. **Fuente única de Rutas GeoJSON y Paradas:**
   - Hacer que `parada/routing.js` (`/api/rutas`) consuma el mismo catálogo consolidado (`280 rutas + 2619 paradas`) de `routes/consolidated.js` (`/api/routes`), eliminando datos estáticos desfasados.
   - Mantener compatibilidad con los clientes actuales mientras se normaliza el contrato JSON de viaje (origen, destino, tramos a pie + bus, paradas, geometría GeoJSON).
3. **Acceso transversal a GPS y Ocupación:**
   - Verificar que `/api/gps/*` y `/api/occupancy/*` funcionen tanto para sesiones `es_parada: true` (tótem) como `es_parada: false` (móvil).
4. **Unificación del servicio IA de Laura:**
   - Unificar la lógica de `/api/chat` y `/api/ai/assist` aceptando `surface: 'parada' | 'sistema'`, inyectando contexto real de rutas consolidadas, paradas cercanas y tasa BCV.
5. **Integración de sesión única:**
   - Asegurar que `/api/auth/login` y `/api/auth/me` expongan todo lo necesario para operar como una sola app con dos vistas (`es_parada`).
6. **Pruebas E2E:** Ampliar `scripts/verify_integration.mjs` para validar rutas unificadas, GPS y chat en ambas superficies.

## 4. Criterio de Hecho (DoD)
- `node --check` en todos los archivos tocados de `services/gateway/src/`.
- `npm run verify` 100% PASS.
- Sin funciones >30 líneas ni regex con backtracking (evitar `S8786` / `S2871` de SonarQube).
- Actualizar `docs/plan-unificacion/STATUS.md`.
