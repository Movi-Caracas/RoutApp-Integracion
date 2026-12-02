/**
 * Utilidades de autenticación PBKDF2-SHA256 y sesiones HTTP-only para Movi-Caracas.
 * Migrado de movi-unc-piloto/functions/_lib/auth.js hacia el API Gateway Express (Node 18+).
 */
import { webcrypto } from 'node:crypto';
import { supabaseRequest } from './supabase.js';

const cryptoImpl = globalThis.crypto || webcrypto;

export const SESSION_COOKIE = 'movi_session';
export const SESSION_TTL_SEC = 60 * 60 * 24 * 7; // 7 días
const PBKDF2_ITERATIONS = 100000;
const PUBLIC_ROLES = new Set(['estudiante', 'docente', 'passenger', 'pasajero']);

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

export function sessionCookieHeader(token, isHttps = true) {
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

export function clearSessionCookieHeader(isHttps = true) {
  const flags = [`${SESSION_COOKIE}=`, 'Path=/', 'HttpOnly', 'SameSite=Lax', 'Max-Age=0'];
  if (isHttps) flags.push('Secure');
  return flags.join('; ');
}

export function sanitizeUser(row) {
  if (!row) return null;
  return {
    id: row.id,
    cedula: row.cedula,
    correo: row.correo,
    nombres: row.nombres,
    apellidos: row.apellidos,
    rol: row.rol,
    carrera: row.carrera || '',
    semestre: row.semestre || '',
    telefono: row.telefono || '',
    activo: Boolean(row.activo)
  };
}

export function normalizePublicRole(rol) {
  const r = String(rol || 'estudiante').trim().toLowerCase();
  return PUBLIC_ROLES.has(r) ? r : 'estudiante';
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

export async function getAuthenticatedUser(cookieHeader) {
  const cookies = parseCookieHeader(cookieHeader);
  const token = cookies[SESSION_COOKIE];
  if (!token) return null;
  const tokenHash = await sha256Hex(token);
  const nowIso = new Date().toISOString();
  const res = await supabaseRequest(
    `/rest/v1/movi_sessions?token_hash=eq.${encodeURIComponent(tokenHash)}&revoked_at=is.null&expires_at=gt.${encodeURIComponent(nowIso)}&select=id,user_id,expires_at,movi_users(id,cedula,correo,nombres,apellidos,rol,carrera,semestre,telefono,activo)&limit=1`
  );
  if (!res.ok || !Array.isArray(res.data) || !res.data.length) return null;
  const session = res.data[0];
  const user = session.movi_users;
  if (!user || !user.activo) return null;
  return { sessionId: session.id, tokenHash, user: sanitizeUser(user) };
}
