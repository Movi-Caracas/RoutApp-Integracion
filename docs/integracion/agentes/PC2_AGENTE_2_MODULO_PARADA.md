# PC 2 — Agente B2: Módulo Parada Inteligente (PI-INNOVA → RoutApp)

> **Rama:** `feat/pc2-modulo-parada` (desde `main`)
> **Lee SOLO:** `docs/integracion/01_CONTRATO_CONGELADO.md`, este archivo y los archivos estrictamente necesarios de `fuentes/pi-innova/frontend/src/`.
> **Regla de tokens:** Copia `fuentes/pi-innova/frontend/public/*` por comandos de shell; NO listes ni leas `public/lugares/` ni `public/ad-videos/`.

## Propiedad Exclusiva (SOLO edita estas rutas)
- `apps/routapp/src/modules/parada/*`
- `apps/routapp/public/parada/*`

## Prohibido tocar
`apps/routapp/package.json`, `apps/routapp/src/{main.tsx,App.tsx,router/*,auth/*,pages/*}`, `apps/routapp/src/modules/sistema/*`, `services/*`, `fuentes/*` (solo lectura).

## Contrato de Exportación (OBLIGATORIO)
`apps/routapp/src/modules/parada/index.tsx` debe exportar por defecto:
```tsx
export default function ParadaModule(): JSX.Element
```
Consume la sesión unificada mediante `useAuth()` de `../../auth/AuthContext`.

## Tareas
1. **Migrar UI y assets desde `fuentes/pi-innova/frontend/`:**
   - Copia `fuentes/pi-innova/frontend/src/*` → `apps/routapp/src/modules/parada/` y `fuentes/pi-innova/frontend/public/*` → `apps/routapp/public/parada/` vía shell.
   - Reajusta rutas de assets estáticos (`/assets/...`, `/mapa/...`, `/lugares/...`, `/ads/...`) para que apunten a `/parada/...` sin imágenes rotas.
2. **Eliminar fallo de seguridad de Ollama (`lib/ollama.ts`):**
   - Borra toda referencia a `VITE_OLLAMA_API_KEY`.
   - Todo el chat de Laura debe pasar exclusivamente por `POST /api/chat` del Gateway con `{ mensajes, surface: 'parada' }`.
3. **Conectar Sesión Unificada (`es_parada=true`) y Marca `RoutApp`:**
   - Unifica textos/títulos visibles bajo **RoutApp Parada**.
   - Conecta el cierre de sesión al `logout()` de `AuthContext` (regresa a `/login`).
   - Conserva intactas las capacidades clave de PI-INNOVA: `LockScreen`, `AdOverlay`, `LauraChat`, mapa OSM local, destinos, accesibilidad y panel admin oculto, con fallback limpio sin hardware físico.
4. **Encapsulado CSS y pulido visual:**
   - Envuelve la raíz del módulo en `.routapp-parada` para evitar colisiones CSS con `/login` o `/sistema`.

## Verificación antes de commit
- Comprueba que `VITE_OLLAMA_API_KEY` no aparezca en ningún archivo de `apps/routapp/src/modules/parada/`.
- Verifica que no haya imports rotos hacia rutas viejas (`@/...` apuntando fuera del módulo).
- Haz commit en `feat/pc2-modulo-parada`, haz `git push -u origin feat/pc2-modulo-parada` y reporta en ≤8 líneas.
