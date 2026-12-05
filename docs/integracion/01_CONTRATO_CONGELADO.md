# Contrato Congelado — RutApp (v1.0)

> **TODOS los agentes deben respetar este contrato al pie de la letra.** No cambiar nombres de campos, rutas ni puertos sin actualizar este archivo.

## 1. Identidad y Puertos
- **Marca visible:** `RutApp` (`RutApp Parada` cuando `es_parada=true`, `RutApp Sistema` cuando `es_parada=false`).
- **Logos:** `assets/brand/RutApp-Large.png` y `assets/brand/RutApp-Icon.png`.
- **Paleta base:** Azul `#031844` (primario oscuro), `#0A3D91` (acento), `#2563EB` (interactivo), `#F8FAFC` / `#0B1220` (fondos claro/oscuro).
- **Puertos locales:**
  - Gateway Unificado (Node/Express): `http://127.0.0.1:8000`
  - Frontend Unificado (Vite): `http://127.0.0.1:5173` (proxy `/api` y `/ad-videos` → `http://127.0.0.1:8000`)

---

## 2. Modelo de Usuario y Auth Unificado (`es_parada`)

### Tabla `public.movi_users` (extensión mínima en `008_routapp_es_parada.sql`)
- `es_parada BOOLEAN NOT NULL DEFAULT FALSE`
- `kiosk_id UUID NULL REFERENCES public.kiosks(id) ON DELETE SET NULL`
- `rol` admite `'estudiante' | 'docente' | 'passenger' | 'pasajero' | 'conductor' | 'driver' | 'admin' | 'parada'`

### Objeto JSON `UserPublic`
```json
{
  "id": "uuid",
  "cedula": "string",
  "correo": "string",
  "nombres": "string",
  "apellidos": "string",
  "rol": "pasajero | conductor | admin | parada",
  "es_parada": true,
  "kiosk_id": "uuid | null",
  "kiosk_code": "CCS-CHACAO-01 | null",
  "activo": true
}
```

### Endpoints Auth (`/api/auth/*`)
| Método | Ruta | Body | Respuesta |
|---|---|---|---|
| `POST` | `/api/auth/login` | `{ correo, password }` | `{ ok: true, user: UserPublic, redirect_to: "/parada" \| "/sistema" }` + cookie `HttpOnly` `rutapp_session` |
| `GET` | `/api/auth/me` | Cookie `rutapp_session` | `{ authenticated: boolean, user: UserPublic \| null, redirect_to: "/parada" \| "/sistema" \| "/login" }` |
| `POST` | `/api/auth/register` | `{ cedula, nombres, apellidos, correo, password, rol? }` | `{ ok: true, user: UserPublic, redirect_to: "/sistema" }` (registro público siempre `es_parada: false`) |
| `POST` | `/api/auth/logout` | Cookie `rutapp_session` | `{ ok: true }` |

### Regla de Redirección
- `user.es_parada === true` → `/parada`
- `user.es_parada === false` → `/sistema`
- No autenticado → `/login`

### Cuentas Demo Locales (cuando `RUTAPP_DEMO_AUTH=true` / `ROUTAPP_DEMO_AUTH=true` o sin `SUPABASE_URL`)
| Correo | Password | `rol` | `es_parada` | Destino |
|---|---|---|---|---|
| `parada@rutapp.ve` | `Parada2026!` | `parada` | `true` | `/parada` |
| `pasajero@rutapp.ve` | `RutApp2026!` | `pasajero` | `false` | `/sistema` |
| `conductor@rutapp.ve` | `RutApp2026!` | `conductor` | `false` | `/sistema` |
| `admin@rutapp.ve` | `RutApp2026!` | `admin` | `false` | `/sistema` |

---

## 3. Endpoints del Gateway Unificado (`services/gateway`)

### A. Sistema / MoviCaracas (Agente A2)
- `GET /health` y `GET /api/health` → `{ ok: true, service: "rutapp-gateway", surfaces: ["sistema", "parada"] }`
- `/api/auth/{login,me,register,logout}`
- `GET /api/routes?bbox=...` (con fallback local si Supabase no está configurado)
- `POST /api/geojson/upload`
- `POST /api/telemetry/batch`
- `/api/v1/viajes/{abordar,solicitar-parada}`
- `/api/v1/unidades/:id/{telemetria,confirmar-descenso,finalizar-ciclo,aforo}`
- `POST /api/ai/assist`
- `POST /api/orchestrator`

### B. Parada Inteligente / PI-INNOVA (Agente A3 — montado en `/api`)
- `GET /api/salud` → `{ estado: "ok", version, mapa: "osm-local" }`
- `GET /api/configuracion` → `{ version, modelo_ia, ollama, mapa, dolar, fuente_ruta }`
- `GET /api/rutas?destino=<id>&modo=bus|walk|drive&desde=<id?>` → ruta real desde `caracas.json`
- `GET /api/mapa` → `data/maps/caracas.json`
- `GET /api/dolar` y `GET /api/dolar/oficial` → `data/dolar/dolares.json`
- `GET /api/places?lat=...&lng=...&destino=...` → `data/maps/lugares_directorio.json` + `places_cache.json`
- `GET /api/metro`, `GET /api/metrobus`, `GET /api/bus`, `GET /api/pois`
- `POST /api/chat` `{ mensajes[], surface?, modelo? }` → intención local primero, luego Ollama solo desde backend
- `GET /api/chat/salud`
- `GET /api/anuncios`, `GET /api/ad-videos` y `GET /ad-videos/:file`
- `GET /api/sensores/ultrasonico` → `{ habilitado: false, distancia_cm: null, presencia: false }`
- `POST /api/analitica/evento` y `GET /api/analitica/resumen`

---

## 4. Rutas del Frontend Unificado (`apps/routapp`)
| Ruta | Acceso | Módulo |
|---|---|---|
| `/login` | Público | `LoginPage` (Menú principal + Login unificado RutApp) |
| `/parada` y `/parada/*` | `authenticated && user.es_parada === true` | `ParadaModule` (`src/modules/parada/index.tsx`) |
| `/sistema` y `/sistema/*` | `authenticated && user.es_parada === false` | `SistemaModule` (`src/modules/sistema/index.tsx`) |
| `/` | Redirige según `GET /api/auth/me` | `RootRedirect` |

---

## 5. Variables de Entorno (`services/gateway/.env`)
```env
PORT=8000
FRONTEND_URL=http://127.0.0.1:5173
SUPABASE_URL=
SUPABASE_SERVICE_ROLE_KEY=
REDIS_URL=
OLLAMA_BASE_URL=http://127.0.0.1:11434
OLLAMA_MODEL=qwen2.5:0.5b
OLLAMA_CLOUD_URL=
OLLAMA_CLOUD_MODEL=
OLLAMA_API_KEY=
RUTAPP_DEMO_AUTH=true
```
> **PROHIBIDO** poner `OLLAMA_API_KEY` o `SUPABASE_SERVICE_ROLE_KEY` en variables `VITE_*`.
