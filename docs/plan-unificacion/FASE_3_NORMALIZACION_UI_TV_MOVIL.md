# Fase 3 — Auditoría Frontend y Normalización UI (TV Vertical vs Móvil)

## 1. Ejecución
- **Agente:** Externo vía **OpenCode** (`http://localhost:4000`, modelo `gemini-flash`).
- **MCPs de apoyo:** `context7` (Tailwind CSS, React, accesibilidad WCAG AA).
- **Dependencia:** Fases 1 y 2 marcadas `LISTO`.

## 2. Archivos en Alcance
- `apps/routapp/src/shared/styles/design-tokens.css` *(nuevo)*
- `apps/routapp/src/modules/parada/styles/globals.css` y `rework.css`
- `apps/routapp/src/modules/sistema/styles/tokens.css`, `base.css`, `components.css`
- `apps/routapp/src/modules/sistema/SistemaApp.jsx`
- `apps/routapp/src/modules/sistema/components/GpsBlePanel.jsx`
- `apps/routapp/src/modules/sistema/components/QrHidValidator.jsx`

## 3. Criterios de Diseño
- **Referencia estética principal:** El estilo limpio, moderno y profesional de **Parada** (paleta azul marino / cyan / esmeralda, tipografía Space Grotesk + Inter, bordes suaves, glassmorphism limpio, contraste WCAG AA).
- **Ergonomía diferenciada (NO copiar layout de TV al celular):**
  - **`/parada` (Televisor volteado / vertical `1080×1920` y kiosco `1280×800`):** Jerarquía grande y legible a distancia, cero solapamientos, controles táctiles amplios, sin scroll roto.
  - **`/sistema` (App de celular Movi-Caracas `375px–430px`):** Hereda los colores, tipografía, tarjetas y limpieza de Parada, pero mantiene navegación inferior cómoda para el pulgar, mapa a pantalla completa con bottom-sheets y formularios móviles limpios.

## 4. Tareas Obligatorias
1. **Auditoría completa del frontend:** Listar fallos visuales, contrastes bajos, desbordamientos y componentes inconsistentes en `/parada` y `/sistema`.
2. **Design System compartido:** Crear `apps/routapp/src/shared/styles/design-tokens.css` y enlazarlo en ambos módulos para que compartan variables de color, tipografía, radios y sombras.
3. **Normalizar Movi-Caracas (`/sistema`):** Aplicar la identidad visual de Parada a `SistemaApp.jsx`, `GpsBlePanel.jsx`, `QrHidValidator.jsx`, modales, tabs y tarjetas, respetando 100% la UX móvil.
4. **Pulir `/parada` para TV vertical:** Verificar responsive en orientación vertical (`9:16`) y horizontal (`1280×800`), asegurando logos visibles, header contrastado y Laura sin solapar elementos.

## 5. Criterio de Hecho (DoD)
- `npm run build:app` en verde.
- Coherencia visual clara entre `/parada` y `/sistema` respetando TV vertical vs Móvil.
- Actualizar `docs/plan-unificacion/STATUS.md`.
