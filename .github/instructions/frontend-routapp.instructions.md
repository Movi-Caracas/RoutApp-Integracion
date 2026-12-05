---
applyTo: "apps/routapp/**"
description: "Reglas de frontend Vite/React, módulo Sistema, Parada y servidor apps/routapp/server.mjs."
---

# Reglas para `apps/routapp`

- **Módulo Sistema activo:** edita `apps/routapp/src/modules/sistema/SistemaApp.jsx` (y sus scripts asociados bajo `public/sistema/js/*.js` cuando aplique). **No** edites `public/sistema/js/app.jsx` pensando que es la vista principal cargada por Vite (`index.tsx` importa `SistemaApp.jsx`).
- **Contexto `useApp()`:** al modificar componentes en `SistemaApp.jsx`, desestructura explícitamente todas las variables usadas en el scope (por ejemplo `lang`, `setLang`, `user`, etc.) para evitar errores `ReferenceError` en producción.
- **Servidor web (`apps/routapp/server.mjs`):** conserva el hardening HTTP/404 y la cabecera `Permissions-Policy: camera=(self), microphone=(self), geolocation=(self), payment=()`.
- **Verificación obligatoria:** después de cualquier cambio en `apps/routapp/**`, ejecuta `npm run build:app` (y `node --check apps/routapp/server.mjs` si tocas el servidor).
