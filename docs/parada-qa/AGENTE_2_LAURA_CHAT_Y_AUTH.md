# Agente 2 — Asistente Laura (Fallback de Texto, Saludo Auth y Posicionamiento)

## 1. Rol y Herramientas
- **Tipo de subagente:** Implementador Frontend React/TypeScript.
- **Pipeline de calidad:** Aplicar `.agents/rules/sambanova-pipeline.md` (LiteLLM + Promptfoo en `.sambanova-eval/`) respetando las 5 métricas de calidad (sin eliminar lógica existente de voz/TTS, manejo de errores en `fetch`, funciones ≤30 líneas, cero dependencias nuevas).

## 2. Propiedad Exclusiva de Archivos
- `apps/routapp/src/modules/parada/components/LauraChat.tsx`
- `apps/routapp/src/modules/parada/App.tsx`

> **No editar** archivos CSS globales (`globals.css`, `rework.css`, `admin.css`), otros componentes de UI ni el gateway.

## 3. Problemas Detectados en QA
1. **Sin entrada de texto en Laura:** Al abrir `Hablar con Laura`, el overlay es exclusivamente de voz (`0` inputs). En navegadores sin micrófono o en pruebas automatizadas, es imposible interactuar con Laura ni disparar `POST /api/chat` desde la UI (aunque `/api/chat` funciona en backend).
2. **Saludo incoherente con sesión iniciada:** El saludo proactivo de Laura pregunta si el usuario quiere iniciar sesión, crear cuenta o entrar como invitado **aun cuando `unifiedUser` ya está autenticado** como `Parada`.
3. **Solapamientos en pantalla:**
   - La tarjeta flotante de Laura se solapa con la tarjeta de evento más a la derecha en `HomeView`.
   - El botón minimizar (`–`) dentro del overlay de Laura se solapa con el botón `Día`/`Noche` del header arriba a la derecha.

## 4. Tareas Específicas
1. **Fallback de texto en `LauraChat.tsx`**:
   - Añadir un formulario compacto de texto (`<input>` + botón `Enviar` + soporte `Enter`) dentro del overlay de Laura, manteniendo intacto el flujo de voz/micrófono.
   - Conectarlo a `POST /api/chat` con `{ surface: 'parada', mensajes: [...] }`, estado de carga y manejo de errores con `try/catch`.
   - Mostrar el historial reciente de mensajes (usuario y respuesta de Laura) de forma legible dentro del diálogo.
2. **Corregir saludo autenticado en `App.tsx` y `LauraChat.tsx`**:
   - Verificar cómo se dispara `totem:laura:welcome` cuando `unifiedUser` existe en `App.tsx` (líneas ~197–206) y cómo lo consume `LauraChat.tsx`.
   - Garantizar que, si el usuario ya está autenticado en RoutApp (`unifiedUser != null`), Laura dé la bienvenida directamente al tótem/usuario y **no** ofrezca iniciar sesión / registrarse / invitado.
3. **Ajustar posicionamiento / `z-index` en `LauraChat.tsx`**:
   - Evitar que el botón minimizar (`–`) colisione con el control `Día`/`Noche` (por ejemplo, reubicar cabecera del overlay o elevar `z-index` con fondo opaco/backdrop).
   - Evitar que la tarjeta flotante tape la última tarjeta del carrusel de eventos en `1280×800`.

## 5. Criterio de Hecho (DoD)
- Abrir `Hablar con Laura` permite escribir `"¿Cómo llego a Chacao?"`, enviar y ver la respuesta real de `POST /api/chat` en pantalla.
- Estando autenticado como `parada@routapp.ve`, Laura no pide iniciar sesión ni crear cuenta.
- Sin solapamiento entre el botón `–` del overlay y el toggle `Día`/`Noche`.
- `npm run build:app` (`tsc --noEmit && vite build`) pasa sin errores.
