# Agente 4 — QA Automatizado, Navegador (`browser`) y Verificación Railway

## 1. Rol y Herramientas
- **Dependencia:** Ejecutar **después** de que los Agentes 1, 2 y 3 hayan terminado sus cambios.
- **Subagente requerido:** `browser` (modelo `flash`) para verificación visual y funcional en `http://127.0.0.1:5173`.
- **MCP requerido:** `railway_mcp` (cargar skill `use-railway`) para revisar estado de servicios, variables de entorno y logs/deploy si el usuario solicita desplegar.

## 2. Propiedad Exclusiva de Archivos
- `scripts/verify_integration.mjs`

## 3. Tareas Específicas
1. **Ampliar `scripts/verify_integration.mjs`**:
   - Añadir prueba **7**: `POST /api/admin/login` (sin TOTP cuando no hay secreto configurado) → `200 OK` + token, seguido de `GET /api/admin/analitica` y `GET /api/admin/users` con `Authorization: Bearer <token>` → `200 OK`, y validar `401` sin token.
2. **Validación de compilación y backend**:
   - Ejecutar `npm run build:app` (`tsc --noEmit && vite build`).
   - Reiniciar el gateway si hubo cambios en `services/gateway` y ejecutar `npm run verify` (debe pasar 7/7).
3. **QA Visual en Navegador (delegar a subagente `browser`)**:
   - Login como `parada@routapp.ve` / `Parada2026!` → `/parada`.
   - Verificar contraste del header (clima y reloj), visibilidad de logos, y tarjeta `PLAZA VENEZUELA`.
   - Abrir `Hablar con Laura`: comprobar que NO pide iniciar sesión, escribir `"¿Cómo llego a Chacao?"` en el input de texto, enviar y confirmar respuesta de `/api/chat` visible.
   - Entrar a `CHACAO`: confirmar contraste del botón `Caminando` y ausencia de solapamiento en el mapa.
   - Abrir `Accesibilidad`: confirmar que `Restablecer` y `Listo` son visibles en `1280×800`.
   - Navegar a `/parada/admin`: confirmar logos visibles, iniciar sesión con `analista` / `analista1` (TOTP vacío) y verificar que carga el dashboard de analítica sin errores de consola ni `4xx`/`5xx`.
4. **Verificación Railway (`railway_mcp`)**:
   - Consultar estado del proyecto/servicios con `list-projects` / `environment-status` / `list-variables` (sin exponer secretos) para comprobar si `TOTEM_ADMIN_USER` y `TOTEM_ADMIN_PASSWORD` deben configurarse antes del próximo deploy.
   - **No** desplegar a producción sin confirmación explícita del usuario.

## 4. Criterio de Hecho (DoD)
- `npm run build:app` → exit code `0`.
- `npm run verify` → 7/7 `[PASS]`.
- Subagente `browser` reporta 0 errores de consola, 0 HTTP 4xx/5xx y todos los puntos visuales/funcionales resueltos.
- Reporte final con estado de Railway listo para deploy.
