# PC 1 — Agente A1: Base de Datos, Shared & Datos Locales

> **Rama:** `feat/pc1-db-shared` (desde `main`)
> **Lee SOLO:** `docs/integracion/01_CONTRATO_CONGELADO.md` y este archivo.
> **Regla de tokens:** Copia archivos JSON/SQL con comandos de shell; NO abras JSON grandes con `read_file`.

## Propiedad Exclusiva (SOLO edita estas rutas)
- `supabase/migrations/*`
- `supabase/seed.sql`
- `packages/shared/*`
- `services/gateway/data/*`

## Prohibido tocar
`services/gateway/src/*`, `apps/*`, `fuentes/*` (solo lectura).

## Tareas
1. **Unificar migraciones SQL en `supabase/migrations/`:**
   - Copia `fuentes/movicaracas/supabase/migrations/001..004*.sql` → `supabase/migrations/`.
   - Copia `fuentes/pi-innova/supabase/migrations/0001..0003*.sql` → `supabase/migrations/` renumeradas como `005_kiosks_base.sql`, `006_kiosks_rls.sql`, `007_kiosks_analytics_read.sql`.
   - Crea `supabase/migrations/008_routapp_es_parada.sql`:
     - `ALTER TABLE public.movi_users ADD COLUMN IF NOT EXISTS es_parada BOOLEAN NOT NULL DEFAULT FALSE;`
     - `ALTER TABLE public.movi_users ADD COLUMN IF NOT EXISTS kiosk_id UUID REFERENCES public.kiosks(id) ON DELETE SET NULL;`
     - Actualizar el constraint `CHECK` de `rol` en `movi_users` para incluir `'parada'`.
     - Crear índice `idx_movi_users_es_parada ON public.movi_users (es_parada)`.
   - Unifica `supabase/seed.sql` con el kiosko base (`CCS-CHACAO-01`) + notas de cuentas demo del contrato.
2. **Hacer `packages/shared` un paquete real del monorepo:**
   - Crea `packages/shared/package.json` (`"name": "@routapp/shared"`, `"type": "module"`, exports `./types`, `./brand/tokens.css`, `./config/ai.json`).
   - Actualiza `packages/shared/types/index.ts` con `UserPublic` (`es_parada: boolean`, `kiosk_id?: string | null`), `AuthResponse`, `Surface = 'parada' | 'sistema'` y entidades compartidas (`Stop`, `Route`, `Ad`, `ChatRequest`, `ChatResponse`).
   - Verifica `packages/shared/brand/tokens.css` con la paleta azul **RoutApp** del contrato.
3. **Preparar datos locales del Gateway:**
   - Copia `fuentes/pi-innova/data/*` → `services/gateway/data/` por shell (sin `admin-direct.token`).

## Verificación antes de commit
- Comprueba que existen `supabase/migrations/001..008*.sql`, `packages/shared/package.json` y `services/gateway/data/maps/caracas.json`.
- Valida JSON en `packages/shared/package.json`, `services/gateway/data/dolar/dolares.json` y `services/gateway/data/ads/anuncios.json`.
- Haz commit en `feat/pc1-db-shared`, haz `git push -u origin feat/pc1-db-shared` y reporta en ≤8 líneas.
