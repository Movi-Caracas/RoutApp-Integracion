---
name: delegar-opencode
description: Delegar una edición de código acotada a OpenCode + LiteLLM local para ahorrar tokens de Copilot.
disable-model-invocation: true
---

Delega la tarea actual a **OpenCode** usando el proxy local **LiteLLM** (`http://127.0.0.1:4000`), siguiendo `.github/instructions/opencode-sambanova.instructions.md`:

1. Verifica en PowerShell si LiteLLM está activo:
   `curl.exe -s --max-time 3 http://127.0.0.1:4000/health/liveliness`
   Si no responde, inicia en segundo plano:
   `litellm --config .sambanova-eval/litellm_config.yaml --port 4000`
   y espera hasta que responda (tarda ~35 s en Windows).
2. Prepara un prompt acotado indicando exactamente los archivos, líneas (<150 líneas por lectura), criterio de aceptación y sin tocar secretos/Zonas Protegidas.
3. Ejecuta por stdin en PowerShell:
   `$prompt | opencode run --standalone --model sambanova-local/gemini-flash-lite --auto`
   Si devuelve `429` o falla por cuota, reintenta con `sambanova-local/samba-instancia-1` o `opencode/nemotron-3.5-lightning-free`.
4. Inspecciona `git diff` y valida sintaxis/compilación (`node --check` y `npm run build:app`) antes de reportar el resultado.
