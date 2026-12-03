# Agente 3 — UI Parada: Logos, Contraste, Mapa, Carrusel y Accesibilidad

## 1. Rol y Herramientas
- **Tipo de subagente:** Implementador Frontend UI/CSS/A11y.
- **Pipeline de calidad:** Aplicar `.agents/rules/sambanova-pipeline.md` donde se refactorice código TSX, manteniendo 0 dependencias nuevas.

## 2. Propiedad Exclusiva de Archivos
- `apps/routapp/src/modules/parada/styles/globals.css`
- `apps/routapp/src/modules/parada/styles/rework.css`
- `apps/routapp/src/modules/parada/admin/admin.css`
- `apps/routapp/src/modules/parada/admin/components/Login.tsx`
- `apps/routapp/src/modules/parada/components/Header.tsx`
- `apps/routapp/src/modules/parada/components/DestinationView.tsx`
- `apps/routapp/src/modules/parada/components/EventsCarousel.tsx`
- `apps/routapp/src/modules/parada/components/InfoModal.tsx`
- `apps/routapp/src/modules/parada/components/AccessibilityPanel.tsx`

> **No editar** `LauraChat.tsx`, `App.tsx`, ni `services/gateway/`.

## 3. Problemas Visuales y UX Detectados en QA
1. **Logos en blanco (invisibles):**
   - En `/parada`, el logo central (`/parada/assets/RutApp-Large.png`) aparece como una caja blanca vacía (probable imagen blanca sobre fondo blanco o ruta incorrecta frente a `/brand/RutApp-Large.png`).
   - En `/parada/admin` (`Login.tsx` + `admin.css`), los dos contenedores de logo (`RutApp-Large.png` y `mincyt.webp`) se ven como píldoras blancas vacías y el subtítulo dice `RUTAPP PARADA` (revisar coherencia de marca con `RoutApp Parada`).
2. **Bajo contraste (WCAG):**
   - Header de `/parada`: clima (izquierda) y hora local (derecha) usan texto oscuro sobre fondo azul oscuro.
   - `DestinationView`: botón activo `Caminando` usa texto oscuro sobre fondo azul marino oscuro.
3. **Solapamientos y truncamiento:**
   - En el mapa de `DestinationView`, el badge `CHACAO` se solapa con `"TÚ ESTÁS AQUÍ"` / `Plaza Altamira`.
   - En las tarjetas de destino, `PLAZA VENEZUELA` se trunca a `PLAZA VENEZU...`.
4. **Interacción y Accesibilidad:**
   - `EventsCarousel.tsx`: el auto-avance continuo mueve tarjetas justo al hacer clic; pausar auto-avance en `onMouseEnter` / `onFocus`.
   - `AccessibilityPanel.tsx`: en `1280×800`, los botones inferiores (`Restablecer`, `Listo`) quedan fuera del viewport; hacer el cuerpo scrolleable con footer sticky/fijo visible.
   - `InfoModal.tsx` (modal de eventos): agregar `role="dialog"`, `aria-modal="true"` y `aria-label="Cerrar"` en el botón `×`.

## 4. Criterio de Hecho (DoD)
- Todos los logos en `/parada` y `/parada/admin` cargan (`naturalWidth > 0`) y tienen contraste visible.
- Textos del header y botón activo `Caminando` legibles en ambos temas (`Día` y `Noche`).
- `PLAZA VENEZUELA` se lee completo sin truncarse de forma fea.
- En `1280×800`, los botones `Restablecer` y `Listo` del panel de accesibilidad son visibles sin scroll de página.
- `npm run build:app` pasa sin errores.
