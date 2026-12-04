/**
 * Rutas Express de autenticación unificada de RoutApp (/api/auth/*).
 * Devuelve user.es_parada y redirect_to ("/parada" | "/sistema" | "/login").
 */
import express from 'express';
import {
  LEGACY_SESSION_COOKIE,
  SESSION_COOKIE,
  clearSessionCookieHeader,
  createDemoSession,
  createDemoUser,
  createServerSession,
  findDemoUserByEmail,
  getAuthenticatedUser,
  hashPassword,
  isDemoAuthEnabled,
  isSupabaseConfigured,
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
    const auth = await getAuthenticatedUser(req.headers.cookie);
    if (!auth) {
      return res.status(200).json({ authenticated: false, user: null, redirect_to: '/login' });
    }
    return res.status(200).json({
      authenticated: true,
      user: auth.user,
      redirect_to: resolveRedirectTarget(auth.user)
    });
  });

  router.post('/register', authRateLimiter, async (req, res) => {
    const body = req.body || {};
    const cedula = String(body.cedula || '').replace(/\D/g, '');
    const nombres = String(body.nombres || '').trim();
    const apellidos = String(body.apellidos || '').trim();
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
      const dbRes = await supabaseRequest(
        `/rest/v1/movi_users?correo=eq.${encodeURIComponent(correo)}&select=id,cedula,correo,nombres,apellidos,rol,es_parada,kiosk_id,activo,password_hash,kiosks(code)&limit=1`
      );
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
    const token = cookies[SESSION_COOKIE] || cookies[LEGACY_SESSION_COOKIE];
    if (token) {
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
    res.setHeader('Set-Cookie', clearSessionCookieHeader(isHttps));
    res.setHeader('Cache-Control', 'no-store');
    return res.status(200).json({ ok: true });
  });

  return router;
}
