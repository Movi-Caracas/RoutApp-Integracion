---
name: verificar-y-desplegar
description: Ejecutar verificación local completa, escaneo de secretos, push a main y validar SonarCloud + Railway.
disable-model-invocation: true
---

Ejecuta el checklist completo de verificación y despliegue para **RutApp** (`RoutApp-Integracion`):

1. Verifica sintaxis con `node --check` en los archivos `.js`/`.mjs` modificados.
2. Ejecuta `npm run build:app`.
3. Ejecuta `npm run verify`. Si el puerto `8000` está ocupado en local, usa puerto aislado:
   `$env:PORT='8099'; $env:ROUTAPP_GATEWAY_URL='http://127.0.0.1:8099'; npm run verify`
4. Escanea secretos en el diff antes de confirmar commit/push:
   `git diff | sonar analyze secrets --stdin`
   Si aparece algún hallazgo, **detente** y reporta al usuario sin hacer push.
5. Si todo pasa y el usuario autoriza/solicitó despliegue, haz `git push origin main`.
6. Confirma via MCP `sonarqube` (o `sonar quality-gate status -p Movi-Caracas_RoutApp-Integracion --branch main --format json`) que el Quality Gate de `Movi-Caracas_RoutApp-Integracion` (`main`) esté en `OK`.
7. Confirma via MCP `railway` en el proyecto `lucid-ambition` (ambiente `production`) que los servicios `rutapp-web` y `rutapp-gateway` queden en estado `SUCCESS`.
