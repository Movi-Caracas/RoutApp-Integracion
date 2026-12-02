/**
 * Módulo F-01: Autenticación, PBKDF2 local/servidor y sesión de pasajero/conductor.
 * Origen: movi-unc-piloto (functions/_lib/auth.js + functions/api/auth/* + src/core.jsx)
 * y rutapp-organizado-fix.html. Adaptado según docs/INTEGRACION_LEGACY.md.
 */
(function (global) {
  'use strict';

  const STORAGE_KEY = 'movi_session';
  const ACCOUNTS_KEY = 'movi_accounts';
  const DRIVER_SESSION_KEY = 'movi_driver_session';
  const PBKDF2_ITERATIONS = 100000;
  const PUBLIC_ROLES = new Set(['estudiante', 'docente', 'passenger', 'pasajero']);

  function getCrypto() {
    return (typeof globalThis !== 'undefined' && globalThis.crypto) || null;
  }

  function b64uEncode(bytes) {
    let s = '';
    for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
    return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  function b64uDecode(str) {
    const pad = String(str || '').replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((String(str || '').length + 3) % 4);
    const bin = atob(pad);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  function timingSafeEqualStr(a, b) {
    const sa = String(a || '');
    const sb = String(b || '');
    if (sa.length !== sb.length) return false;
    let diff = 0;
    for (let i = 0; i < sa.length; i++) diff |= sa.charCodeAt(i) ^ sb.charCodeAt(i);
    return diff === 0;
  }

  function normalizeEmail(v) {
    return String(v || '').trim().toLowerCase();
  }

  function normalizeCedula(v) {
    return String(v || '').replace(/\D/g, '');
  }

  function normalizePublicRole(rol) {
    const r = String(rol || 'estudiante').trim().toLowerCase();
    return PUBLIC_ROLES.has(r) ? r : 'estudiante';
  }

  function sanitizeUser(row) {
    if (!row || typeof row !== 'object') return null;
    return {
      id: row.id || null,
      cedula: normalizeCedula(row.cedula),
      correo: normalizeEmail(row.correo || row.email),
      nombres: String(row.nombres || row.full_name || '').trim(),
      apellidos: String(row.apellidos || '').trim(),
      rol: String(row.rol || row.role || 'estudiante').trim().toLowerCase(),
      carrera: String(row.carrera || '').trim(),
      semestre: String(row.semestre || '').trim(),
      telefono: String(row.telefono || row.phone || '').trim(),
      activo: row.activo === undefined ? true : Boolean(row.activo)
    };
  }

  function emitAuthEvent(type, detail) {
    try {
      if (typeof global.dispatchEvent === 'function' && typeof CustomEvent === 'function') {
        global.dispatchEvent(new CustomEvent(type, { detail }));
      }
    } catch (_) {}
  }

  function loadLocalAccounts() {
    try {
      const raw = global.localStorage && global.localStorage.getItem(ACCOUNTS_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch (_) {
      return [];
    }
  }

  function saveLocalAccounts(accounts) {
    try {
      if (global.localStorage) {
        global.localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(accounts));
      }
    } catch (_) {}
  }

  const MoviAuth = {
    STORAGE_KEY,
    normalizeEmail,
    normalizeCedula,
    normalizePublicRole,
    sanitizeUser,

    getSession() {
      try {
        const raw = global.localStorage && global.localStorage.getItem(STORAGE_KEY);
        return raw ? JSON.parse(raw) : null;
      } catch (_) {
        return null;
      }
    },

    saveSession(session) {
      try {
        if (global.localStorage) {
          global.localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
        }
      } catch (_) {}
      emitAuthEvent('movi:auth-changed', { session });
      return session;
    },

    clearSession() {
      try {
        if (global.localStorage) {
          global.localStorage.removeItem(STORAGE_KEY);
        }
      } catch (_) {}
      emitAuthEvent('movi:auth-changed', { session: null });
    },

    async derivePasswordHash(password, saltB64) {
      const c = getCrypto();
      if (!c || !c.subtle) {
        throw new Error('Se requiere Web Crypto API (HTTPS o localhost) para el acceso con contraseña.');
      }
      const salt = saltB64 ? b64uDecode(saltB64) : c.getRandomValues(new Uint8Array(16));
      const enc = new TextEncoder();
      const key = await c.subtle.importKey('raw', enc.encode(String(password || '')), 'PBKDF2', false, ['deriveBits']);
      const bits = await c.subtle.deriveBits(
        { name: 'PBKDF2', salt, iterations: PBKDF2_ITERATIONS, hash: 'SHA-256' },
        key,
        256
      );
      return {
        salt: b64uEncode(salt),
        iterations: PBKDF2_ITERATIONS,
        hash: b64uEncode(new Uint8Array(bits))
      };
    },

    async verifyLocalPassword(password, authObj) {
      if (!authObj || !authObj.salt || !authObj.hash) return false;
      const derived = await this.derivePasswordHash(password, authObj.salt);
      return timingSafeEqualStr(derived.hash, authObj.hash);
    },

    async fetchServerSession() {
      const api = global.MoviLegacy && global.MoviLegacy.api;
      if (!api || typeof api.getSession !== 'function') return this.getSession();
      const res = await api.getSession();
      if (res.ok && res.data && res.data.authenticated && res.data.user) {
        const session = { ...sanitizeUser(res.data.user), auth: true, source: 'server' };
        return this.saveSession(session);
      }
      return this.getSession();
    },

    async registerWithEmail(data) {
      const correo = normalizeEmail(data && data.correo);
      const cedula = normalizeCedula(data && data.cedula);
      const nombres = String((data && data.nombres) || '').trim();
      const apellidos = String((data && data.apellidos) || '').trim();
      const password = String((data && data.password) || '');

      if (cedula.length < 6 || cedula.length > 9) {
        return { ok: false, msg: 'Escribe la cédula con 6 a 9 dígitos, sin puntos.' };
      }
      if (!nombres || !apellidos) {
        return { ok: false, msg: 'Indica tus nombres y apellidos.' };
      }
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(correo)) {
        return { ok: false, msg: 'Escribe un correo válido.' };
      }
      if (password.length < 8) {
        return { ok: false, msg: 'La contraseña debe tener al menos 8 caracteres.' };
      }

      const payload = {
        cedula,
        nombres,
        apellidos,
        correo,
        password,
        rol: normalizePublicRole(data && data.rol),
        carrera: String((data && data.carrera) || '').trim(),
        semestre: String((data && data.semestre) || '').trim(),
        telefono: String((data && data.telefono) || '').trim()
      };

      const api = global.MoviLegacy && global.MoviLegacy.api;
      if (api && api.baseUrl) {
        const res = await api.register(payload);
        if (!res.offline) {
          if (!res.ok) return { ok: false, msg: res.error || 'No se pudo completar el registro.' };
          const user = { ...sanitizeUser(res.data && res.data.user), auth: true, source: 'server' };
          this.saveSession(user);
          return { ok: true, user };
        }
      }

      // Respaldo local (compatible con localStorage movi_accounts de app.jsx)
      const accounts = loadLocalAccounts();
      if (accounts.some((a) => normalizeEmail(a.email || (a.user && a.user.correo)) === correo || normalizeCedula(a.cedula) === cedula)) {
        return { ok: false, msg: 'Ya existe una cuenta registrada con ese correo o cédula.' };
      }
      const auth = await this.derivePasswordHash(password);
      const user = {
        id: 'USR-' + cedula,
        ...sanitizeUser(payload),
        activo: true,
        auth: true,
        source: 'local'
      };
      accounts.push({ email: correo, cedula, auth, user });
      saveLocalAccounts(accounts);
      this.saveSession(user);
      return { ok: true, user };
    },

    async loginWithEmail(correoInput, password, allowedRoles = null) {
      const correo = normalizeEmail(correoInput);
      const pwd = String(password || '');
      if (!correo || !pwd) {
        return { ok: false, msg: 'Completa correo y contraseña.' };
      }

      const api = global.MoviLegacy && global.MoviLegacy.api;
      if (api && api.baseUrl) {
        const res = await api.login(correo, pwd);
        if (!res.offline) {
          if (!res.ok) return { ok: false, msg: res.error || 'Correo o contraseña incorrectos.' };
          const user = sanitizeUser(res.data && res.data.user);
          if (Array.isArray(allowedRoles) && allowedRoles.length && !allowedRoles.includes(user.rol)) {
            return { ok: false, msg: `Tu rol (${user.rol}) no corresponde a esta pestaña.` };
          }
          const session = { ...user, auth: true, source: 'server' };
          this.saveSession(session);
          return { ok: true, user: session };
        }
      }

      const accounts = loadLocalAccounts();
      const found = accounts.find((a) => normalizeEmail(a.email || (a.user && a.user.correo)) === correo);
      if (!found || !found.auth) {
        return { ok: false, msg: 'Correo o contraseña incorrectos.' };
      }
      const valid = await this.verifyLocalPassword(pwd, found.auth);
      if (!valid) {
        return { ok: false, msg: 'Correo o contraseña incorrectos.' };
      }
      const user = sanitizeUser(found.user);
      if (!user || !user.activo) {
        return { ok: false, msg: 'Tu cuenta se encuentra inactiva.' };
      }
      if (Array.isArray(allowedRoles) && allowedRoles.length && !allowedRoles.includes(user.rol)) {
        return { ok: false, msg: `Tu rol (${user.rol}) no corresponde a esta pestaña.` };
      }
      const session = { ...user, auth: true, source: 'local' };
      this.saveSession(session);
      return { ok: true, user: session };
    },

    async logout() {
      const api = global.MoviLegacy && global.MoviLegacy.api;
      if (api && api.baseUrl) {
        try { await api.logout(); } catch (_) {}
      }
      this.clearSession();
      return { ok: true };
    },

    // --- Sesión de conductor / unidad ---
    saveDriverSession(driver) {
      try {
        if (global.localStorage) {
          global.localStorage.setItem(DRIVER_SESSION_KEY, JSON.stringify(driver));
        }
      } catch (_) {}
      emitAuthEvent('movi:driver-auth-changed', { driver });
      return driver;
    },

    getDriverSession() {
      try {
        const raw = global.localStorage && global.localStorage.getItem(DRIVER_SESSION_KEY);
        return raw ? JSON.parse(raw) : null;
      } catch (_) {
        return null;
      }
    },

    clearDriverSession() {
      try {
        if (global.localStorage) {
          global.localStorage.removeItem(DRIVER_SESSION_KEY);
        }
      } catch (_) {}
      emitAuthEvent('movi:driver-auth-changed', { driver: null });
    },

    bindDeclarativeActions(root) {
      const target = root || (typeof document !== 'undefined' ? document : null);
      if (!target || typeof target.addEventListener !== 'function') return;
      target.addEventListener('click', (ev) => {
        const el = ev.target && typeof ev.target.closest === 'function' ? ev.target.closest('[data-legacy-auth]') : null;
        if (!el) return;
        if (el.getAttribute('data-legacy-auth') === 'logout') {
          this.logout();
        }
      });
    }
  };

  MoviAuth.bindDeclarativeActions();
  global.MoviLegacy = Object.assign(global.MoviLegacy || {}, { auth: MoviAuth });
})(typeof window !== 'undefined' ? window : globalThis);
