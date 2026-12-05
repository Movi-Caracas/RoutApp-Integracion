/**
 * Rutas Express de autenticación unificada de RutApp (/api/auth/*).
 * Devuelve user.es_parada y redirect_to ("/parada" | "/sistema" | "/login").
 */
import express from 'express';
import { createHash, timingSafeEqual } from 'node:crypto';
import {
  LEGACY_SESSION_COOKIE,
  SESSION_COOKIE,
  LEGACY_ROUTAPP_COOKIE,
  clearAllSessionCookieHeaders,
  createDemoSession,
  createDemoUser,
  createGuestSession,
  createServerSession,
  extractBearerToken,
  findDemoUserByEmail,
  findDemoUserById,
  generateSessionToken,
  getAuthenticatedUser,
  hashPassword,
  isDemoAuthEnabled,
  isSupabaseConfigured,
  issueDemoToken,
  normalizeDemoAliasEmail,
  normalizePublicRole,
  parseCookieHeader,
  resolveRedirectTarget,
  revokeDemoSession,
  sanitizeUser,
  sessionCookieHeader,
  sha256Hex,
  verifyDemoPassword,
  verifyPassword
} from '../lib/auth.js';
import { supabaseRequest } from '../lib/supabase.js';
import {
  FACE_INVALID_MESSAGE,
  analyzeFaceFrame,
  confirmTotpForUser,
  getUserSecurityState,
  loginWithFace,
  loginWithTotp,
  registerKioskFaceUser,
  removeTotpForUser,
  setupTotpForUser
} from '../parada/kioskAuth.js';

const KIOSK_EMAIL_DOMAIN = 'parada.rutapp.local';
const DEV_EMAIL = `creador@${KIOSK_EMAIL_DOMAIN}`;

function safeEqual(a, b) {
  const ha = createHash('sha256').update(String(a ?? '')).digest();
  const hb = createHash('sha256').update(String(b ?? '')).digest();
  return timingSafeEqual(ha, hb);
}

function isKioskRegistration(body) {
  const hasEmailPassword = Boolean(String(body.correo || '').trim() || String(body.password || ''));
  const hasKioskData = Boolean(body.face_image || body.face_embedding || body.name || body.last_name);
  return !hasEmailPassword && hasKioskData;
}

async function createKioskUser(payload) {
  if (!isSupabaseConfigured()) {
    return createDemoUser({ ...payload, rol: 'pasajero', es_parada: true });
  }
  const passwordHash = await hashPassword(payload.password);
  const insertRes = await supabaseRequest('/rest/v1/movi_users', {
    method: 'POST',
    headers: { Prefer: 'return=representation' },
    body: {
      cedula: payload.cedula,
      correo: payload.correo,
      nombres: payload.nombres,
      apellidos: payload.apellidos,
      rol: 'pasajero',
      es_parada: true,
      password_hash: passwordHash,
      activo: true
    }
  });
  if (!insertRes.ok) {
    const msg = JSON.stringify(insertRes.error || '');
    const err = new Error('REGISTER_FAILED');
    err.code = insertRes.status === 409 || msg.includes('duplicate') ? 'DUPLICATE' : 'REGISTER_FAILED';
    throw err;
  }
  return Array.isArray(insertRes.data) ? insertRes.data[0] : insertRes.data;
}

async function issueUserToken(user) {
  if (findDemoUserById(user.id)) return issueDemoToken(user);
  if (isSupabaseConfigured()) return createServerSession(user.id);
  return issueDemoToken(user);
}

async function registerKioskAccount(body, req, res) {
  const cedula = String(body.cedula || '').replace(/\D/g, '');
  const nombres = String(body.name || body.nombres || '').trim();
  const apellidos = String(body.last_name || body.apellidos || '').trim();
  if (cedula.length < 6 || cedula.length > 9) {
    return res.status(400).json({ error: 'Escribe la cédula con 6 a 9 dígitos, sin puntos.' });
  }
  if (!nombres || !apellidos) {
    return res.status(400).json({ error: 'Indica nombre y apellido.' });
  }
  const analyzed = analyzeFaceFrame({ image: body.face_image, save_embedding: true });
  const embedding = String(body.face_embedding || analyzed.embedding || '').trim();
  if (!embedding) {
    return res.status(400).json({ error: FACE_INVALID_MESSAGE });
  }
  const correo = `${cedula}@${KIOSK_EMAIL_DOMAIN}`;
  const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
  try {
    const user = await createKioskUser({
      cedula,
      correo,
      nombres,
      apellidos,
      password: generateSessionToken(),
      face_embedding: embedding
    });
    const token = await issueUserToken(user);
    registerKioskFaceUser(user, { embedding, face_image: body.face_image, cedula });
    res.setHeader('Set-Cookie', sessionCookieHeader(token, isHttps));
    res.setHeader('Cache-Control', 'no-store');
    return res.status(201).json({ ok: true, token, user: sanitizeUser(user) });
  } catch (err) {
    if (err && err.code === 'DUPLICATE') {
      return res.status(409).json({ error: 'Ya existe una cuenta registrada con esa cédula.' });
    }
    return res.status(500).json({ error: 'No se pudo completar el registro.' });
  }
}

async function getOrCreateDevUser() {
  const existing = findDemoUserByEmail(DEV_EMAIL);
  if (existing) return existing;
  return createDemoUser({
    cedula: '99999999',
    correo: DEV_EMAIL,
    nombres: 'Creador',
    apellidos: 'RutApp',
    rol: 'admin',
    password: generateSessionToken(),
    es_parada: true
  });
}

export function createAuthRateLimiter(maxAttempts = 20, windowMs = 60_000) {
  const hits = new Map();
  return (req, res, next) => {
    const ip = req.ip || req.headers['x-forwarded-for']?.split(',')[0]?.trim() || req.socket?.remoteAddress || 'local';
    const now = Date.now();
    let record = hits.get(ip);
    if (!record || now > record.resetTime) {
      record = { count: 0, resetTime: now + windowMs };
      hits.set(ip, record);
    }
    record.count += 1;
    if (record.count > maxAttempts) {
      return res.status(429).json({ error: 'Demasiados intentos; intenta en unos segundos.' });
    }
    return next();
  };
}

export function createAuthRouter() {
  const router = express.Router();
  const authRateLimiter = createAuthRateLimiter();

  router.get('/me', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const auth = await getAuthenticatedUser(req.headers.cookie, req.headers.authorization);
    if (!auth) {
      return res.status(200).json({ authenticated: false, user: null, redirect_to: '/login' });
    }
    const security = getUserSecurityState(auth.user.id);
    return res.status(200).json({
      authenticated: true,
      user: { ...auth.user, ...security },
      redirect_to: resolveRedirectTarget(auth.user)
    });
  });

  router.post('/register', authRateLimiter, async (req, res) => {
    const body = req.body || {};
    if (isKioskRegistration(body)) {
      return registerKioskAccount(body, req, res);
    }
    const cedula = String(body.cedula || '').replace(/\D/g, '');
    const nombres = String(body.nombres || body.name || '').trim();
    const apellidos = String(body.apellidos || body.last_name || '').trim();
    const correo = String(body.correo || '').trim().toLowerCase();
    const password = String(body.password || '');
    const carrera = String(body.carrera || '').trim();
    const semestre = String(body.semestre || '').trim();
    const telefono = String(body.telefono || '').trim();
    const rol = normalizePublicRole(body.rol);

    if (cedula.length < 6 || cedula.length > 9) {
      return res.status(400).json({ error: 'Escribe la cédula con 6 a 9 dígitos, sin puntos.' });
    }
    if (!nombres || !apellidos) {
      return res.status(400).json({ error: 'Indica tus nombres y apellidos.' });
    }
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(correo)) {
      return res.status(400).json({ error: 'El correo no tiene un formato válido.' });
    }
    if (password.length < 8) {
      return res.status(400).json({ error: 'La contraseña debe tener al menos 8 caracteres.' });
    }

    const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';

    // Modo demo/local si Supabase no está configurado
    if (!isSupabaseConfigured()) {
      if (!isDemoAuthEnabled()) {
        return res.status(503).json({ error: 'Servidor de autenticación no configurado.' });
      }
      try {
        const created = await createDemoUser({ cedula, correo, nombres, apellidos, rol, password });
        const token = await createDemoSession(created.id);
        const userPublic = sanitizeUser(created);
        res.setHeader('Set-Cookie', sessionCookieHeader(token, isHttps));
        res.setHeader('Cache-Control', 'no-store');
        return res.status(201).json({
          ok: true,
          user: userPublic,
          redirect_to: resolveRedirectTarget(userPublic)
        });
      } catch (err) {
        if (err && err.code === 'DUPLICATE') {
          return res.status(409).json({ error: 'Ya existe una cuenta registrada con ese correo o cédula.' });
        }
        return res.status(500).json({ error: 'No se pudo completar el registro.' });
      }
    }

    const passwordHash = await hashPassword(password);
    const insertRes = await supabaseRequest('/rest/v1/movi_users', {
      method: 'POST',
      headers: { Prefer: 'return=representation' },
      body: {
        cedula,
        correo,
        nombres,
        apellidos,
        rol,
        es_parada: false, // Registro público siempre crea cuentas de sistema
        carrera,
        semestre,
        telefono,
        password_hash: passwordHash,
        activo: true
      }
    });

    if (insertRes.offline) {
      return res.status(503).json({ error: 'Servidor de autenticación no configurado.' });
    }
    if (!insertRes.ok) {
      const msg = JSON.stringify(insertRes.error || '');
      if (insertRes.status === 409 || msg.includes('duplicate')) {
        return res.status(409).json({ error: 'Ya existe una cuenta registrada con ese correo o cédula.' });
      }
      return res.status(500).json({ error: 'No se pudo completar el registro en el servidor.' });
    }

    const created = Array.isArray(insertRes.data) ? insertRes.data[0] : insertRes.data;
    const token = await createServerSession(created.id);
    const userPublic = sanitizeUser(created);

    res.setHeader('Set-Cookie', sessionCookieHeader(token, isHttps));
    res.setHeader('Cache-Control', 'no-store');
    return res.status(201).json({
      ok: true,
      user: userPublic,
      redirect_to: resolveRedirectTarget(userPublic)
    });
  });

  router.post('/login', authRateLimiter, async (req, res) => {
    const body = req.body || {};
    const correo = String(body.correo || '').trim().toLowerCase();
    const password = String(body.password || '');
    if (!correo || !password) {
      return res.status(400).json({ error: 'Completa correo y contraseña.' });
    }

    const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';

    // 1) Intentar Supabase si está configurado
    if (isSupabaseConfigured()) {
      let dbRes = await supabaseRequest(
        `/rest/v1/movi_users?correo=eq.${encodeURIComponent(correo)}&select=id,cedula,correo,nombres,apellidos,rol,es_parada,kiosk_id,activo,password_hash,kiosks(code)&limit=1`
      );
      if ((!dbRes.ok || !Array.isArray(dbRes.data) || !dbRes.data.length)) {
        const aliasCorreo = normalizeDemoAliasEmail(correo);
        if (aliasCorreo !== correo) {
          dbRes = await supabaseRequest(
            `/rest/v1/movi_users?correo=eq.${encodeURIComponent(aliasCorreo)}&select=id,cedula,correo,nombres,apellidos,rol,es_parada,kiosk_id,activo,password_hash,kiosks(code)&limit=1`
          );
        }
      }
      if (dbRes.ok && Array.isArray(dbRes.data) && dbRes.data.length) {
        const user = dbRes.data[0];
        const valid = await verifyPassword(password, user.password_hash);
        if (!valid) {
          return res.status(401).json({ error: 'Correo o contraseña incorrectos.' });
        }
        if (!user.activo) {
          return res.status(403).json({ error: 'Tu cuenta se encuentra inactiva.' });
        }
        const token = await createServerSession(user.id);
        const userPublic = sanitizeUser(user);
        res.setHeader('Set-Cookie', sessionCookieHeader(token, isHttps));
        res.setHeader('Cache-Control', 'no-store');
        return res.status(200).json({
          ok: true,
          user: userPublic,
          redirect_to: resolveRedirectTarget(userPublic)
        });
      }
      if (!isDemoAuthEnabled()) {
        if (dbRes.offline) {
          return res.status(503).json({ error: 'Servidor de autenticación no configurado.' });
        }
        return res.status(401).json({ error: 'Correo o contraseña incorrectos.' });
      }
    }

    // 2) Fallback demo/local
    if (!isDemoAuthEnabled()) {
      return res.status(503).json({ error: 'Servidor de autenticación no configurado.' });
    }
    const demoUser = findDemoUserByEmail(correo);
    if (!demoUser) {
      return res.status(401).json({ error: 'Correo o contraseña incorrectos.' });
    }
    const validDemo = await verifyDemoPassword(password, demoUser);
    if (!validDemo) {
      return res.status(401).json({ error: 'Correo o contraseña incorrectos.' });
    }
    if (!demoUser.activo) {
      return res.status(403).json({ error: 'Tu cuenta se encuentra inactiva.' });
    }
    const token = await createDemoSession(demoUser.id);
    const userPublic = sanitizeUser(demoUser);
    res.setHeader('Set-Cookie', sessionCookieHeader(token, isHttps));
    res.setHeader('Cache-Control', 'no-store');
    return res.status(200).json({
      ok: true,
      user: userPublic,
      redirect_to: resolveRedirectTarget(userPublic)
    });
  });

  router.post('/logout', async (req, res) => {
    const cookies = parseCookieHeader(req.headers.cookie);
    const bearer = extractBearerToken(req.headers.authorization);
    const tokens = [bearer, cookies[SESSION_COOKIE], cookies[LEGACY_SESSION_COOKIE], cookies[LEGACY_ROUTAPP_COOKIE]].filter(Boolean);
    for (const token of new Set(tokens)) {
      await revokeDemoSession(token);
      if (isSupabaseConfigured()) {
        const tokenHash = await sha256Hex(token);
        await supabaseRequest(`/rest/v1/movi_sessions?token_hash=eq.${encodeURIComponent(tokenHash)}`, {
          method: 'PATCH',
          headers: { Prefer: 'return=minimal' },
          body: { revoked_at: new Date().toISOString() }
        }).catch(() => {});
      }
    }
    const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
    res.setHeader('Set-Cookie', clearAllSessionCookieHeaders(isHttps));
    res.setHeader('Cache-Control', 'no-store');
    return res.status(200).json({ ok: true });
  });

  function applySessionCookie(req, res, token) {
    const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
    res.setHeader('Set-Cookie', sessionCookieHeader(token, isHttps));
    res.setHeader('Cache-Control', 'no-store');
  }

  router.post('/guest', authRateLimiter, async (_req, res) => {
    try {
      const guest = await createGuestSession();
      applySessionCookie(_req, res, guest.token);
      return res.status(200).json({ ok: true, token: guest.token, user: guest.user });
    } catch {
      return res.status(500).json({ ok: false, error: 'No se pudo iniciar sesión de invitado.' });
    }
  });

  router.post('/face/analyze', authRateLimiter, (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    return res.status(200).json(analyzeFaceFrame(req.body || {}));
  });

  router.post('/face', authRateLimiter, async (req, res) => {
    const body = req.body || {};
    try {
      const result = await loginWithFace({
        face_embedding: body.face_embedding,
        face_image: body.face_image,
        cedula: body.cedula
      });
      if (!result || !result.ok || !result.token) {
        return res.status(401).json({ ok: false, error: 'Rostro no reconocido' });
      }
      applySessionCookie(req, res, result.token);
      return res.status(200).json({
        ok: true,
        success: true,
        token: result.token,
        user: result.user,
        via: 'face'
      });
    } catch {
      return res.status(401).json({ ok: false, error: 'Rostro no reconocido' });
    }
  });

  router.post('/face/login-camera', authRateLimiter, (_req, res) => {
    return res.status(200).json({
      success: false,
      reason: 'Usa la cámara del navegador para iniciar sesión facial.'
    });
  });

  router.post('/2fa/login', authRateLimiter, async (req, res) => {
    const code = String((req.body || {}).code || '').replace(/\D/g, '');
    if (!/^\d{6}$/.test(code)) {
      return res.status(400).json({ ok: false, error: 'Código inválido' });
    }
    try {
      const result = await loginWithTotp(code);
      if (!result || !result.ok || !result.token) {
        return res.status(401).json({ ok: false, error: 'Código inválido' });
      }
      applySessionCookie(req, res, result.token);
      return res.status(200).json({
        ok: true,
        token: result.token,
        user: result.user,
        via: 'totp'
      });
    } catch {
      return res.status(401).json({ ok: false, error: 'Código inválido' });
    }
  });

  router.post('/dev', authRateLimiter, async (req, res) => {
    const expected = String(process.env.TOTEM_DEV_CODE || '').trim();
    if (!expected) {
      return res.status(403).json({ error: 'Acceso directo deshabilitado en este entorno.' });
    }
    const code = String((req.body || {}).code || '').trim();
    if (!code || !safeEqual(code, expected)) {
      return res.status(401).json({ error: 'Código directo inválido.' });
    }
    try {
      const user = await getOrCreateDevUser();
      const token = await issueUserToken(user);
      applySessionCookie(req, res, token);
      return res.status(200).json({
        ok: true,
        token,
        user: sanitizeUser(user),
        via: 'dev'
      });
    } catch {
      return res.status(500).json({ error: 'No se pudo iniciar sesión de desarrollo.' });
    }
  });

  router.get('/totp/setup', authRateLimiter, async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const auth = await getAuthenticatedUser(req.headers.cookie, req.headers.authorization);
    if (!auth) return res.status(401).json({ error: 'Sesión requerida.' });
    const setup = setupTotpForUser(auth.user, req.query.algorithm);
    if (!setup.ok) return res.status(400).json({ error: setup.error });
    return res.status(200).json(setup);
  });

  router.post('/totp/confirm', authRateLimiter, async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const auth = await getAuthenticatedUser(req.headers.cookie, req.headers.authorization);
    if (!auth) return res.status(401).json({ error: 'Sesión requerida.' });
    const result = confirmTotpForUser(auth.user, (req.body || {}).code);
    if (!result.ok) return res.status(401).json({ error: result.error || 'Código inválido' });
    return res.status(200).json({
      ok: true,
      user: { ...result.user, ...getUserSecurityState(auth.user.id) }
    });
  });

  router.post('/totp/remove', authRateLimiter, async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const auth = await getAuthenticatedUser(req.headers.cookie, req.headers.authorization);
    if (!auth) return res.status(401).json({ error: 'Sesión requerida.' });
    const result = removeTotpForUser(auth.user);
    return res.status(200).json({
      ok: true,
      user: { ...result.user, ...getUserSecurityState(auth.user.id) }
    });
  });

  return router;
}
