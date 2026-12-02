# PC 2 — Agente B1: App Unificada RoutApp (Shell, Router & Login `es_parada`)

> **Rama:** `feat/pc2-shell-login` (desde `main`)
> **Lee SOLO:** `docs/integracion/01_CONTRATO_CONGELADO.md`, este archivo y `fuentes/pi-innova/frontend/package.json`.
> **Regla de tokens:** NO leas `fuentes/movicaracas/frontend/assets/js/app.jsx` ni `fuentes/pi-innova/frontend/src/*`.

## Propiedad Exclusiva (SOLO edita estas rutas)
- `apps/routapp/{package.json,vite.config.ts,index.html,tsconfig.json,tsconfig.node.json,tailwind.config.js,postcss.config.js}`
- `apps/routapp/src/{main.tsx,App.tsx}`
- `apps/routapp/src/auth/*`
- `apps/routapp/src/router/*`
- `apps/routapp/src/pages/LoginPage.tsx`
- `apps/routapp/src/styles/*`
- `apps/routapp/public/brand/*` (copiar `assets/brand/RutApp-Large.png` y `RutApp-Icon.png`)

## Prohibido tocar
`apps/routapp/src/modules/parada/*` (es de B2), `apps/routapp/src/modules/sistema/*` (es de B3), `services/*`, `supabase/*`, `fuentes/*` (solo lectura).

## Tareas
1. **Base Vite + React 19 + TypeScript + Tailwind (100% compatible con Windows):**
   - Crea `apps/routapp/package.json` incluyendo **todas las dependencias compartidas** (para que B2 y B3 no toquen `package.json`): `react`, `react-dom`, `react-router-dom`, `lucide-react`, `motion`, `framer-motion`, `@animate-ui/react`, `embla-carousel`, `embla-carousel-react`, `ogl`, `clsx`, `tailwind-merge`, `class-variance-authority`, `leaflet`, `@types/leaflet`, `qrcode-generator`, `@fontsource/dm-sans`, `@fontsource/inter`, `@fontsource/montserrat`, `@fontsource/space-grotesk`, `tailwindcss`, `postcss`, `autoprefixer`, `lightswind`.
   - En `vite.config.ts` usa `fileURLToPath(new URL('./src', import.meta.url))` (**NUNCA** `.pathname` directo, que rompe rutas en Windows).
   - Proxy de Vite: `/api` y `/ad-videos` → `http://127.0.0.1:8000` (`changeOrigin: true`).
2. **Contexto de Auth Unificada (`src/auth/AuthContext.tsx`):**
   - Al montar consulta `GET /api/auth/me` con `credentials: 'include'`.
   - Expone `user`, `loading`, `login(correo, password)`, `register(...)`, `logout()`.
   - Lee `user.es_parada: boolean` exacto según `01_CONTRATO_CONGELADO.md`.
3. **Menú Principal / Login Unificado (`src/pages/LoginPage.tsx`):**
   - Interfaz **ultra limpia, moderna y pulcra** con marca **RoutApp** (azul `#031844` / `#2563EB`, logo `/brand/RutApp-Large.png`, toggle claro/oscuro).
   - Formulario unificado (*Iniciar sesión* / *Registrarse*; el registro público siempre crea usuarios de sistema `es_parada=false`).
   - En modo desarrollo (`import.meta.env.DEV`), incluir botones discretos de acceso rápido para probar ambos flujos (`Cuenta Parada → es_parada=true` y `Cuenta Pasajero/Conductor → es_parada=false`).
4. **Router con Guardas estrictas por `es_parada` (`src/router/AppRouter.tsx`):**
   - `/` → si `es_parada === true` redirige a `/parada`; si `es_parada === false` redirige a `/sistema`; si no hay sesión va a `/login`.
   - `/parada/*` → solo accesible con `user.es_parada === true` (si `false`, redirige a `/sistema`). Carga `lazy(() => import('../modules/parada'))`.
   - `/sistema/*` → solo accesible con `user.es_parada === false` (si `true`, redirige a `/parada`). Carga `lazy(() => import('../modules/sistema'))`.
   - Crea un `ModuleErrorBoundary` en `src/router/ModuleFallback.tsx` (NO dentro de `src/modules/*`).

## Verificación antes de commit
- `cd apps/routapp && npm install && npm run build` debe compilar limpio en Windows.
- Haz commit en `feat/pc2-shell-login`, haz `git push -u origin feat/pc2-shell-login` y reporta en ≤8 líneas.
