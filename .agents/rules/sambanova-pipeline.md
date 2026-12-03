---
description: Orquestación y evaluación de múltiples instancias gratuitas de SambaNova para arreglos de código según métricas estrictas.
---

# Flujo de Arreglo y Evaluación con SambaNova

Cuando te pida arreglar, refactorizar o generar código usando el pipeline de **SambaNova**, sigue obligatoriamente esta arquitectura y reglas:

## 1. Métricas y Reglas de Calidad de Código (Criterios de Aceptación)
Toda solución generada por los modelos debe cumplir con estas métricas antes de aplicarse al proyecto:
- **Formato:** Respuesta estructurada con bloques de código limpios (` ```lenguaje `) y sin texto de relleno innecesario.
- **Integridad:** No eliminar lógica existente, comentarios importantes ni tipos/interfaces previas.
- **Manejo de errores:** Incluir bloques `try/catch` o validaciones de nulos en operaciones críticas o asíncronas.
- **Clean Code:** Funciones con responsabilidad única (máximo 30 líneas por función) y nombres de variables descriptivos.
- **Cero dependencias fantasma:** Solo usar librerías ya declaradas en el `package.json` / `requirements.txt` del proyecto.

## 2. Configuración de Infraestructura Local
Si aún no existen en el proyecto, crea y mantén los siguientes archivos dentro de una carpeta oculta `.sambanova-eval/` (asegúrate de añadir `.sambanova-eval/` y `.env` al `.gitignore`):

### A. `.sambanova-eval/litellm_config.yaml`
Configura 3 instancias gratuitas en paralelo apuntando a SambaNova (`SAMBANOVA_API_KEY` debe estar en `.env` / entorno):
```yaml
model_list:
  - model_name: samba-instancia-1
    litellm_params:
      model: sambanova/gpt-oss-120b
      api_key: os.environ/SAMBANOVA_API_KEY
  - model_name: samba-instancia-2
    litellm_params:
      model: sambanova/gemma-4-31B-it
      api_key: os.environ/SAMBANOVA_API_KEY
  - model_name: samba-instancia-3
    litellm_params:
      model: sambanova/MiniMax-M3.1-Flash
      api_key: os.environ/SAMBANOVA_API_KEY
```

### B. `.sambanova-eval/promptfooconfig.yaml`
Configura la evaluación paralela contra las 3 instancias usando este mismo archivo `.md` como rúbrica:
```yaml
prompts:
  - |
    Eres un desarrollador senior. Arregla el código adjunto cumpliendo ESTRICTAMENTE las métricas de la sección 1 de estas reglas:
    {{reglas}}

    Archivo a corregir:
    {{codigo}}

providers:
  - id: openai:chat:samba-instancia-1
    config:
      apiBaseUrl: http://localhost:4000/v1
      apiKey: sk-no-key-required
  - id: openai:chat:samba-instancia-2
    config:
      apiBaseUrl: http://localhost:4000/v1
      apiKey: sk-no-key-required
  - id: openai:chat:samba-instancia-3
    config:
      apiBaseUrl: http://localhost:4000/v1
      apiKey: sk-no-key-required

tests:
  - vars:
      reglas: file://../.agents/rules/sambanova-pipeline.md
      codigo: file://target_code.txt
    assert:
      - type: contains
        value: "```"
      - type: llm-rubric
        value: "El código propuesto cumple al 100% con las 5 métricas de calidad definidas en {{reglas}} y resuelve el problema sin romper sintaxis."
        provider:
          id: openai:chat:samba-instancia-1
          config:
            apiBaseUrl: http://localhost:4000/v1
            apiKey: sk-no-key-required
```

## 3. Protocolo de Ejecución del Agente (Paso a Paso)
Cada vez que te solicite arreglar un archivo usando SambaNova:
1. **Verificar servidor:** Comprueba si el proxy de LiteLLM responde en `http://localhost:4000/health/liveliness`. Si no está activo, levántalo en segundo plano ejecutando:
   `litellm --config .sambanova-eval/litellm_config.yaml --port 4000`
2. **Preparar entrada (aislada si hay agentes en paralelo):** Copia el contenido del archivo a modificar en `.sambanova-eval/target_code.txt` (o `target_code_<agente>.txt` si corren varios agentes en paralelo) y asegúrate de apuntar `brief` al brief de la tarea actual.
3. **Ejecutar carrera en paralelo:** Corre en la terminal:
   `npx promptfoo@latest eval -c .sambanova-eval/promptfooconfig.yaml -o .sambanova-eval/results.json`
   *(En ejecución multi-agente paralela, evita colisiones usando `-o .sambanova-eval/results_<agente>.json` y `--var brief=file://../<ruta-brief> --var codigo=file://target_code_<agente>.txt`.)*
4. **Seleccionar ganador:** Lee el archivo `results*.json`, filtra las respuestas que aprobaron (`pass: true`) todas las aserciones y elige la solución más limpia y completa. Si alguna instancia falló por límite de cuota gratuita (HTTP 429), descártala y toma la mejor de las restantes.
5. **Aplicar y verificar:** Aplica el código ganador en el archivo original del proyecto, ejecuta los tests o linters locales para confirmar que compila y muéstrame un resumen breve de qué instancia ganó y por qué.
