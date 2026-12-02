/**
 * Rutas Express de autenticación de usuarios (/api/auth/*).
 * Migrado de movi-unc-piloto/functions/api/auth/{login,register,me,logout}.js.
 */
import express from 'express';
import {
  SESSION_COOKIE,
  clearSessionCookieHeader,
  createServerSession,
  getAuthenticatedUser,
  hashPassword,
  normalizePublicRole,
  parseCookieHeader,
  sanitizeUser,
  sessionCookieHeader,
  sha256Hex,
  verifyPassword
} from '../lib/auth.js';
import { supabaseRequest } from '../lib/supabase.js';

export function createAuthRouter() {
  const router = express.Router();

  router.get('/me', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const auth = await getAuthenticatedUser(req.headers.cookie);
    if (!auth) return res.status(200).json({ authenticated: false, user: null });
    return res.status(200).json({ authenticated: true, user: auth.user });
  });

  router.post('/register', async (req, res) => {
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
    const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';

    res.setHeader('Set-Cookie', sessionCookieHeader(token, isHttps));
    res.setHeader('Cache-Control', 'no-store');
    return res.status(201).json({ ok: true, user: sanitizeUser(created) });
  });

  router.post('/login', async (req, res) => {
    const body = req.body || {};
    const correo = String(body.correo || '').trim().toLowerCase();
    const password = String(body.password || '');
    if (!correo || !password) {
      return res.status(400).json({ error: 'Completa correo y contraseña.' });
    }

    const dbRes = await supabaseRequest(
      `/rest/v1/movi_users?correo=eq.${encodeURIComponent(correo)}&select=id,cedula,correo,nombres,apellidos,rol,carrera,semestre,telefono,activo,password_hash&limit=1`
    );
    if (dbRes.offline) {
      return res.status(503).json({ error: 'Servidor de autenticación no configurado.' });
    }
    if (!dbRes.ok || !Array.isArray(dbRes.data) || !dbRes.data.length) {
      return res.status(401).json({ error: 'Correo o contraseña incorrectos.' });
    }

    const user = dbRes.data[0];
    const valid = await verifyPassword(password, user.password_hash);
    if (!valid) {
      return res.status(401).json({ error: 'Correo o contraseña incorrectos.' });
    }
    if (!user.activo) {
      return res.status(403).json({ error: 'Tu cuenta se encuentra inactiva.' });
    }

    const token = await createServerSession(user.id);
    const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
    res.setHeader('Set-Cookie', sessionCookieHeader(token, isHttps));
    res.setHeader('Cache-Control', 'no-store');
    return res.status(200).json({ ok: true, user: sanitizeUser(user) });
  });

  router.post('/logout', async (req, res) => {
    const cookies = parseCookieHeader(req.headers.cookie);
    const token = cookies[SESSION_COOKIE];
    if (token) {
      const tokenHash = await sha256Hex(token);
      await supabaseRequest(`/rest/v1/movi_sessions?token_hash=eq.${encodeURIComponent(tokenHash)}`, {
        method: 'PATCH',
        headers: { Prefer: 'return=minimal' },
        body: { revoked_at: new Date().toISOString() }
      }).catch(() => {});
    }
    const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
    res.setHeader('Set-Cookie', clearSessionCookieHeader(isHttps));
    res.setHeader('Cache-Control', 'no-store');
    return res.status(200).json({ ok: true });
  });

  return router;
}
