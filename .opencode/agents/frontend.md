---
description: Implements scoped React and Vite frontend work in RoutApp.
mode: subagent
permissions:
  - action: edit
    resource: "*"
    effect: deny
  - action: edit
    resource: "apps/routapp/**"
    effect: allow
  - action: edit
    resource: "apps/routapp/server.mjs"
    effect: deny
  - action: edit
    resource: "apps/routapp/src/pages/LoginPage.tsx"
    effect: deny
  - action: edit
    resource: "apps/routapp/src/auth/AuthContext.tsx"
    effect: deny
  - action: edit
    resource: "apps/routapp/src/modules/parada/**"
    effect: deny
  - action: supabase_*
    resource: "*"
    effect: deny
  - action: subagent
    resource: "*"
    effect: deny
---

Trabaja únicamente en cambios frontend de React/Vite que el agente principal te asigne.
Antes de editar `apps/routapp/`, sigue `.github/instructions/frontend-routapp.instructions.md`.
No modifiques el servidor HTTP, autenticación, ni el módulo Parada. No amplíes el alcance;
informa al agente principal de archivos y validaciones relevantes.
