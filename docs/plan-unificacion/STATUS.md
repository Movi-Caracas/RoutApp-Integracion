# STATUS — Plan Maestro de Unificación RoutApp

> Actualizar estado por fase: `PENDIENTE` → `EN_CURSO` → `ESPERANDO_PRUEBA_USUARIO` → `LISTO`.

| Fase | Nombre | Brief | Modelo Externo (OpenCode) | Estado | Verificación | Notas |
| :---: | :--- | :--- | :--- | :---: | :--- | :--- |
| **0** | Backend Unificado | [`FASE_0_BACKEND_UNIFICADO.md`](./FASE_0_BACKEND_UNIFICADO.md) | `gemini-pro` / `openrouter-nemotron-550b` / `gemini-flash-lite` | `LISTO` | `node --check`, `build:app`, `verify 25/25 PASS` | Unificadas rutas GeoJSON, GPS, ocupación, auth y Laura AI (`surface`) |
| **1** | GeoJSON & GPS en Paradas | [`FASE_1_GEOJSON_Y_GPS_PARADAS.md`](./FASE_1_GEOJSON_Y_GPS_PARADAS.md) | `gemini-flash-lite` | `LISTO` | `build:app OK, verify 25/25 PASS, S8786 corregido` | Migradas rutas GeoJSON y rastreo GPS a `/parada` vía `shared/geo` |
| **2** | Laura (`PI-INNOVA-Copia`) & Migración | [`FASE_2_LAURA_PI_INNOVA_Y_MIGRACION.md`](./FASE_2_LAURA_PI_INNOVA_Y_MIGRACION.md) | `gemini-flash-lite` | `LISTO` | `build:app OK, verify 25/25 PASS, .tmp-pi-innova eliminada` | Laura restaurada en `/parada`, probada por usuario y migrada a `shared/laura` + `/sistema` |
| **3** | Normalización UI (TV Vertical vs Móvil) | [`FASE_3_NORMALIZACION_UI_TV_MOVIL.md`](./FASE_3_NORMALIZACION_UI_TV_MOVIL.md) | `gemini-flash-lite` + `context7` | `LISTO` | `build:app OK, verify 25/25 PASS` | Design tokens compartidos, `/sistema` normalizado *mobile-first* y `/parada` pulido para TV `9:16` y `1280×800` |
| **4** | QA, SonarQube & Release | [`FASE_4_QA_SONARQUBE_Y_RELEASE.md`](./FASE_4_QA_SONARQUBE_Y_RELEASE.md) | `gemini-flash` + `sonar` CLI | `PENDIENTE` | — | Build, `verify`, Sonar Quality Gate `A`, deploy Railway |

## Checklist Global de Cierre
- [x] Backend unificado corriendo al 100% sin endpoints duplicados ni 404/500
- [x] Todas las rutas GeoJSON de Movi-Caracas operativas en `/parada` con rastreo GPS real
- [x] Laura restaurada al 100% desde `PI-INNOVA-Copia`, probada en celular y migrada a `/sistema`
- [x] UI normalizada (estética Parada, ergonomía TV vertical en `/parada` y mobile-first en `/sistema`)
- [ ] `npm run build:app` y `npm run verify` en verde
- [ ] SonarCloud Quality Gate = PASSED (`A`) y deploy verificado en Railway
