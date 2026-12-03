# Fase 4 — Verificación Integral, SonarQube Quality Gate y Release

## 1. Ejecución
- **Agente:** Externo vía **OpenCode** (`http://localhost:4000`, modelo `gemini-flash`) + CLI local (`npm`, `sonar`).
- **MCPs de apoyo:** `railway_mcp` (solo lectura/verificación; no desplegar sin confirmación).
- **Dependencia:** Fase 3 marcada `LISTO`.

## 2. Tareas Obligatorias
1. **Compilación y E2E:**
   - Ejecutar `npm run build:app` (`tsc --noEmit && vite build`) → exit code `0`.
   - Ejecutar `npm run verify` contra el gateway local actualizado → 100% PASS.
2. **Auditoría SonarQube antes de push:**
   - Ejecutar `sonar list issues -p Movi-Caracas_RoutApp-Integracion` y `sonar quality-gate -p Movi-Caracas_RoutApp-Integracion`.
   - Corregir **todos** los issues de `RELIABILITY` (Bugs) y `SECURITY` en código nuevo (y los `S8786` en archivos tocados) para asegurar **Quality Gate = PASSED (`A`)**.
3. **Checklist de prueba manual del usuario (Opera GX + Celular):**
   - [ ] Login `parada@routapp.ve` → `/parada` (vista TV vertical): búsqueda GeoJSON, rastreo GPS en mapa, Laura voz + texto, `/parada/admin` con `RutApp`.
   - [ ] Login `pasajero@routapp.ve` → `/sistema` (vista móvil): UI normalizada, mapa/rutas/GPS, Laura móvil voz + texto.
4. **Release:**
   - Verificar `git status --short` (confirmar que `.env`, `.sambanova-eval/` y temporales NO están tracked).
   - Commit y Push desde **GitHub Desktop**.
   - Confirmar SonarCloud Quality Gate en verde y deploy automático exitoso en Railway (`routapp-web` y `routapp-gateway`).

## 3. Criterio de Hecho (DoD)
- Build + Verify + SonarCloud Quality Gate `A` + Deploy Railway en verde.
- Actualizar `docs/plan-unificacion/STATUS.md` con todos los checks cerrados.
