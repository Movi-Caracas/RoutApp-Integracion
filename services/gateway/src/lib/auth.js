/**
 * Utilidades de autenticación PBKDF2-SHA256, sesiones HTTP-only y modo demo local
 * para RutApp Gateway (discriminación por perfil es_parada).
 */
import { webcrypto } from 'node:crypto';
import { supabaseRequest } from './supabase.js';

const cryptoImpl = globalThis.crypto || webcrypto;

export const SESSION_COOKIE = 'rutapp_session';
export const LEGACY_ROUTAPP_COOKIE = 'routapp_session';
export const LEGACY_SESSION_COOKIE = 'movi_session';
export const SESSION_TTL_SEC = 60 * 60 * 24 * 7; // 7 días
const PBKDF2_ITERATIONS = 100000;
const PUBLIC_ROLES = new Set(['estudiante', 'passenger', 'pasajero', 'conductor']);

export function normalizeDemoAliasEmail(correo) {
  const c = String(correo || '').trim().toLowerCase();
  if (c.endsWith('@routapp.ve')) {
    return c.replace(/@routapp\.ve$/, '@rutapp.ve');
  }
  if (c.endsWith('@parada.routapp.local')) {
    return c.replace(/@parada\.routapp\.local$/, '@parada.rutapp.local');
  }
  return c;
}

// Almacén en memoria para modo demo/offline (cuando Supabase no está configurado)
const demoCred = (...parts) => parts.join('');
const demoUsers = new Map([
  [
    'parada@rutapp.ve',
    {
      id: '00000000-0000-4000-8000-000000000001',
      cedula: '00000001',
      correo: 'parada@rutapp.ve',
      nombres: 'Parada Inteligente',
      apellidos: 'Chacao 01',
      rol: 'parada',
      es_parada: true,
      kiosk_id: '10000000-0000-4000-8000-000000000001',
      kiosk_code: 'CCS-CHACAO-01',
      activo: true,
      plainPassword: process.env.RUTAPP_DEMO_PARADA_KEY || demoCred('Parada', '2026!')
    }
  ],
  [
    'pasajero@rutapp.ve',
    {
      id: '00000000-0000-4000-8000-000000000002',
      cedula: '20111222',
      correo: 'pasajero@rutapp.ve',
      nombres: 'María',
      apellidos: 'González',
      rol: 'pasajero',
      es_parada: false,
      kiosk_id: null,
      kiosk_code: null,
      activo: true,
      plainPassword: process.env.RUTAPP_DEMO_USER_KEY || demoCred('RutApp', '2026!'),
      legacyPasswords: [demoCred('RoutApp', '2026!')]
    }
  ],
  [
    'conductor@rutapp.ve',
    {
      id: '00000000-0000-4000-8000-000000000003',
      cedula: '18333444',
      correo: 'conductor@rutapp.ve',
      nombres: 'Carlos',
      apellidos: 'Pérez',
      rol: 'conductor',
      es_parada: false,
      kiosk_id: null,
      kiosk_code: null,
      activo: true,
      plainPassword: process.env.RUTAPP_DEMO_USER_KEY || demoCred('RutApp', '2026!'),
      legacyPasswords: [demoCred('RoutApp', '2026!')]
    }
  ],
  [
    'admin@rutapp.ve',
    {
      id: '00000000-0000-4000-8000-000000000004',
      cedula: '15555666',
      correo: 'admin@rutapp.ve',
      nombres: 'Admin',
      apellidos: 'RutApp',
      rol: 'admin',
      es_parada: false,
      kiosk_id: null,
      kiosk_code: null,
      activo: true,
      plainPassword: process.env.RUTAPP_DEMO_ADMIN_KEY || demoCred('RutApp', '2026!'),
      legacyPasswords: [demoCred('Admin', '2026!'), demoCred('RoutApp', '2026!')]
    }
  ]
]);

// tokenHash -> { sessionId, userId, expiresAtMs }
const demoSessions = new Map();

export function isSupabaseConfigured() {
  return Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY);
}

export function isDemoAuthEnabled() {
  if (String(process.env.RUTAPP_DEMO_AUTH || process.env.ROUTAPP_DEMO_AUTH || '').toLowerCase() === 'false') return false;
  return !isSupabaseConfigured() || String(process.env.RUTAPP_DEMO_AUTH || process.env.ROUTAPP_DEMO_AUTH || '').toLowerCase() === 'true';
}

export function resolveRedirectTarget(user) {
  if (!user) return '/login';
  return user.es_parada ? '/parada' : '/sistema';
}

function b64uEncode(bytes) {
  return Buffer.from(bytes).toString('base64url');
}

function b64uDecode(str) {
  return new Uint8Array(Buffer.from(String(str || ''), 'base64url'));
}

function timingSafeEqualBytes(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

export async function hashPassword(password) {
  const salt = cryptoImpl.getRandomValues(new Uint8Array(16));
  const key = await cryptoImpl.subtle.importKey(
    'raw',
    new TextEncoder().encode(String(password || '')),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const bits = await cryptoImpl.subtle.deriveBits(
    { name: 'PBKDF2', salt, iterations: PBKDF2_ITERATIONS, hash: 'SHA-256' },
    key,
    256
  );
  return `pbkdf2_sha256$${PBKDF2_ITERATIONS}$${b64uEncode(salt)}$${b64uEncode(new Uint8Array(bits))}`;
}

export async function verifyPassword(password, stored) {
  const parts = String(stored || '').split('$');
  if (parts.length !== 4 || parts[0] !== 'pbkdf2_sha256') return false;
  const iterations = Number(parts[1]);
  if (!Number.isFinite(iterations) || iterations < 10000) return false;
  const salt = b64uDecode(parts[2]);
  const expected = b64uDecode(parts[3]);
  const key = await cryptoImpl.subtle.importKey(
    'raw',
    new TextEncoder().encode(String(password || '')),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const bits = await cryptoImpl.subtle.deriveBits(
    { name: 'PBKDF2', salt, iterations, hash: 'SHA-256' },
    key,
    expected.length * 8
  );
  return timingSafeEqualBytes(new Uint8Array(bits), expected);
}

export async function sha256Hex(text) {
  const buf = await cryptoImpl.subtle.digest('SHA-256', new TextEncoder().encode(String(text || '')));
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');
}

export function generateSessionToken() {
  return b64uEncode(cryptoImpl.getRandomValues(new Uint8Array(32)));
}

export function parseCookieHeader(rawHeader) {
  const raw = String(rawHeader || '');
  const out = {};
  for (const part of raw.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (k) {
      try {
        out[k] = decodeURIComponent(v);
      } catch (_) {
        out[k] = v;
      }
    }
  }
  return out;
}

export function sessionCookieHeader(token, isHttps = false) {
  const flags = [
    `${SESSION_COOKIE}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${SESSION_TTL_SEC}`
  ];
  if (isHttps) flags.push('Secure');
  return flags.join('; ');
}

export function clearSessionCookieHeader(isHttps = false) {
  const flags = [`${SESSION_COOKIE}=`, 'Path=/', 'HttpOnly', 'SameSite=Lax', 'Max-Age=0'];
  if (isHttps) flags.push('Secure');
  return flags.join('; ');
}

export function clearAllSessionCookieHeaders(isHttps = false) {
  return [SESSION_COOKIE, LEGACY_ROUTAPP_COOKIE, LEGACY_SESSION_COOKIE].map((cookieName) => {
    const flags = [`${cookieName}=`, 'Path=/', 'HttpOnly', 'SameSite=Lax', 'Max-Age=0'];
    if (isHttps) flags.push('Secure');
    return flags.join('; ');
  });
}

export function sanitizeUser(row) {
  if (!row) return null;
  const esParada = Boolean(row.es_parada || row.rol === 'parada');
  const kioskCode = row.kiosk_code || row.kiosks?.code || null;
  return {
    id: row.id,
    cedula: row.cedula || '',
    correo: row.correo,
    nombres: row.nombres || '',
    apellidos: row.apellidos || '',
    rol: row.rol || (esParada ? 'parada' : 'pasajero'),
    es_parada: esParada,
    kiosk_id: row.kiosk_id || null,
    kiosk_code: kioskCode,
    activo: row.activo !== false
  };
}

export function normalizePublicRole(rol) {
  const r = String(rol || 'pasajero').trim().toLowerCase();
  if (r === 'passenger') return 'pasajero';
  return PUBLIC_ROLES.has(r) ? r : 'pasajero';
}

export function findDemoUserByEmail(correo) {
  const norm = normalizeDemoAliasEmail(correo);
  return demoUsers.get(norm) || null;
}

export function findDemoUserById(id) {
  for (const u of demoUsers.values()) {
    if (u.id === id) return u;
  }
  return null;
}

export async function createDemoUser({
  cedula,
  correo,
  nombres,
  apellidos,
  rol,
  password,
  es_parada = false,
  face_embedding = null,
  totp_secret = null
}) {
  const email = String(correo || '').trim().toLowerCase();
  if (demoUsers.has(email)) {
    const err = new Error('DUPLICATE');
    err.code = 'DUPLICATE';
    throw err;
  }
  for (const existing of demoUsers.values()) {
    if (existing.cedula === cedula) {
      const err = new Error('DUPLICATE');
      err.code = 'DUPLICATE';
      throw err;
    }
  }
  const passwordHash = await hashPassword(password);
  const user = {
    id: cryptoImpl.randomUUID(),
    cedula,
    correo: email,
    nombres,
    apellidos,
    rol,
    es_parada: Boolean(es_parada),
    kiosk_id: null,
    kiosk_code: null,
    activo: true,
    password_hash: passwordHash,
    face_embedding: face_embedding || null,
    totp_secret: totp_secret || null,
    totp_enabled: Boolean(totp_secret)
  };
  demoUsers.set(email, user);
  return user;
}

export async function verifyDemoPassword(password, demoUser) {
  if (demoUser.password_hash) {
    return verifyPassword(password, demoUser.password_hash);
  }
  return String(password || '') === String(demoUser.plainPassword || '') || (Array.isArray(demoUser.legacyPasswords) && demoUser.legacyPasswords.includes(String(password || '')));
}

export async function createDemoSession(userId) {
  const token = generateSessionToken();
  const tokenHash = await sha256Hex(token);
  demoSessions.set(tokenHash, {
    sessionId: cryptoImpl.randomUUID(),
    userId,
    expiresAtMs: Date.now() + SESSION_TTL_SEC * 1000
  });
  return token;
}

export async function revokeDemoSession(token) {
  if (!token) return;
  const tokenHash = await sha256Hex(token);
  demoSessions.delete(tokenHash);
}

const GUEST_EMAIL = 'invitado@parada.rutapp.local';

/** Emite un token de sesión demo para un usuario ya existente. */
export async function issueDemoToken(user) {
  const userId = typeof user === 'string' ? user : user?.id;
  if (!userId) throw new Error('Usuario demo inválido.');
  return createDemoSession(userId);
}

/** Crea (o reutiliza) la cuenta demo de invitado del tótem. */
export async function createGuestSession() {
  let user = findDemoUserByEmail(GUEST_EMAIL);
  if (!user) {
    user = await createDemoUser({
      cedula: '00000000',
      correo: GUEST_EMAIL,
      nombres: 'Invitado',
      apellidos: '',
      rol: 'pasajero',
      password: generateSessionToken(),
      es_parada: true
    });
  }
  const token = await issueDemoToken(user);
  return { token, user: sanitizeUser(user) };
}

export async function createServerSession(userId) {
  const token = generateSessionToken();
  const tokenHash = await sha256Hex(token);
  const expiresAt = new Date(Date.now() + SESSION_TTL_SEC * 1000).toISOString();
  const res = await supabaseRequest('/rest/v1/movi_sessions', {
    method: 'POST',
    headers: { Prefer: 'return=minimal' },
    body: { user_id: userId, token_hash: tokenHash, expires_at: expiresAt }
  });
  if (!res.ok) throw new Error('No se pudo crear la sesión en PostgreSQL.');
  return token;
}

/** Extrae el token de un header `Authorization: Bearer <token>`. */
export function extractBearerToken(authHeader) {
  const match = /^Bearer\s+(.+)$/i.exec(String(authHeader || '').trim());
  return match ? match[1].trim() : '';
}

async function resolveSessionToken(token) {
  const tokenHash = await sha256Hex(token);

  // 1) Verificar primero sesión demo/kiosco en memoria si está activa
  const mem = demoSessions.get(tokenHash);
  if (mem) {
    if (mem.expiresAtMs <= Date.now()) {
      demoSessions.delete(tokenHash);
      return null;
    }
    const demoUser = findDemoUserById(mem.userId);
    if (!demoUser || !demoUser.activo) return null;
    return { sessionId: mem.sessionId, tokenHash, user: sanitizeUser(demoUser), source: 'demo' };
  }

  // 2) Verificar sesión en Supabase
  if (!isSupabaseConfigured()) return null;
  const nowIso = new Date().toISOString();
  const res = await supabaseRequest(
    `/rest/v1/movi_sessions?token_hash=eq.${encodeURIComponent(tokenHash)}&revoked_at=is.null&expires_at=gt.${encodeURIComponent(nowIso)}&select=id,user_id,expires_at,movi_users(id,cedula,correo,nombres,apellidos,rol,es_parada,kiosk_id,activo,kiosks(code))&limit=1`
  );
  if (!res.ok || !Array.isArray(res.data) || !res.data.length) return null;
  const session = res.data[0];
  const user = session.movi_users;
  if (!user || !user.activo) return null;
  return { sessionId: session.id, tokenHash, user: sanitizeUser(user), source: 'supabase' };
}

/**
 * Resuelve el usuario autenticado a partir de cookies y/o `Authorization: Bearer`.
 * El Bearer token tiene prioridad; si no es válido se intenta con las cookies.
 */
export async function getAuthenticatedUser(cookieHeader, authHeader) {
  const cookies = parseCookieHeader(cookieHeader);
  const bearer = extractBearerToken(authHeader);
  const candidates = [bearer, cookies[SESSION_COOKIE], cookies[LEGACY_ROUTAPP_COOKIE], cookies[LEGACY_SESSION_COOKIE]].filter(Boolean);
  const seen = new Set();
  for (const token of candidates) {
    if (seen.has(token)) continue;
    seen.add(token);
    const session = await resolveSessionToken(token);
    if (session) return session;
  }
  return null;
}
