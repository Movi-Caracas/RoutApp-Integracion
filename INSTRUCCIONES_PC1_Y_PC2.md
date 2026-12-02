# Instrucciones Rápidas — PC 1 y PC 2 (RoutApp)

Guía directa para poner a trabajar **ambas computadoras en paralelo** con el mínimo uso de tokens y cero conflictos.

---

## Paso 0 — Publicar este repositorio (solo 1 vez en PC 1)
1. Abre **GitHub Desktop** (o GitHub web) → **Add Existing Repository** → selecciona:
   `C:\Users\USUARIO\Documents\GitHub\RoutApp-Integracion`
2. Haz **Publish repository** en GitHub (ej. `RoutApp-Integracion`, privado).
3. En **PC 2**, clona ese nuevo repositorio `RoutApp-Integracion`.
   > **Ventaja:** Ya trae `fuentes/pi-innova` y `fuentes/movicaracas` adentro. PC 2 **no necesita** ningún otro repo.

---

## Qué hace PC 1 — Backend, Base de Datos y Datos (3 agentes en paralelo)

**Objetivo de PC 1:** Dejar funcionando el **Gateway único (`http://127.0.0.1:8000`)**, las migraciones de **Supabase con `es_parada`**, `@routapp/shared` y todas las APIs de MoviCaracas + PI-INNOVA.

### 1. Crear 3 carpetas paralelas (worktrees) en PC 1
Abre PowerShell dentro de `RoutApp-Integracion`:
```powershell
git worktree add ..\wt-a1-db -b feat/pc1-db-shared main
git worktree add ..\wt-a2-core -b feat/pc1-gateway-core main
git worktree add ..\wt-a3-parada -b feat/pc1-gateway-parada main
```

### 2. Abrir cada carpeta en una sesión de Antigravity y pegar su prompt

* **Agente A1 (carpeta `..\wt-a1-db`) — DB, Shared y Datos:**
  ```text
  Lee únicamente docs/integracion/01_CONTRATO_CONGELADO.md y docs/integracion/agentes/PC1_AGENTE_1_DB_Y_SHARED.md.
  Trabaja solo en tus archivos propios, respeta las reglas de ahorro de tokens, verifica antes de hacer commit en feat/pc1-db-shared, haz push y reporta en máximo 8 líneas.
  ```
* **Agente A2 (carpeta `..\wt-a2-core`) — Gateway Core y Auth `es_parada`:**
  ```text
  Lee únicamente docs/integracion/01_CONTRATO_CONGELADO.md y docs/integracion/agentes/PC1_AGENTE_2_GATEWAY_CORE.md.
  Trabaja solo en tus archivos propios, respeta las reglas de ahorro de tokens, verifica el login es_parada true/false antes de hacer commit en feat/pc1-gateway-core, haz push y reporta en máximo 8 líneas.
  ```
* **Agente A3 (carpeta `..\wt-a3-parada`) — APIs de Parada (PI-INNOVA en Node):**
  ```text
  Lee únicamente docs/integracion/01_CONTRATO_CONGELADO.md y docs/integracion/agentes/PC1_AGENTE_3_GATEWAY_PARADA.md.
  Trabaja solo en tus archivos propios, respeta las reglas de ahorro de tokens, verifica las rutas /salud, /rutas, /dolar y /chat antes de hacer commit en feat/pc1-gateway-parada, haz push y reporta en máximo 8 líneas.
  ```

---

## Qué hace PC 2 — Frontend Unificado RoutApp y QA (3 agentes en paralelo)

**Objetivo de PC 2:** Construir `apps/routapp` (Vite + React + Tailwind limpio), el **Login único con redirección por `es_parada`**, integrar la interfaz de **Paradas Inteligentes (`/parada`)**, integrar **MoviCaracas (`/sistema`)** y crear el script de verificación final.

### 1. Crear 3 carpetas paralelas (worktrees) en PC 2
Abre PowerShell dentro de `RoutApp-Integracion`:
```powershell
git worktree add ..\wt-b1-shell -b feat/pc2-shell-login main
git worktree add ..\wt-b2-parada -b feat/pc2-modulo-parada main
git worktree add ..\wt-b3-sistema -b feat/pc2-modulo-sistema main
```

### 2. Abrir cada carpeta en una sesión de Antigravity y pegar su prompt

* **Agente B1 (carpeta `..\wt-b1-shell`) — Shell Vite + Login Unificado + Router `es_parada`:**
  ```text
  Lee únicamente docs/integracion/01_CONTRATO_CONGELADO.md y docs/integracion/agentes/PC2_AGENTE_1_SHELL_LOGIN.md.
  Trabaja solo en tus archivos propios, respeta las reglas de ahorro de tokens, verifica npm run build en Windows antes de hacer commit en feat/pc2-shell-login, haz push y reporta en máximo 8 líneas.
  ```
* **Agente B2 (carpeta `..\wt-b2-parada`) — Módulo Parada Inteligente (`/parada`):**
  ```text
  Lee únicamente docs/integracion/01_CONTRATO_CONGELADO.md y docs/integracion/agentes/PC2_AGENTE_2_MODULO_PARADA.md.
  Trabaja solo en tus archivos propios, respeta las reglas de ahorro de tokens, elimina cualquier VITE_OLLAMA_API_KEY, haz commit en feat/pc2-modulo-parada, haz push y reporta en máximo 8 líneas.
  ```
* **Agente B3 (carpeta `..\wt-b3-sistema`) — Módulo Sistema (`/sistema`) y Script QA:**
  ```text
  Lee únicamente docs/integracion/01_CONTRATO_CONGELADO.md y docs/integracion/agentes/PC2_AGENTE_3_MODULO_SISTEMA_QA.md.
  Trabaja solo en tus archivos propios, respeta las reglas de ahorro de tokens (NO leas rutapp-data.js ni components.css), haz commit en feat/pc2-modulo-sistema, haz push y reporta en máximo 8 líneas.
  ```

---

## Paso Final — Merge y Prueba Unificada (en PC 1 cuando terminen los 6 agentes)

```powershell
cd C:\Users\USUARIO\Documents\GitHub\RoutApp-Integracion
git fetch --all
git checkout main
git merge --no-ff origin/feat/pc1-db-shared
git merge --no-ff origin/feat/pc1-gateway-core
git merge --no-ff origin/feat/pc1-gateway-parada
git merge --no-ff origin/feat/pc2-shell-login
git merge --no-ff origin/feat/pc2-modulo-parada
git merge --no-ff origin/feat/pc2-modulo-sistema

# Instalar y levantar todo junto:
npm --prefix services/gateway install
npm --prefix apps/routapp install
npm run build:app

# Terminal 1: levantar Gateway (puerto 8000)
npm run dev:gateway

# Terminal 2: correr pruebas automáticas + abrir Frontend (puerto 5173)
npm run verify
npm run dev:app
```

### Cuentas de prueba listas desde el minuto 1 (sin necesitar Supabase activo)
| Correo | Contraseña | `es_parada` | A dónde entra |
|---|---|---|---|
| `parada@routapp.ve` | `Parada2026!` | `true` | `/parada` (Parada Inteligente / PI-INNOVA) |
| `pasajero@routapp.ve` | `RoutApp2026!` | `false` | `/sistema` (RoutApp / MoviCaracas) |
| `conductor@routapp.ve` | `RoutApp2026!` | `false` | `/sistema` (Conductor / Kit Bus) |
| `admin@routapp.ve` | `Admin2026!` | `false` | `/sistema` (Panel Admin) |

### Reglas clave para monitorear y ahorrar tokens
- Revisa el avance de los 6 agentes en `docs/integracion/STATUS.md`.
- Usa `/goal` en cada agente si quieres que complete y verifique su rama sin detenerse.
- Usa `/compact` si alguna conversación se hace larga (>15 turnos).
- Cuando todo funcione en `main`, puedes borrar la carpeta `fuentes/` en un commit final para dejar el repo liviano para producción.
