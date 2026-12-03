# Agente 1 — Backend Admin Parada (`/api/admin/*`) y Verificación Supabase

## 1. Rol y Herramientas
- **Tipo de subagente:** Implementador Backend (con herramientas de escritura, comandos y MCP).
- **MCP requerido:** `supabase_mcp` (cargar skills `supabase` y `supabase-postgres-best-practices` antes de consultar/modificar DB).
- **Pipeline de calidad:** Aplicar `.agents/rules/sambanova-pipeline.md` (5 métricas estrictas: formato, integridad, manejo de errores, funciones ≤30 líneas, cero dependencias fantasma).

## 2. Propiedad Exclusiva de Archivos
- `services/gateway/src/parada/admin.js` *(nuevo)*
- `services/gateway/src/parada/index.js`
- `services/gateway/src/parada/analytics.js`
- `services/gateway/.env.example`

> **No editar** archivos de frontend (`apps/routapp/`) ni `scripts/verify_integration.mjs`.

## 3. Problema a Resolver
En `apps/routapp/src/modules/parada/admin/Admin.tsx`, el panel `/parada/admin` consume:
- `POST /api/admin/login` con `{ usuario, clave, code }` y espera `{ token }` (o `{ totp_required: true }` si TOTP está habilitado).
- `GET /api/admin/analitica?...` con `Authorization: Bearer <token>`.
- `GET /api/admin/users` con `Authorization: Bearer <token>`.

Actualmente `services/gateway` devuelve `404 Cannot POST /api/admin/login`.

## 4. Tareas Específicas
1. **Inspeccionar contrato exacto de `Admin.tsx`** (solo lectura) para ver la forma de JSON que espera en `/api/admin/analitica` y `/api/admin/users` (y si hay endpoints de TOTP setup/logout).
2. **Inspeccionar Supabase con `supabase_mcp`**:
   - Verificar tablas existentes (`kiosks`, `usuarios`, tablas de analítica de migraciones `005..009`) con `list_tables` / `execute_sql`.
   - Confirmar si `analytics.js` puede enriquecer `summary()` o mantener compatibilidad dual (JSONL local + Supabase si está configurado).
3. **Implementar `services/gateway/src/parada/admin.js`** y montarlo en `services/gateway/src/parada/index.js`:
   - `POST /api/admin/login`: validar contra `TOTEM_ADMIN_USER` / `TOTEM_ADMIN_PASSWORD` (default dev: `analista` / `analista1`, solo cuando `ROUTAPP_DEMO_AUTH=true` o entorno local) y soportar TOTP opcional solo si `TOTEM_ADMIN_TOTP_SECRET` está configurado (si no está configurado, permitir entrar dejando el campo TOTP vacío).
   - Emitir token de sesión admin en memoria con expiración y middleware `requireParadaAdmin`.
   - `GET /api/admin/analitica`: devolver métricas compatibles con `Admin.tsx` alimentadas por `ParadaAnalytics`.
   - `GET /api/admin/users`: devolver lista de usuarios (desde Supabase o modo demo de `auth.js`, sin exponer hashes/claves).
4. **Documentar variables** en `services/gateway/.env.example`: `TOTEM_ADMIN_USER`, `TOTEM_ADMIN_PASSWORD`, `TOTEM_ADMIN_TOTP_SECRET`.

## 5. Criterio de Hecho (DoD)
- `POST /api/admin/login` con `{ usuario: "analista", clave: "analista1", code: "" }` devuelve `200 OK` con `{ token }`.
- `GET /api/admin/analitica` y `GET /api/admin/users` con `Authorization: Bearer <token>` devuelven `200 OK` con estructura compatible con `Admin.tsx`.
- Sin token válido devuelven `401 Unauthorized`.
- `node --check services/gateway/src/parada/admin.js` y `node --check services/gateway/src/parada/index.js` pasan sin errores.
