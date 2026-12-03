# Fase 1 — Migración de Rutas GeoJSON y Rastreo GPS a Paradas

## 1. Ejecución
- **Agente:** Externo vía **OpenCode** (`http://localhost:4000`, modelo `gemini-flash`).
- **MCPs de apoyo:** `context7` (Leaflet / React docs).
- **Dependencia:** Fase 0 marcada `LISTO`.

## 2. Archivos en Alcance
- `apps/routapp/src/shared/geo/` *(nuevo módulo compartido)*
- `apps/routapp/src/modules/sistema/hooks/useLiveGps.js`
- `apps/routapp/src/modules/sistema/SistemaApp.jsx` *(solo conexión al hook compartido)*
- `apps/routapp/src/modules/parada/components/MapCaracas.tsx`
- `apps/routapp/src/modules/parada/components/DestinationView.tsx`
- `apps/routapp/src/modules/parada/data/destinations.ts`
- `apps/routapp/src/modules/parada/lib/map.ts`

## 3. Tareas Obligatorias
1. **Módulo Geo compartido (`apps/routapp/src/shared/geo/`):**
   - Extraer la lógica de carga de rutas GeoJSON consolidadas, búsqueda de paradas/destinos, cálculo de tramo a pie + bus y rastreo en vivo de unidades (`useLiveGps.js`) para que ambos módulos la consuman sin duplicar código.
   - Corregir el issue SonarQube `javascript:S8786` en `useLiveGps.js` línea 11 (simplificar regex sin backtracking).
2. **Migración completa a `/parada`:**
   - Conectar el buscador de `/parada` y `MapCaracas.tsx` al catálogo completo GeoJSON de Movi-Caracas (todas las rutas y paradas).
   - Al buscar o seleccionar un destino en `/parada`, usar el **mismo sistema de rastreo de unidades y trazado en mapa** que Movi-Caracas, tomando como origen la ubicación fija del tótem (`kiosk_id`).
3. **Ajustes visuales en `MapCaracas.tsx`:**
   - Resolver el solapamiento del badge `CHACAO` con `"TÚ ESTÁS AQUÍ"` y asegurar contraste AA en los botones de modo (`Bus` / `Caminando`).

## 4. Criterio de Hecho (DoD)
- `npm run build:app` pasa con exit code `0`.
- En `/parada`, buscar cualquier destino de Movi-Caracas traza la ruta GeoJSON real y muestra unidades rastreadas en el mapa.
- Actualizar `docs/plan-unificacion/STATUS.md`.
