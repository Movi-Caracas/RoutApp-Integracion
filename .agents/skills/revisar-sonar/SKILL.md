---
name: revisar-sonar
description: Consultar el Quality Gate e issues de SonarCloud para Movi-Caracas_RoutApp-Integracion y corregirlos.
disable-model-invocation: true
---

Inspecciona y resuelve incidencias de SonarCloud en el repositorio:

1. Usa el servidor MCP `sonarqube` (o CLI `sonar quality-gate status -p Movi-Caracas_RoutApp-Integracion --branch main --format json` y `sonar issue list -p Movi-Caracas_RoutApp-Integracion`) para revisar el Quality Gate e issues abiertos en `main`.
2. Prioriza issues de **Security**, **Reliability** y **New Code** sin introducir cambios innecesarios ni romper funcionalidades protegidas.
3. Aplica correcciones limpias, valida con `node --check`, `npm run build:app`, `npm run verify` y `git diff | sonar analyze secrets --stdin`.
4. Resume los issues corregidos y el estado actualizado del Quality Gate.
