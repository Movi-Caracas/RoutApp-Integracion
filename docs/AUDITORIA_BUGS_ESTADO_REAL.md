# Auditoría Real de Cumplimiento — `Auditoria_Errores_Criticos.md` (`BUG-01`..`BUG-33`)

**Fecha de verificación:** 2026-12-04 · **Repositorio:** `RoutApp-Integracion` (`main` @ `51112fa`) · **Ambiente validado:** código fuente + endpoints vivos en `https://routapp-web-production.up.railway.app` (`/api/ai/health`, `/api/tts`).

> **Conclusión ejecutiva:** Aunque el commit `f520643` aplicó parches sobre las áreas de `BUG-01`..`BUG-33`, la auditoría directa del código y de producción confirma **fallos reales vigentes**, siendo el más grave **Laura en Movilidad (`/sistema`)**, además de traducción real pendiente en `/sistema` y **9 puntos cumplidos solo de forma parcial**.

---

## 1. Fallos Críticos Confirmados (`ROTO`)

### `BUG-11`, `BUG-17`, `BUG-24` — Laura en Movilidad (`/sistema`) no ejecuta acciones y responde genérico
Se confirmaron **5 causas raíz encadenadas** en el módulo Sistema:

1. **Comandos de Laura descartados por condición `&& data`:**
   - En [`apps/routapp/src/shared/laura/useLauraAssistant.ts`](../apps/routapp/src/shared/laura/useLauraAssistant.ts#L18-L29), `detectMobileCommand()` devuelve `{ cmd: "openPay" }`, `{ cmd: "openContratiempos" }`, `{ cmd: "openTerminales" }` y `{ cmd: "openTour" }` **sin propiedad `data`** (`data` es `undefined`).
   - En [`apps/routapp/src/modules/sistema/SistemaApp.jsx`](../apps/routapp/src/modules/sistema/SistemaApp.jsx#L2016-L2034), `VoiceSheet` exige `else if (command === 'openPay' && data)` (e igual para `openContratiempos`, `openTerminales` y `openTour`), por lo que **ninguno de esos 4 comandos hace nada**.
2. **`openTab` y `query` dejan el modal abierto / `voiceQuery` no usa rutas consolidadas:**
   - `openTab` en `VoiceSheet` cambia la pestaña por detrás sin ejecutar `setVoiceOpen(false)`, dejando la ventana de Laura tapando la pantalla.
   - `query` solo llama a `voiceQuery(data)` ([`SistemaApp.jsx`](../apps/routapp/src/modules/sistema/SistemaApp.jsx#L2946-L2955)), que usa el grafo estático pequeño (`parseTrip` / `raptor` con ~30 nodos) en vez de `locateAndGuide` / `fetchNearestRoutes` (280 rutas consolidadas), y tampoco cierra el modal ni navega a `tab='rutas'`.
3. **CSS inexistente en `/sistema` para el componente compartido de Laura:**
   - [`apps/routapp/src/shared/laura/LauraParadaExperience.tsx`](../apps/routapp/src/shared/laura/LauraParadaExperience.tsx#L137-L294) usa clases `.laura-unified-backdrop`, `.laura-unified-stage`, `.laura-unified-hero`, `.laura-unified-chips`, `.laura-unified-text-chat`, `.laura-unified-form` y `.laura-unified-controls`.
   - Ninguno de los CSS cargados por `/sistema` (`tokens.css`, `base.css`, `components.css`) define `.laura-unified-*`, rompiendo el layout/estilo del overlay.
4. **Idioma de Laura desconectado de `SistemaApp`:**
   - [`LauraParadaExperience.tsx`](../apps/routapp/src/shared/laura/LauraParadaExperience.tsx#L47) inicializa `const [lang, setLang] = useState("es")` local y hardcodea `lang: "es-VE"` en `useLauraAssistant.ts` (L92, L126), ignorando el `lang` de `SistemaApp`.
5. **Chips por defecto caen al fallback repetitivo en producción (`Ollama unavailable`):**
   - Sondeo real a `https://routapp-web-production.up.railway.app/api/ai/health`: `{"ok":true,"faq":"fallback","ollama":"unavailable","modelo":"qwen2.5:0.5b"}`.
   - En [`services/gateway/src/parada/chat.js`](../services/gateway/src/parada/chat.js), los chips sugeridos en `LauraParadaExperience.tsx` (`"¿Dónde viene mi autobús?"` y `"Horarios de ruta"`) no tienen intención determinista local, y como Ollama no está disponible en Railway, ambos devuelven siempre el mensaje genérico de `buildContextualFallback` (`BUG-24`). *(Además, al enviar caracteres UTF-8 sin charset o payload malformado en ciertos clientes HTTP, o si `speechSynthesis` no habla en inglés/portugués, empeora la experiencia.)*

### `BUG-20` (mitad Movilidad) — Selector de idioma en App Móvil (`/sistema`) es solo cosmético
- Aunque se agregaron `<select aria-label="Idioma">` en `Header`, `HomeTab` y `ProfileTab` ([`SistemaApp.jsx`](../apps/routapp/src/modules/sistema/SistemaApp.jsx#L867,L1674,L2175)), **`lang` no traduce ningún texto de la interfaz**: solo guarda `localStorage['movi_lang']`, actualiza `document.documentElement.lang` y se incluye como texto en `contextSummary` de Laura.
- El bucle de audio en Parada al cambiar de idioma sí fue corregido en `LauraChat.tsx`.

---

## 2. Cumplimiento Parcial (`PARCIAL`)

| ID | Área | Qué ya está hecho | Qué falta para cumplir al 100% |
| :--- | :--- | :--- | :--- |
| **BUG-02** | Voz masculina / femenina | Parada usa `/api/tts` (`aai-dalia`, verificado `200 audio/wav` en Railway) y `pickFemaleSpeechVoice()` en fallback (`LauraChat.tsx`, `lauraClient.ts`). | En [`SistemaApp.jsx` L440](../apps/routapp/src/modules/sistema/SistemaApp.jsx#L440), la función `speak(text)` (usada por *"Iniciar guía"* y alertas de viaje) sigue usando `window.speechSynthesis` directo sin `pickFemaleSpeechVoice` ni `/api/tts`. |
| **BUG-06** | Comando de tutorial | Resuelto en backend (`chat.js` L124 `responderTutorial`) y en Parada (`Tutorial.tsx` / `LauraChat.tsx`). | Roto en Movilidad (`/sistema`) porque `openTour` en `VoiceSheet` exige `&& data` (ver BUG-17). |
| **BUG-10**, **BUG-23** | Perfil estático (`María`, `F`, `34`) | Usuarios autenticados se hidratan vía `resolveUnifiedAuth` (`SistemaApp.jsx` L2628–2659) y `ProfileTab` tiene formulario de edición (`L2181`). | El estado por defecto sin sesión en `SistemaApp.jsx` (L465, L2675) sigue siendo `DEMO_PAX[0]` (`María González`, `F`, `34`), y el botón *"Guardar cambios"* en `ProfileTab` (L2191) solo modifica estado en memoria (no persiste en `/api/auth/me` ni `localStorage`). |
| **BUG-16** | Ubicación inicial fija | Existen `locateUserGps()`, `customOrigin` y `locateAndGuide()` para mover origen/destino. | `here` arranca fijo en `'pzvzla'` ([`SistemaApp.jsx` L2681](../apps/routapp/src/modules/sistema/SistemaApp.jsx#L2681)) y cuando `locateUserGps()` obtiene coordenadas GPS (`L2700`), no actualiza `here` al nodo más cercano (`nearestNodeKey(lat, lng)`). |
| **BUG-18** | Anuncios sin video visible | `AdOverlay.tsx` detecta `videoBroken` (`videoWidth === 0` / timeout) y cambia a imagen de respaldo (`ads/patrocinado.svg`). | Confirmar en navegador real (Playwright) que `apps/routapp/public/parada/ad-videos/1.mp4..5.mp4` renderizan imagen + audio y no activan `videoBroken` en Chrome/Edge. |
| **BUG-19**, **BUG-32** | "Eventos" -> "Contratiempos" | En `SistemaApp.jsx` el título principal, accesos y `EventsSheet` ya dicen `"Contratiempos"`. | Persiste `"Eventos"` como filtro dentro de `EventsSheet` (`L1248`), `"Simular eventos de la ciudad"` en Conductor (`L2325`), y en Parada (`i18n.ts` L15 `"EVENTOS CERCA DE TI"`, L334, y `LauraChat.tsx` L20–26 placeholders). |
| **BUG-27** | Color de trazo de ruta | Ya no usa `#000000` (en `MapCaracas.tsx` L160 usa `#0073FF` bus, `#f59e0b` auto, `#3b9eff` a pie; en `SistemaApp.jsx` usa color de ruta). | El color de trazo en `MapCaracas.tsx` no distingue dinámicamente tema claro vs oscuro. |
| **BUG-31** | Branding `RutApp` vs `routApp` | La UI visible se unificó casi por completo a **`RoutApp`**. | Quedan menciones textuales `"Movi-Caracas"` en respuestas de Laura (`chat.js` L188, L262, L267) y nombres de archivo heredados `RutApp-Large.png` / `RutApp-Icon.png`. |

---

## 3. Cumplimiento Confirmado en Código (`CUMPLIDO`)

| ID | Área | Evidencia principal en código |
| :--- | :--- | :--- |
| **BUG-01** | Escaneo fácil / Login QR | `LockScreen.tsx`, `LoginPage.tsx`, `routes/auth.js` y `kioskAuth.js` validan sesión y permiten escaneo QR/facial sin forzar silenciosamente invitado ante error recuperable. |
| **BUG-03** | Duplicación de marcador en Chacao | `apps/routapp/src/modules/parada/App.tsx` (L486–494) deduplica lugares por `id` / `name|lat|lng` y limpia estado previo (`placesMarcados`, `placeMarcado`). |
| **BUG-04** | Ruta hardcoded hacia Plaza Chacao | `DestinationView.tsx` calcula dinámicamente con `fetchNearestRoutes(destination.lat, destination.lng, originLat, originLng)` y respeta `desdeId`. |
| **BUG-05** | Rutas inexistentes hacia comercios | `App.tsx` (`d.type === 'place'`) fija `placeMarcado` y `DestinationView.tsx` traza ruta a ese punto incluso si no es terminal principal. |
| **BUG-07** | Desfase de rastreo / coordenadas | `MapCaracas.tsx` y `SistemaApp.jsx` normalizan `[lat, lng]` vs GeoJSON `[lng, lat]` con `geojsonToLatLngLines`. |
| **BUG-08** | Selector de idioma en Parada (PC) | `Header.tsx` (L55) y `AppToolbar.tsx` (`LanguageWheel`) exponen el selector de 7 idiomas. |
| **BUG-09** | Bucle infinito / texto ruso | `LauraChat.tsx` (L23) y `i18n.ts` tienen texto ruso UTF-8 válido y control de corte/reproducción TTS. |
| **BUG-12** | Flujo de pantalla de ingreso Tótem | `LockScreen.tsx` integra correctamente modos de acceso sin bucles de redirección. |
| **BUG-13** | Eliminación de opción "Docente" | 0 ocurrencias activas de `"Docente"` en `apps/routapp/src/`. |
| **BUG-14** | Monto personalizado en Emisor/Recarga | `SistemaApp.jsx` (L2062) incluye `<input type="number" min="100" max="500000" ...>` junto a montos sugeridos y desglose en Bs/USD. |
| **BUG-15** | Saldo de billetera al generar QR | `SistemaApp.jsx` (`genToken`, L2839) descuenta el pasaje al emitir QR prepaid y reembolsa automáticamente si expira a los 30s (`L2770`). |
| **BUG-21** | Terminales con especificaciones y rutas | `SistemaApp.jsx` (`TerminalSheet`, L1262–1305) muestra ubicación, municipio, rutas conectadas, horario operativo y botones *"Ir hacia este terminal"* / *"Salir desde aquí"*. |
| **BUG-22** | Sección de Clima con gráficos | `SistemaApp.jsx` (`WeatherCard`, L1187–1215) incluye gráfico SVG horario (`polyline` + nodos), íconos dinámicos, probabilidad de lluvia y fuente Open-Meteo. |
| **BUG-25** | Dinamismo y filtros en Líneas y Metro | `SistemaApp.jsx` (`RoutesTab`, L1845–1930) incluye pestañas, filtro por operadora (`Metrobús`, `Urbana`, `Suburbana`), buscador por parada/parroquia y paginación. |
| **BUG-26** | Buscador "¿A dónde quieres ir hoy?" | `CommandPalette.tsx` y `GlobalSearchBar` usan `activeIdx`, navegación por teclado y selección del ítem exacto (`resultados[activeIdx] || resultados[0]`). |
| **BUG-28** | Modo minimalista inicial del mapa | `MapCaracas.tsx` (L92) inicializa `modoMinimalista = true` ocultando POIs/capas hasta activar filtros o ruta. |
| **BUG-29** | Cámara en Parada | `LockScreen.tsx` gestiona `getUserMedia`, stream `videoRef` y limpieza en desmontaje. |
| **BUG-30** | Cámara integrada en App Móvil | Existe [`CameraQrScanner.jsx`](../apps/routapp/src/modules/sistema/components/CameraQrScanner.jsx) conectado en `PaySheet` (`L1995-1996`) y validador conductor. |
| **BUG-33** | Diseño responsive en App Móvil | `components.css` y `base.css` tienen `overflow-x: hidden`, `@media` para `380px`/`480px`/`640px`/`1000px`, `flex-wrap` y `.tbl` scrollable. |

---

## 4. Orden Recomendado para Corregirlo en Codex (P0 -> P1 -> P2)

1. **P0 — Hacer funcional a Laura en Movilidad (`/sistema`) [`BUG-11`, `BUG-17`, `BUG-24`, `BUG-06`]:**
   - En `SistemaApp.jsx` (`VoiceSheet`): quitar el requisito `&& data` para `openPay`, `openContratiempos`, `openTerminales`, `openTour`; cerrar `VoiceSheet` (`setVoiceOpen(false)`) en `openTab` y `query`; conectar `query` con `locateAndGuide` o buscador consolidado cuando no coincida con un nodo fijo.
   - Añadir los estilos `.laura-unified-*` en `apps/routapp/src/modules/sistema/styles/components.css` (o importar un stylesheet compartido) para que el modal de Laura se vea correctamente en `/sistema`.
   - Pasar el `lang` de `SistemaApp` a `LauraParadaExperience` -> `useLauraAssistant` -> `speakLauraText`.
   - En `services/gateway/src/parada/chat.js`: añadir intenciones deterministas reales para consultas frecuentes (incluyendo los chips `"¿Dónde viene mi autobús?"` usando datos de GPS en vivo si llegan en contexto o explicando cómo verlo en *Rutas/GPS en vivo*, y `"Horarios de ruta"` / Metro + horario típico 05:30–23:00), de modo que no dependa de Ollama en Railway.
2. **P1 — Idioma real en `/sistema` y voz femenina consistente [`BUG-20`, `BUG-02`]:**
   - Conectar `lang` en `SistemaApp.jsx` a un diccionario i18n mínimo (ES/EN/PT/ZH/RU/FA/TR) para pestañas, headers, navegación inferior y subtítulos principales.
   - Reemplazar `speak()` en `SistemaApp.jsx` (L440) por `speakLauraText()` o `pickFemaleSpeechVoice()`.
3. **P2 — Limpieza final de paridad [`BUG-10`, `BUG-16`, `BUG-19`, `BUG-23`, `BUG-27`, `BUG-31`, `BUG-32`]:**
   - Actualizar `here` con `nearestNodeKey` al resolver GPS en `locateUserGps()`.
   - Persistir cambios de `ProfileTab` en `localStorage` / backend según sesión.
   - Unificar `"Eventos"` -> `"Contratiempos"` en `EventsSheet` (L1248), simulador conductor (L2325) e `i18n.ts` de Parada (`EVENTOS CERCA DE TI` -> `CONTRATIEMPOS CERCA DE TI`), y limpiar menciones `"Movi-Caracas"` en `chat.js`.
   - Verificar `AdOverlay` + `/parada` + `/sistema` en navegador real usando el MCP `playwright`.
