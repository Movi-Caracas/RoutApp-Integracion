---
trigger: always_on
description: Arranque obligatorio del proxy LiteLLM y OpenCode antes de delegar tareas o ejecutar evaluaciones.
---

# Arranque del Ecosistema Local (LiteLLM + OpenCode + MCPs)

Antes de delegar tareas a **OpenCode** o ejecutar evaluaciones con **promptfoo**, verifica que el proxy local de LiteLLM esté activo:

1. **Verificar estado:** Comprueba `http://localhost:4000/health/liveliness`.
2. **Si no responde:**
   - Para sesión interactiva con OpenCode y MCPs (`context7`, `supabase`, `playwright`), ejecuta:
     ```powershell
     .\start-opencode.ps1
     ```
   - Para levantar solo el proxy en segundo plano (por ejemplo, antes de `promptfoo`), ejecuta:
     ```powershell
     litellm --config .sambanova-eval/litellm_config.yaml --port 4000
     ```
     *(Nota: en Windows tarda ~30–35s en cargar los módulos de Python antes de responder en el puerto `4000`).*
