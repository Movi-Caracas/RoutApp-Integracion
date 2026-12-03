# Checklist Bloque 2 — Estética de Parada en `/sistema` + App Nativa Real (Sin Vista Previa ni Demos)

> **Objetivo:** Que `/sistema` adopte el fondo, colores, transparencias y limpieza de `/parada`, y se comporte 100% como la **app nativa de producción** (eliminando la vista previa de teléfono, simulaciones, relojes demo y cuentas de prueba).

## Tareas Técnicas

- [x] **2.1 Eliminar por completo la vista previa, marcos falsos y herramientas de demo en `SistemaApp.jsx`:**
  - [x] Eliminar la vista `split` (`phone-col`, `kit-col`, `DemoSteps`), el selector de vista de prueba (`Panel Web` / `Split`) y la vista previa lateral de pasajero (`view === 'pasajero'`), dejando cabecera nativa `Movilidad` / `Conductor`. *(Estilos/helpers residuales de marco móvil y `RoleSwitch` se limpian en Bloque 3/5).*
  - [x] Eliminar `ClockControl` (`SimClock` de barra superior), `SectionHint` (ahora retorna `null`), y sección `sub === 'demo'` en `ProfileTab`. *(Nota: limpieza de simuladores de flota `stepBuses`/`randomIncident`/`simulateMetroInc` y helpers internos `DEMO_PAX`/`DEMO_DRIVER`/`Login` continúa en Bloque 3 junto al módulo Conductor).*
- [x] **2.2 Adoptar la estética exacta de `/parada` en `/sistema`:**
  - [x] Montar el fondo del Ávila (`/parada/assets/avila.webp`) y `AmbientBackground` (`apps/routapp/src/modules/parada/components/AmbientBackground.tsx`) en `.routapp-sistema` con tema oscuro naval + glassmorphism por defecto.
  - [x] Reemplazar los estilos opacos/planos de tarjetas, modales, header y navegación inferior en `apps/routapp/src/modules/sistema/styles/` (`tokens.css`, `base.css`, `components.css`) por glassmorphism (`backdrop-filter: blur(18px)`, variables de Parada, tipografía `Space Grotesk` + `Inter`).
- [x] **2.3 Ajustes de datos reales y correcciones de Laura en `/sistema`:**
  - [x] Corregir lectura de backend en `lauraClient.ts` (`data.respuesta || data.reply || ...`), tamaño de chips en `laura.css` (`0.85rem`, `min-height: 38px`) y añadir `<form className="laura-unified-form">` con entrada de texto y envío en `LauraParadaExperience.tsx`.
  - [x] Conectar tasa BCV real (`/api/dolar/oficial`) en `Header` de `SistemaApp.jsx`.

## Verificación del Bloque 2
- [x] `npm run build:app` en verde (`exit code 0`, `2818 modules`, `14.54s`).
- [x] `npm run verify` en verde (`25/25 pruebas aprobadas`).
- [x] `sonar analyze` sin secretos en todos los archivos tocados (`✅ No secrets found`).
