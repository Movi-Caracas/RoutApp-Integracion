/**
 * Autenticación del tótem / Parada Inteligente.
 * Perfiles faciales y secretos TOTP (RFC 6238) en memoria para usuarios demo/kiosco.
 */
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import {
  createDemoSession,
  createServerSession,
  findDemoUserById,
  isSupabaseConfigured,
  sanitizeUser
} from '../lib/auth.js';

const FACE_STORE = new Map(); // userId -> { user, cedula, face_image, embeddings }
const TOTP_STORE = new Map(); // userId -> { user, secret, algorithm, confirmed, pendingSecret }
const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const TOTP_PERIOD_SEC = 30;
const TOTP_DIGITS = 6;
const TOTP_WINDOW = 1;
const FACE_MIN_LENGTH = 250;
const FACE_MATCH_THRESHOLD = 0.9;

export const FACE_INVALID_MESSAGE = 'Imagen facial inválida o cámara sin señal.';

function normalizeAlgorithm(value) {
  const alg = String(value || 'SHA1').trim().toUpperCase();
  return ['SHA1', 'SHA256', 'SHA512'].includes(alg) ? alg : 'SHA1';
}

function toBase32(buf) {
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

function fromBase32(input) {
  const clean = String(input || '').toUpperCase().replace(/[\s-]+/g, '').replace(/=+$/, '');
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

function extractImageBytes(image) {
  const raw = String(image || '').trim();
  if (raw.length <= FACE_MIN_LENGTH) return null;
  const comma = raw.startsWith('data:') ? raw.indexOf(',') : -1;
  const payload = comma >= 0 ? raw.slice(comma + 1) : raw;
  if (!payload || !/^[A-Za-z0-9+/=\s]+$/.test(payload)) return null;
  try {
    const bytes = Buffer.from(payload, 'base64');
    return bytes.length >= 64 ? bytes : null;
  } catch {
    return null;
  }
}

function centerSample(bytes, size = 96) {
  const length = Math.min(size, bytes.length);
  const start = Math.max(0, Math.floor((bytes.length - length) / 2));
  return Buffer.from(bytes.subarray(start, start + length));
}

/** Huella determinista a partir de los bytes del centro del frame. */
function fingerprintEmbedding(image) {
  const bytes = extractImageBytes(image);
  if (!bytes) return '';
  return centerSample(bytes).toString('base64url');
}

function decodeEmbedding(value) {
  const raw = String(value || '').trim();
  if (!raw) return null;
  try {
    const buf = Buffer.from(raw, 'base64url');
    return buf.length ? buf : null;
  } catch {
    return null;
  }
}

function embeddingSimilarity(a, b) {
  const ea = decodeEmbedding(a);
  const eb = decodeEmbedding(b);
  if (!ea || !eb) return 0;
  if (ea.equals(eb)) return 1;
  const len = Math.min(ea.length, eb.length);
  if (!len) return 0;
  let diff = 0;
  for (let i = 0; i < len; i += 1) diff += Math.abs(ea[i] - eb[i]);
  return Math.max(0, 1 - diff / (len * 255));
}

function resolveProbeEmbedding({ face_embedding, face_image } = {}) {
  return String(face_embedding || fingerprintEmbedding(face_image) || '').trim();
}

/** Analiza un frame de cámara y devuelve rostro + embedding si es válido. */
export function analyzeFaceFrame({ image, save_embedding = false } = {}) {
  const embedding = fingerprintEmbedding(image);
  if (!embedding) return { ok: false, error: FACE_INVALID_MESSAGE };
  const frame = String(image).trim();
  return {
    ok: true,
    face_image: frame,
    embedding,
    preview_image: frame,
    save_embedding: Boolean(save_embedding),
    has_embedding: true
  };
}

/** Asocia (o actualiza) el perfil facial de un usuario demo/kiosco. */
export function registerKioskFaceUser(user, payload = {}) {
  if (!user || !user.id) return { ok: false, error: 'Usuario inválido.' };
  const data = typeof payload === 'string' ? { embedding: payload } : payload;
  const embedding = String(data.embedding || fingerprintEmbedding(data.face_image) || '').trim();
  if (!embedding) return { ok: false, error: FACE_INVALID_MESSAGE };
  const key = String(user.id);
  const profile = FACE_STORE.get(key) || { user, embeddings: [] };
  profile.user = user;
  profile.cedula = String(data.cedula || user.cedula || '').trim();
  if (data.face_image) profile.face_image = String(data.face_image);
  profile.embeddings = [...profile.embeddings.filter((e) => e !== embedding), embedding].slice(-8);
  FACE_STORE.set(key, profile);
  return { ok: true, profile: { user_id: key, cedula: profile.cedula, has_face_image: Boolean(profile.face_image) } };
}

function findFaceProfile(probe, cedula) {
  if (!probe && !cedula) return null;
  let best = null;
  for (const profile of FACE_STORE.values()) {
    if (cedula && String(profile.cedula || '') !== String(cedula)) continue;
    const score = probe
      ? profile.embeddings.reduce((max, e) => Math.max(max, embeddingSimilarity(probe, e)), 0)
      : 0;
    if (!cedula && score < FACE_MATCH_THRESHOLD) continue;
    if (!best || score > best.score) best = { profile, score };
  }
  return best;
}

async function issueTokenForUser(user) {
  try {
    if (findDemoUserById(user.id)) return await createDemoSession(user.id);
    if (isSupabaseConfigured()) return await createServerSession(user.id);
    return await createDemoSession(user.id);
  } catch {
    return '';
  }
}

function resolveProfileUser(profile) {
  if (!profile) return null;
  return findDemoUserById(profile.user.id) || profile.user;
}

/** Autentica por embedding/perfil facial. */
export async function loginWithFace(payload = {}) {
  const probe = resolveProbeEmbedding(payload);
  const match = findFaceProfile(probe, String(payload.cedula || '').trim());
  if (!match) return { ok: false, error: 'Rostro no reconocido' };
  const user = resolveProfileUser(match.profile);
  if (!user) return { ok: false, error: 'Rostro no reconocido' };
  const token = await issueTokenForUser(user);
  if (!token) return { ok: false, error: 'No se pudo iniciar sesión.' };
  return { ok: true, token, user: sanitizeUser(user) };
}

function createTotpSecret() {
  return toBase32(randomBytes(20));
}

function hotpCode(secretBuffer, counter, algorithm) {
  const buf = Buffer.alloc(8);
  buf.writeBigUInt64BE(BigInt(counter), 0);
  const digest = createHmac(algorithm.toLowerCase(), secretBuffer).update(buf).digest();
  const offset = digest[digest.length - 1] & 0x0f;
  const codeInt =
    ((digest[offset] & 0x7f) << 24) |
    ((digest[offset + 1] & 0xff) << 16) |
    ((digest[offset + 2] & 0xff) << 8) |
    (digest[offset + 3] & 0xff);
  return String(codeInt % 10 ** TOTP_DIGITS).padStart(TOTP_DIGITS, '0');
}

function codesEqual(a, b) {
  if (a.length !== b.length) return false;
  return timingSafeEqual(Buffer.from(a), Buffer.from(b));
}

function verifyTotp(secretBase32, rawCode, algorithm) {
  const code = String(rawCode || '').replace(/\D/g, '');
  if (!/^\d{6}$/.test(code)) return false;
  const secret = fromBase32(secretBase32);
  if (!secret) return false;
  const step = Math.floor(Date.now() / 1000 / TOTP_PERIOD_SEC);
  for (let delta = -TOTP_WINDOW; delta <= TOTP_WINDOW; delta += 1) {
    if (step + delta < 0) continue;
    if (codesEqual(code, hotpCode(secret, step + delta, algorithm))) return true;
  }
  return false;
}

function buildOtpAuthUri(account, secret, algorithm) {
  const label = `${encodeURIComponent('Parada Inteligente')}:${encodeURIComponent(account)}`;
  const qs = new URLSearchParams({
    secret,
    issuer: 'Parada Inteligente',
    algorithm,
    digits: String(TOTP_DIGITS),
    period: String(TOTP_PERIOD_SEC)
  });
  return `otpauth://totp/${label}?${qs.toString()}`;
}

function buildQrSvgDataUrl(secret, account) {
  const hash = createHash('sha256').update(`${secret}|${account}`).digest();
  const cells = 21;
  const cellSize = 8;
  const offset = 10;
  let rects = '';
  for (let y = 0; y < cells; y += 1) {
    for (let x = 0; x < cells; x += 1) {
      const byte = hash[(y * cells + x) % hash.length];
      if ((byte >> (x % 8)) & 1) {
        rects += `<rect x="${offset + x * cellSize}" y="${offset + y * cellSize}" width="${cellSize}" height="${cellSize}" fill="#101828"/>`;
      }
    }
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="270" viewBox="0 0 200 270"><rect width="200" height="270" fill="#fff"/><g>${rects}</g><text x="100" y="210" text-anchor="middle" font-family="monospace" font-size="12" fill="#101828">${secret}</text><text x="100" y="232" text-anchor="middle" font-family="sans-serif" font-size="11" fill="#475467">Parada Inteligente</text></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

/** Estado de seguridad visible en `/api/auth/me`. */
export function getUserSecurityState(userId) {
  const key = String(userId || '');
  const totp = TOTP_STORE.get(key);
  const face = FACE_STORE.get(key);
  return {
    totp_enabled: Boolean(totp?.confirmed),
    totp_confirmed: Boolean(totp?.confirmed),
    totp_algorithm: totp?.confirmed ? totp.algorithm : '',
    face_id_enabled: Boolean(face),
    has_face_image: Boolean(face?.face_image),
    has_face_embedding: Boolean(face?.embeddings?.length)
  };
}

/** Genera un secreto TOTP pendiente y su QR/URI para el usuario. */
export function setupTotpForUser(user, rawAlgorithm = 'SHA1') {
  if (!user || !user.id) return { ok: false, error: 'Sesión requerida.' };
  const algorithm = normalizeAlgorithm(rawAlgorithm);
  const secret = createTotpSecret();
  const key = String(user.id);
  const current = TOTP_STORE.get(key) || {};
  const account = `${user.nombres || user.correo || 'Invitado'} - [Parada Inteligente]`;
  TOTP_STORE.set(key, {
    ...current,
    user,
    secret,
    pendingSecret: secret,
    algorithm,
    pendingAlgorithm: algorithm,
    confirmed: false,
    updatedAt: Date.now()
  });
  return {
    ok: true,
    otpauth_uri: buildOtpAuthUri(account, secret, algorithm),
    qr_png_data_url: buildQrSvgDataUrl(secret, account),
    secret,
    digits: TOTP_DIGITS,
    period: TOTP_PERIOD_SEC,
    algorithm,
    user: sanitizeUser(user)
  };
}

/** Confirma el TOTP pendiente con un código de 6 dígitos. */
export function confirmTotpForUser(user, rawCode) {
  const key = String(user?.id || '');
  const record = TOTP_STORE.get(key);
  const secret = record?.pendingSecret || record?.secret;
  if (!record || !secret) return { ok: false, error: 'No hay TOTP pendiente.' };
  const algorithm = record.pendingAlgorithm || record.algorithm;
  if (!verifyTotp(secret, rawCode, algorithm)) return { ok: false, error: 'Código inválido' };
  record.secret = secret;
  record.algorithm = algorithm;
  record.confirmed = true;
  record.pendingSecret = '';
  record.pendingAlgorithm = '';
  record.updatedAt = Date.now();
  user.totp_secret = secret;
  user.totp_enabled = true;
  return { ok: true, user: sanitizeUser(user) };
}

/** Elimina el TOTP del usuario. */
export function removeTotpForUser(user) {
  const key = String(user?.id || '');
  TOTP_STORE.delete(key);
  if (user) {
    delete user.totp_secret;
    user.totp_enabled = false;
  }
  return { ok: true, user: sanitizeUser(user) };
}

/** Inicia sesión con un código TOTP confirmado. */
export async function loginWithTotp(rawCode) {
  for (const [key, record] of TOTP_STORE.entries()) {
    if (!record.confirmed || !verifyTotp(record.secret, rawCode, record.algorithm)) continue;
    const user = findDemoUserById(key) || record.user;
    if (!user) continue;
    const token = await issueTokenForUser(user);
    if (!token) return { ok: false, error: 'No se pudo iniciar sesión.' };
    return { ok: true, token, user: sanitizeUser(user) };
  }
  return { ok: false, error: 'Código inválido' };
}
