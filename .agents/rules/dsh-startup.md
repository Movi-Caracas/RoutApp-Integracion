---
trigger: always_on
description: Arranque obligatorio del proxy LiteLLM y DeepSeek Harness antes de delegar tareas o ejecutar evaluaciones.
---

# Arranque del Ecosistema Local (LiteLLM + DeepSeek Harness + MCPs)

Antes de delegar tareas o ejecutar evaluaciones con **promptfoo**, verifica que el proxy local de LiteLLM esté activo (`DSH_HOME=./.dsh`):

1. **Verificar estado:** Comprueba `http://localhost:4000/health/liveliness`.
2. **Si no responde:**
   - Para sesión interactiva con DeepSeek Harness y MCPs (perfil `web`):
     ```powershell
     .\start-dsh.ps1
     ```
   - Para perfil DeepSeek directo sin LiteLLM:
     ```powershell
     .\start-dsh.ps1 -Profile deepseek -NoLiteLLM
     ```
   - Para levantar solo el proxy en segundo plano (por ejemplo, antes de `promptfoo`):
     ```powershell
     litellm --config .sambanova-eval/litellm_config.yaml --port 4000
     ```
     *(Nota: en Windows tarda ~30–35s en cargar los módulos de Python antes de responder en el puerto `4000`).*

## Política Estricta de Cero Gasto Directo y Cascada ante Cuota

1. **Prohibición absoluta de uso directo:** bajo ninguna circunstancia ejecutes ediciones de código, generaciones ni exploraciones extensas directamente con tokens del agente principal cuando puedan delegarse a **DeepSeek Harness + LiteLLM** o a subagentes ligeros (`flash_lite`).
2. **Ante error de cuota (`429`) o indisponibilidad (`404`/`503`) en una API externa:**
   - **Paso 1 (Re-prueba):** realiza primero una prueba breve para verificar si el límite de la API ya se restableció.
   - **Paso 2 (Cascada total):** si sigue bloqueada o falla, prueba secuencialmente **todos** los modelos configurados en `.sambanova-eval/litellm_config.yaml` y los proveedores disponibles en DeepSeek Harness hasta agotar la lista (ver skill `delegar-dsh`).
3. **Alerta y detención obligatoria:** si tras agotar toda la cascada ningún modelo externo responde, **detente de inmediato** y lanza una alerta al usuario solicitando:
   - añadir una nueva API/clave gratuita en `.env` / `.dsh/.credentials.yaml`, **o**
   - confirmación explícita del usuario antes de gastar tokens del agente principal.
