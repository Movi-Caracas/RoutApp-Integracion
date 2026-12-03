/**
 * Endpoints administrativos del módulo Parada Inteligente (/api/admin/*).
 * Autenticación independiente con soporte TOTP opcional (RFC 6238) y sesiones en memoria.
 */
import express from 'express';
import crypto from 'node:crypto';
import { findDemoUserByEmail, isDemoAuthEnabled, isSupabaseConfigured } from '../lib/auth.js';
import { supabaseRequest } from '../lib/supabase.js';

const ADMIN_SESSION_TTL_MS = 8 * 60 * 60 * 1000;
const TOTP_PERIOD_SEC = 30;
const TOTP_DIGITS = 6;
const TOTP_WINDOW = 1;
const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const DEMO_USER_EMAILS = ['parada@routapp.ve', 'pasajero@routapp.ve', 'conductor@routapp.ve', 'admin@routapp.ve'];

function timingSafeStringEqual(a, b) {
  const ha = crypto.createHash('sha256').update(String(a ?? '')).digest();
  const hb = crypto.createHash('sha256').update(String(b ?? '')).digest();
  return crypto.timingSafeEqual(ha, hb);
}

function decodeBase32(input) {
  const raw = String(input || '').toUpperCase().replace(/[\s-]+/g, '');
  let end = raw.length;
  while (end > 0 && raw[end - 1] === '=') end -= 1;
  const clean = raw.slice(0, end);
  if (!clean) return null;
  let bits = 0;
  let value = 0;
  const bytes = [];
  for (const ch of clean) {
    const idx = BASE32_ALPHABET.indexOf(ch);
    if (idx === -1) return null;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return bytes.length ? Buffer.from(bytes) : null;
}

function encodeBase32(buf) {
  let bits = 0;
  let value = 0;
  let out = '';
  for (const byte of buf) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  return out;
}

function hotpCode(secretBuf, counter) {
  const buf = Buffer.alloc(8);
  buf.writeBigUInt64BE(BigInt(counter), 0);
  const sum = crypto.createHmac('sha1', secretBuf).update(buf).digest();
  const offset = sum[sum.length - 1] & 0x0f;
  const codeInt =
    ((sum[offset] & 0x7f) << 24) |
    ((sum[offset + 1] & 0xff) << 16) |
    ((sum[offset + 2] & 0xff) << 8) |
    (sum[offset + 3] & 0xff);
  return String(codeInt % 10 ** TOTP_DIGITS).padStart(TOTP_DIGITS, '0');
}

function verifyTotp(base32Secret, rawCode) {
  const code = String(rawCode || '').replace(/\s+/g, '');
  if (!/^\d{6}$/.test(code)) return false;
  const secretBuf = decodeBase32(base32Secret);
  if (!secretBuf) return false;
  const currentStep = Math.floor(Date.now() / 1000 / TOTP_PERIOD_SEC);
  for (let delta = -TOTP_WINDOW; delta <= TOTP_WINDOW; delta += 1) {
    const step = currentStep + delta;
    if (step >= 0 && timingSafeStringEqual(code, hotpCode(secretBuf, step))) {
      return true;
    }
  }
  return false;
}

function buildOtpAuthUri(issuer, account, base32Secret) {
  const label = `${encodeURIComponent(issuer)}:${encodeURIComponent(account)}`;
  const qs = new URLSearchParams({
    secret: base32Secret,
    issuer,
    algorithm: 'SHA1',
    digits: String(TOTP_DIGITS),
    period: String(TOTP_PERIOD_SEC)
  });
  return `otpauth://totp/${label}?${qs.toString()}`;
}

function resolveAdminCredentials() {
  const envUser = String(process.env.TOTEM_ADMIN_USER || '').trim();
  const envPass = String(process.env.TOTEM_ADMIN_PASSWORD || '');
  if (envUser && envPass) return { configured: true, user: envUser, pass: envPass };
  if (isDemoAuthEnabled()) {
    return { configured: true, user: envUser || 'analista', pass: envPass || 'analista1' };
  }
  return { configured: false, user: '', pass: '' };
}

function getActiveTotpSecret(totpState) {
  const envSecret = String(process.env.TOTEM_ADMIN_TOTP_SECRET || '').trim();
  return envSecret || totpState.runtimeSecret || '';
}

function createAdminSessionStore() {
  const sessions = new Map();
  const hashToken = (tok) => crypto.createHash('sha256').update(String(tok || '')).digest('hex');
  const prune = (now) => {
    for (const [k, s] of sessions.entries()) {
      if (s.expiresAtMs <= now) sessions.delete(k);
    }
  };
  return {
    create(user) {
      const now = Date.now();
      prune(now);
      const token = crypto.randomBytes(32).toString('base64url');
      sessions.set(hashToken(token), { user, expiresAtMs: now + ADMIN_SESSION_TTL_MS });
      return token;
    },
    validate(token) {
      if (!token) return null;
      const now = Date.now();
      prune(now);
      const entry = sessions.get(hashToken(token));
      return entry && entry.expiresAtMs > now ? entry : null;
    },
    revoke(token) {
      if (token) sessions.delete(hashToken(token));
    }
  };
}

function createLoginLimiter(maxAttempts = 20, windowMs = 60000) {
  const attempts = new Map();
  return (ip) => {
    const key = String(ip || 'unknown');
    const now = Date.now();
    const list = (attempts.get(key) || []).filter((ts) => now - ts < windowMs);
    if (list.length >= maxAttempts) return false;
    list.push(now);
    attempts.set(key, list);
    return true;
  };
}

function extractBearerToken(req) {
  const auth = String(req.headers.authorization || '');
  return auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
}

function createRequireParadaAdmin(sessions) {
  return (req, res, next) => {
    const session = sessions.validate(extractBearerToken(req));
    if (!session) {
      return res.status(401).json({ error: 'Sesión administrativa requerida.' });
    }
    req.adminSession = session;
    return next();
  };
}

function mapAdminUserRow(row) {
  const fullName = `${row.nombres || ''} ${row.apellidos || ''}`.trim();
  return {
    id: String(row.id || ''),
    name: fullName || String(row.rol || row.id || 'Usuario'),
    rol: row.rol || 'pasajero',
    es_parada: Boolean(row.es_parada || row.rol === 'parada'),
    kiosk_code: row.kiosk_code || row.kiosks?.code || null,
    activo: row.activo !== false,
    created_at: row.created_at || undefined,
    totp_confirmed: false,
    face_id_enabled: false
  };
}

async function listAdminUsers() {
  if (isSupabaseConfigured()) {
    try {
      const res = await supabaseRequest(
        '/rest/v1/movi_users?select=id,nombres,apellidos,rol,es_parada,kiosk_id,activo,created_at,kiosks(code)&order=created_at.desc&limit=200'
      );
      if (res.ok && Array.isArray(res.data)) {
        return res.data.map(mapAdminUserRow);
      }
    } catch {
      // fallback a demo si aplica
    }
  }
  if (!isDemoAuthEnabled()) return [];
  return DEMO_USER_EMAILS.map((mail) => findDemoUserByEmail(mail)).filter(Boolean).map(mapAdminUserRow);
}

async function getRegisteredUsersCount() {
  try {
    const list = await listAdminUsers();
    return list.length;
  } catch {
    return 0;
  }
}

function createLoginHandler({ sessions, totpState, allowAttempt }) {
  return (req, res) => {
    const ip = req.ip || req.socket?.remoteAddress || 'local';
    if (!allowAttempt(ip)) {
      return res.status(429).json({ error: 'Demasiados intentos; intenta en unos segundos.' });
    }
    const creds = resolveAdminCredentials();
    if (!creds.configured) {
      return res.status(503).json({ error: 'Credenciales admin no configuradas.' });
    }
    const usuario = String(req.body?.usuario || '').trim();
    const clave = String(req.body?.clave || '');
    const code = String(req.body?.code || '').trim();
    if (!timingSafeStringEqual(usuario, creds.user) || !timingSafeStringEqual(clave, creds.pass)) {
      return res.status(401).json({ error: 'Credenciales inválidas.' });
    }
    const totpSecret = getActiveTotpSecret(totpState);
    if (totpSecret) {
      if (!code) return res.status(401).json({ error: 'Código TOTP requerido.', totp_required: true });
      if (!verifyTotp(totpSecret, code)) return res.status(401).json({ error: 'Código TOTP inválido.' });
    }
    res.setHeader('Cache-Control', 'no-store');
    const token = sessions.create(creds.user);
    return res.status(200).json({ token, expira_horas: 8, totp_confirmed: Boolean(totpSecret) });
  };
}

function createLogoutHandler(sessions) {
  return (req, res) => {
    sessions.revoke(extractBearerToken(req));
    res.setHeader('Cache-Control', 'no-store');
    return res.status(200).json({ ok: true });
  };
}

function createAnaliticaHandler(analytics) {
  return async (req, res) => {
    try {
      const usersCount = await getRegisteredUsersCount();
      const snap = await analytics.snapshot(req.query, usersCount);
      res.setHeader('Cache-Control', 'no-store');
      return res.status(200).json(snap);
    } catch {
      return res.status(500).json({ error: 'No se pudo generar el snapshot analítico.' });
    }
  };
}

function createExportHandler(analytics) {
  return async (req, res) => {
    try {
      const usersCount = await getRegisteredUsersCount();
      const out = await analytics.exportData(req.query, usersCount);
      if (!out) return res.status(400).json({ error: 'Parámetros de exportación inválidos.' });
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('Content-Type', out.contentType);
      res.setHeader('Content-Disposition', `attachment; filename=${out.filename}`);
      return res.status(200).send(out.body);
    } catch {
      return res.status(500).json({ error: 'No se pudo exportar la analítica.' });
    }
  };
}

function createUsersListHandler() {
  return async (_req, res) => {
    try {
      const users = await listAdminUsers();
      res.setHeader('Cache-Control', 'no-store');
      return res.status(200).json({ users });
    } catch {
      return res.status(500).json({ error: 'No se pudo consultar la lista de usuarios.' });
    }
  };
}

function createUsersClearHandler() {
  return (_req, res) => {
    return res.status(403).json({
      error: 'Los usuarios unificados de RoutApp no se pueden borrar masivamente desde este panel.'
    });
  };
}

function createTotpSetupHandler(totpState) {
  return (_req, res) => {
    const creds = resolveAdminCredentials();
    const secret = encodeBase32(crypto.randomBytes(20));
    totpState.pendingSecret = secret;
    const otpauthUri = buildOtpAuthUri('RoutApp Parada Admin', creds.user || 'analista', secret);
    res.setHeader('Cache-Control', 'no-store');
    return res.status(200).json({ otpauth_uri: otpauthUri, secret_base32: secret, qr_png_data_url: null });
  };
}

function createTotpConfirmHandler(totpState) {
  return (req, res) => {
    const code = String(req.body?.code || '').trim();
    if (!totpState.pendingSecret || !verifyTotp(totpState.pendingSecret, code)) {
      return res.status(401).json({ error: 'Código TOTP inválido.' });
    }
    totpState.runtimeSecret = totpState.pendingSecret;
    totpState.pendingSecret = null;
    res.setHeader('Cache-Control', 'no-store');
    return res.status(200).json({ confirmed: true });
  };
}

export function createParadaAdminRouter({ analytics } = {}) {
  const router = express.Router();
  const sessions = createAdminSessionStore();
  const requireAdmin = createRequireParadaAdmin(sessions);
  const totpState = { pendingSecret: null, runtimeSecret: null };
  const allowAttempt = createLoginLimiter();

  router.post('/login', createLoginHandler({ sessions, totpState, allowAttempt }));
  router.post('/logout', createLogoutHandler(sessions));
  router.get('/analitica', requireAdmin, createAnaliticaHandler(analytics));
  router.get('/export', requireAdmin, createExportHandler(analytics));
  router.get('/users', requireAdmin, createUsersListHandler());
  router.post('/users/clear', requireAdmin, createUsersClearHandler());
  router.get('/totp/setup', requireAdmin, createTotpSetupHandler(totpState));
  router.post('/totp/confirm', requireAdmin, createTotpConfirmHandler(totpState));

  return router;
}

export { verifyTotp };
