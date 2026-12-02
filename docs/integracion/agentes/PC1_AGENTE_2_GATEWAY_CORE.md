# PC 1 — Agente A2: Gateway Core, Auth `es_parada` & APIs Sistema

> **Rama:** `feat/pc1-gateway-core` (desde `main`)
> **Lee SOLO:** `docs/integracion/01_CONTRATO_CONGELADO.md`, este archivo y `fuentes/movicaracas/backend/src/*`.
> **Regla de tokens:** No escanees `apps/` ni `fuentes/pi-innova/`.

## Propiedad Exclusiva (SOLO edita estas rutas)
- `services/gateway/package.json`
- `services/gateway/.env.example`
- `services/gateway/src/server.js`
- `services/gateway/src/worker.js`
- `services/gateway/src/lib/*`
- `services/gateway/src/routes/*`
- `services/gateway/src/services/*`
- `services/gateway/src/agents/*`

## Prohibido tocar
`services/gateway/src/parada/*` (es de A3), `supabase/*`, `apps/*`, `fuentes/*` (solo lectura).

## Tareas
1. **Inicializar `services/gateway` (Node ESM + Express):**
   - Crea `services/gateway/package.json` (`express`, `cors`, `redis`) con scripts `"start": "node src/server.js"` y `"dev": "node --watch src/server.js"`.
   - Crea `services/gateway/.env.example` exacto según sección 5 de `01_CONTRATO_CONGELADO.md`.
2. **Portar backend de Sistema desde `fuentes/movicaracas/backend/src/*` y `fuentes/movicaracas/agents/*`:**
   - Copia/adapta `lib/{auth,supabase,redis,aiFaq,douglasPeucker}.js`, `services/occupancy.js`, `routes/{auth,occupancy,ai}.js`, `worker.js` y `agents/*`.
   - Ajusta el import de `orchestrateTask` en `server.js` hacia `./agents/orchestrator/index.js`.
   - Renombra servicios/logs a `routapp-gateway`.
   - Añade fallback limpio en `GET /api/routes` cuando Supabase no esté configurado (responde `200` con `{ source: 'demo-local', routes: [] }` en vez de romper el frontend).
3. **Implementar Auth Unificado con `es_parada` (`/api/auth/*`):**
   - `UserPublic` incluye `es_parada: Boolean(user.es_parada)` y `kiosk_id: user.kiosk_id || null`.
   - `POST /api/auth/login` y `GET /api/auth/me` devuelven `redirect_to: user.es_parada ? '/parada' : '/sistema'`.
   - Cookie `HttpOnly` `routapp_session` (`SameSite=Lax`, `Path=/`).
   - **Modo Demo/Fallback (`ROUTAPP_DEMO_AUTH=true` o sin `SUPABASE_URL`):** Soporta las 4 cuentas demo exactas del contrato (`parada@routapp.ve` → `es_parada: true`; `pasajero/conductor/admin@routapp.ve` → `es_parada: false`) con sesiones en memoria.
   - `POST /api/auth/register` fuerza `es_parada: false` en registro público.
4. **Montaje limpio y no bloqueante para Agente A3 (`server.js`):**
   - Carga opcionalmente `./parada/index.js` con import dinámico + `try/catch` para montar `createParadaRouter()` en `/api` y `/ad-videos` sin fallar si A3 aún no se ha mergeado.
   - CORS con `credentials: true` y `origin: process.env.FRONTEND_URL || 'http://127.0.0.1:5173'`.
   - Expone `GET /health` y `GET /api/health`.

## Verificación antes de commit
- `cd services/gateway && npm install`
- Levanta `node src/server.js` y prueba:
  - `GET /api/health` → `200`
  - `POST /api/auth/login` con `parada@routapp.ve` / `Parada2026!` → `user.es_parada === true`, `redirect_to === "/parada"`
  - `POST /api/auth/login` con `pasajero@routapp.ve` / `RoutApp2026!` → `user.es_parada === false`, `redirect_to === "/sistema"`
- Haz commit en `feat/pc1-gateway-core`, haz `git push -u origin feat/pc1-gateway-core` y reporta en ≤8 líneas.
