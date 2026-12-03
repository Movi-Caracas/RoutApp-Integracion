# Checklist Bloque 1 — Laura Exactamente Igual en `/parada` y `/sistema`

> **Objetivo:** Que al abrir Laura en `/sistema` (Movilidad) se vea, anime y comporte **exactamente igual** que en `/parada` (`AiAuroraBlob`, `laura-stage`, dock flotante, overlay inmersivo, voz + TTS + texto + acciones).

## Tareas Técnicas

- [x] **1.1 Extraer componentes visuales compartidos de Laura a `apps/routapp/src/shared/laura/`:**
  - [x] Compartir `AiAuroraBlob` hacia `apps/routapp/src/shared/laura/index.ts`.
  - [x] Compartir los estilos de la interfaz inmersiva de Laura en `apps/routapp/src/shared/laura/laura.css` (importado en `apps/routapp/src/styles/index.css`).
- [x] **1.2 Unificar la experiencia `LauraParadaExperience` para ambas superficies (`surface: 'parada' | 'sistema'`):**
  - [x] Mismo `AiAuroraBlob` con estados (`listening`/`speaking`/`thinking`/`pulse`), píldora de estado, caption en vivo, chips rápidos, entrada de texto y controles STT/TTS.
- [x] **1.3 Reemplazar `LauraMobileSheet` en `apps/routapp/src/modules/sistema/SistemaApp.jsx`:**
  - [x] Montada `LauraParadaExperience` en `VoiceSheet()` y `AiAuroraBlob` en `AssistantFab()`.

## Verificación del Bloque 1
- [x] `npm run build:app` en verde (`exit code 0`).
- [x] `npm run verify` (`25/25 PASS`).
- [x] `sonar analyze` sin secretos ni issues críticos nuevos.
