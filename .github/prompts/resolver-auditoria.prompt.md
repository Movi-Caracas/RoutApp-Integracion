---
mode: 'agent'
description: 'Leer docs/AUDITORIA_BUGS_ESTADO_REAL.md y resolver por prioridad (P0 -> P1 -> P2) los bugs pendientes en RoutApp.'
---

Inspecciona [`docs/AUDITORIA_BUGS_ESTADO_REAL.md`](../../docs/AUDITORIA_BUGS_ESTADO_REAL.md) y resuelve los hallazgos pendientes de `BUG-01`..`BUG-33` de forma ordenada:

1. Empieza por el bloque **P0** (**Laura en Movilidad `/sistema`**: comandos sin `data` descartados en `VoiceSheet`, cierre del modal y ruteo en `openTab`/`query`, estilos `.laura-unified-*`, sincronización de `lang` y respuestas deterministas en `services/gateway/src/parada/chat.js`).
2. Continúa con **P1** (traducción real de `lang` en `SistemaApp.jsx` y voz femenina/`/api/tts` en `speak()`).
3. Finaliza con **P2** (`here` inicial tras GPS, persistencia de perfil, residuos `"Eventos"` -> `"Contratiempos"` y limpieza en `chat.js` + verificación visual con `playwright`).
4. Respeta siempre las zonas protegidas de `.github/copilot-instructions.md`. Si necesitas ahorrar cuota de Copilot en ediciones grandes o repetitivas, usa `/delegar-opencode`.
5. Al cerrar cada bloque, ejecuta `/verificar-y-desplegar`.
