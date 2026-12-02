# PC 2 — Agente B3: Módulo Sistema (MoviCaracas → RoutApp) & QA Final

> **Rama:** `feat/pc2-modulo-sistema` (desde `main`)
> **Lee SOLO:** `docs/integracion/01_CONTRATO_CONGELADO.md`, este archivo y las secciones necesarias de `fuentes/movicaracas/frontend/`.
> **Regla de tokens:** **PROHIBIDO** abrir `rutapp-data.js` (880 KB) o `components.css` (426 KB) con `read_file`; cópialos con comandos de shell. En `app.jsx` (286 KB), busca por secciones con `Select-String` / `grep` en lugar de leerlo completo.

## Propiedad Exclusiva (SOLO edita estas rutas)
- `apps/routapp/src/modules/sistema/*`
- `apps/routapp/public/sistema/*`
- `scripts/verify_integration.mjs`

## Prohibido tocar
`apps/routapp/package.json`, `apps/routapp/src/{main.tsx,App.tsx,router/*,auth/*,pages/*}`, `apps/routapp/src/modules/parada/*`, `services/*`, `fuentes/*` (solo lectura).

## Contrato de Exportación (OBLIGATORIO)
`apps/routapp/src/modules/sistema/index.tsx` debe exportar por defecto:
```tsx
export default function SistemaModule(): JSX.Element
```
Consume la sesión unificada mediante `useAuth()` de `../../auth/AuthContext`.

## Tareas
1. **Integrar `fuentes/movicaracas/frontend/` en `/sistema` bajo marca `RoutApp`:**
   - Copia `assets/js/rutapp-data.js`, `assets/css/*`, `assets/img/*` y `assets/js/legacy-modules/*` vía shell a `apps/routapp/public/sistema/` (o importa los módulos limpios).
   - Monta la interfaz de **Sistema** (`Pasajero`, `Conductor / Kit Bus`, `Panel`, `Split`) dentro de `apps/routapp/src/modules/sistema/` compilada con Vite (sin Babel standalone por CDN ni Tailwind CDN).
   - Asegura marca **RoutApp** limpia en encabezados y títulos.
2. **Conectar Auth Unificado (`es_parada=false`) sin doble login:**
   - Inyecta el usuario ya autenticado por `AuthContext` (`user.rol`, `user.nombres`, `user.correo`) directamente en el estado del módulo para que entre directo a su vista (`pasajero` / `conductor` / `panel`) sin pedir login otra vez.
   - Conecta el botón de cerrar sesión a `logout()` de `AuthContext` → `/login`.
   - Configura el cliente API para apuntar a `/api/*` con `credentials: 'include'`.
   - Encapsula el contenedor raíz bajo `.routapp-sistema` para no afectar `/login` ni `/parada`.
3. **Crear Script de Verificación E2E (`scripts/verify_integration.mjs`):**
   - Usa `fetch` nativo de Node 26 (cero dependencias extra) contra `http://127.0.0.1:8000`:
     1. `GET /api/health` y `GET /api/salud` → `200`
     2. `POST /api/auth/login` (`parada@routapp.ve` / `Parada2026!`) → `user.es_parada === true`, `redirect_to === '/parada'`, cookie `routapp_session` válida en `GET /api/auth/me`.
     3. `POST /api/auth/login` (`pasajero@routapp.ve` / `RoutApp2026!`) → `user.es_parada === false`, `redirect_to === '/sistema'`.
     4. Parada APIs: `GET /api/rutas?destino=la_hoyada&modo=bus`, `GET /api/dolar/oficial`, `POST /api/chat`.
     5. Sistema APIs: `GET /api/routes`, `POST /api/ai/assist`.
     6. `POST /api/auth/logout` → `GET /api/auth/me` devuelve `authenticated: false`.
   - Sale con código `0` si todo pasa, o `1` detallando qué falló.

## Verificación antes de commit
- `node --check scripts/verify_integration.mjs`
- Haz commit en `feat/pc2-modulo-sistema`, haz `git push -u origin feat/pc2-modulo-sistema` y reporta en ≤8 líneas.
