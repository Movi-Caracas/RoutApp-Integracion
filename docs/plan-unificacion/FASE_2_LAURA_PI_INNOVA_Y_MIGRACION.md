# Fase 2 — Arqueología Total de Laura (`PI-INNOVA-Copia`) y Migración a Movi-Caracas

## 1. Ejecución
- **Agente:** Externo vía **OpenCode** (`http://localhost:4000`, modelo `openrouter-nemotron-550b` o `gemini-pro`).
- **MCPs de apoyo:** `context7` (Web Speech API, React hooks, audio/TTS).
- **Dependencia:** Fase 0 marcada `LISTO`.

## 2. Fuentes a Investigar Exhaustivamente
1. **Repositorio original de referencia:** `https://github.com/PIINNOVA/RutApp/tree/master/copias/PI-INNOVA-Copia`
   - Clonar temporalmente en una carpeta ignorada (ej. `.tmp-pi-innova/`) para comparar línea por línea y borrar al finalizar.
2. **Copia local:** `fuentes/pi-innova/`
3. **Implementación actual:**
   - `apps/routapp/src/modules/parada/components/LauraChat.tsx`
   - `apps/routapp/src/modules/parada/components/AiFluidBlob.tsx`
   - `apps/routapp/src/modules/parada/lib/tts.ts`
   - `apps/routapp/src/modules/parada/lib/ollama.ts`
   - `apps/routapp/src/modules/parada/lib/uiVoiceCatalog.ts`
   - `services/gateway/src/parada/chat.js`

## 3. Tareas Obligatorias
### Parte A — Auditoría y Rescate al 100% en `/parada`
1. Hacer un **diff funcional completo** entre `PI-INNOVA-Copia` y el código actual:
   - Reconocimiento de voz (STT / `SpeechRecognition`), activación, permisos y reintentos.
   - Síntesis de voz (TTS), selección de voz en español, cola de audio y cancelación.
   - Comandos de voz sobre la UI (`uiVoiceCatalog.ts`), apertura de destinos/eventos/accesibilidad por voz.
   - Estados visuales (`AiFluidBlob`, transcripción en vivo, quick replies) y fallback de texto (`POST /api/chat`).
2. Restaurar en `/parada` **todas** las funcionalidades que operaban al 100% en `PI-INNOVA-Copia`, integradas limpiamente con el backend unificado (sin romper el login unificado ni el fallback de texto).
3. **CHECKPOINT OBLIGATORIO:** Marcar `ESPERANDO_PRUEBA_USUARIO` en `STATUS.md` y pedir al usuario que pruebe Laura (en navegador y/o celular) antes de migrar a Movi-Caracas.

### Parte B — Migración a Movi-Caracas (`/sistema`)
4. Una vez confirmada por el usuario, extraer el motor de Laura a **`apps/routapp/src/shared/laura/`** (hook de voz/TTS/chat + controlador de acciones).
5. Integrar Laura en **`apps/routapp/src/modules/sistema/SistemaApp.jsx`** con una UI **mobile-first** (botón flotante accesible con el pulgar + sheet inferior con voz y texto, consciente de las rutas y GPS del usuario).

## 4. Criterio de Hecho (DoD)
- Todas las funcionalidades originales de `PI-INNOVA-Copia` restauradas y documentadas.
- Prueba del usuario aprobada en `/parada`.
- Laura operativa en `/sistema` (móvil) con voz + texto + contexto de rutas.
- `npm run build:app` en verde y `.tmp-pi-innova/` eliminada.
- Actualizar `docs/plan-unificacion/STATUS.md`.
