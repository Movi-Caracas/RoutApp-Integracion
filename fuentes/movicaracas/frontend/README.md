# RutApp

**RutApp** es la interfaz de sistema y operaciones de RutApp. Incluye las vistas de pasajero, conductor, panel y demostración simultánea (split) en una aplicación web estática basada en React 18 (UMD), Babel standalone y Leaflet.

## Relación con RutApp

RutApp integra el sistema de transporte y la experiencia de tótem inteligente de parada.

- **RutApp** (`apps/sistema/`): interfaz de sistema/operaciones para pasajeros y conductores.
- **RutApp Parada**: interfaz orientada al tótem/parada inteligente.

## Estructura

- `index.html`: punto de entrada de la aplicación.
- `assets/css/`: tokens, base y componentes.
- `assets/js/app.jsx`: aplicación React principal.
- `assets/js/ui.js`: utilidades visuales y ganchos DOM.
- `assets/js/rutapp-data.js`: datos geoespaciales embebidos.
- `assets/js/legacy-modules/`: módulos legacy integrados (auth, api, telemetry, occupancy, qr-validation, route-planner, voice, ai-assist).
- `assets/img/`: logos y recursos gráficos (incluye `RutApp-Large.png` y `RutApp-Icon.png`).

## Cómo ejecutar

Desde este directorio:

```bash
npx serve .
```

Luego abre la URL que indique `serve` (normalmente `http://localhost:3000`).

> También puedes usar cualquier servidor estático equivalente; la app no requiere build.

## Notas

- La interfaz mantiene la funcionalidad legacy, con branding de RutApp y paleta PI-INNOVA (navy `#031844`, azul `#0073FF`, azul claro `#3B9EFF`).
- Acceso seguro con reconocimiento facial (cámara vía `getUserMedia`, simulado/integrable) y código TOTP, además del acceso por correo/cédula.
- Asistente de voz "Laura" con Web Speech API y respuesta hablada; admite un backend generativo opcional en `window.RUTAPP_ASSISTANT_URL`.
- Los logos de marca se encuentran en `assets/img/` y los originales en `../../assets/brand/`.
