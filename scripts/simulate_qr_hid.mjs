/**
 * Simulador de Lector Físico QR HID (`MUNC2` HMAC-SHA256).
 * Compatible 100% con apps/routapp/public/sistema/js/legacy-modules/qr-validation.js
 * y el contrato docs/integracion-unidad/01_CONTRATO_HARDWARE_GPS_QR.md.
 *
 * Uso:
 *   node scripts/simulate_qr_hid.mjs
 *   ROUTAPP_BASE_URL=https://rutapp-web-production.up.railway.app node scripts/simulate_qr_hid.mjs --unit U-01
 */

import { createHash, createHmac } from 'node:crypto';
import { pathToFileURL } from 'node:url';

export const DEFAULT_QR_SECRET = 'MOVI-UNC-PILOTO-DEMO-2026';
const QR_WINDOW = 30;

const utf8 = (s) => Buffer.from(String(s || ''), 'utf8');
const b64u = (bytes) => Buffer.from(bytes).toString('base64url');
const unb64u = (str) => Buffer.from(String(str || ''), 'base64url');
const normCed = (v) => String(v || '').replace(/\D/g, '');
const fullName = (u) => `${String((u && u.nombres) || '').trim()} ${String((u && u.apellidos) || '').trim()}`.trim();
const qrWindow = (ts = Date.now()) => Math.floor(ts / 1000 / QR_WINDOW);

export function sha256(bytes) {
  return createHash('sha256').update(bytes).digest();
}

export function hmac(key, msg) {
  return createHmac('sha256', utf8(key)).update(utf8(msg)).digest();
}

/**
 * Identificador de credencial idéntico a MoviQR.credentialId(u):
 * 'UNC-' + b64u(sha256(utf8('UNC|' + normCed(u.cedula))).slice(0, 12))
 */
export function credentialId(u) {
  return 'UNC-' + b64u(sha256(utf8('UNC|' + normCed(u && u.cedula))).subarray(0, 12));
}

/**
 * Genera token MUNC2 firmado con HMAC-SHA256 truncado a 16 bytes en base64url.
 * Idéntico a MoviQR.makeToken(u, secretKey).
 */
export function makeToken(u, secretKey = DEFAULT_QR_SECRET) {
  const key = secretKey || DEFAULT_QR_SECRET;
  const payload = {
    v: 2,
    i: credentialId(u),
  };
  const fn = fullName(u);
  const ced = normCed(u && u.cedula);
  if (fn) payload.n = fn;
  if (ced) payload.c = ced;
  if (u && u.rol) payload.r = u.rol;
  const body = b64u(utf8(JSON.stringify(payload)));
  const sig = b64u(hmac(key, body).subarray(0, 16));
  return `MUNC2.${body}.${sig}`;
}

/**
 * Valida estructura y firma HMAC-SHA256 de tokens MUNC2 (y MUNC1 por compatibilidad).
 * Idéntico a MoviQR.readToken(text, { ts, secretKey }).
 */
export function readToken(text, { ts = Date.now(), secretKey = DEFAULT_QR_SECRET } = {}) {
  const key = secretKey || DEFAULT_QR_SECRET;
  if (String(text || '').length > 2048) {
    return { ok: false, code: 'formato', msg: 'Código demasiado largo.' };
  }
  const parts = String(text || '').trim().split('.');
  if (parts.length !== 3 || !['MUNC2', 'MUNC1'].includes(parts[0])) {
    return { ok: false, code: 'formato', msg: 'El código no corresponde a un pase Movi UNC.' };
  }
  const sig = b64u(hmac(key, parts[1]).subarray(0, parts[0] === 'MUNC2' ? 16 : 9));
  if (sig !== parts[2]) {
    return { ok: false, code: 'firma', msg: 'La firma del pase no es válida.' };
  }
  let p;
  try {
    p = JSON.parse(unb64u(parts[1]).toString('utf8'));
  } catch {
    return { ok: false, code: 'formato', msg: 'No se pudo interpretar el pase.' };
  }
  if (!p || typeof p.i !== 'string' || p.i.length > 100) {
    return { ok: false, code: 'formato', msg: 'Identificador de pase no válido.' };
  }
  if (parts[0] === 'MUNC1' && (!Number.isFinite(p.t) || Math.abs(qrWindow(ts) - p.t) > 2)) {
    return { ok: false, code: 'vencido', p, msg: 'Pase anterior vencido. Abre tu nuevo QR personal.' };
  }
  if (parts[0] === 'MUNC2' && (p.v !== 2 || !/^UNC-[A-Za-z0-9_-]{16}$/.test(p.i))) {
    return { ok: false, code: 'formato', p, msg: 'Formato de pase MUNC2 inválido.' };
  }
  return { ok: true, version: parts[0], payload: p };
}

/**
 * Buffer de teclado HID idéntico a MoviQR.createHidBuffer().
 */
export function createHidBuffer() {
  let value = '';
  let last = 0;
  return {
    reset() {
      value = '';
      last = 0;
    },
    active() {
      return /^MUNC[12]\./.test(value);
    },
    key(key, now = Date.now()) {
      if (now - last > 1500) value = '';
      last = now;
      if (key === 'Enter') {
        const out = value;
        value = '';
        return /^MUNC[12]\./.test(out) ? out : null;
      }
      if (typeof key === 'string' && key.length === 1) {
        value += key;
        if (value.length <= 6 && !['MUNC1.', 'MUNC2.'].some((p) => p.startsWith(value))) {
          value = key === 'M' ? 'M' : '';
        }
        if (value.length > 2048) value = '';
      }
      return null;
    },
  };
}

/**
 * Simula la ráfaga de pulsaciones de un lector QR físico HID (tecla por tecla + Enter).
 */
export function simulateHidBurst(rawToken, { stepMs = 4 } = {}) {
  const buf = createHidBuffer();
  let t = Date.now();
  for (const ch of String(rawToken || '')) {
    buf.key(ch, t);
    t += stepMs;
  }
  return buf.key('Enter', t);
}

export function roleToTariffProfile(rol) {
  const s = String(rol || '').toLowerCase();
  if (s === 'estudiante') return 'ESTUDIANTE';
  if (s === 'adulto_mayor') return 'ADULTO_MAYOR';
  if (s === 'discapacidad') return 'DISCAPACIDAD';
  return 'GENERAL';
}

export function extractAforoActual(json) {
  if (!json || typeof json !== 'object') return null;
  const candidates = [
    json.aforo_actual,
    json.ocupacion?.aforo_actual,
    json.aforo?.aforo_actual,
    json.estado?.aforo_actual,
    json.unidad?.aforo_actual,
    json.data?.aforo_actual,
    json.occupancy_aboard,
  ];
  for (const val of candidates) {
    if (typeof val === 'number' && Number.isFinite(val)) return val;
  }
  return null;
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function tamperSignature(token) {
  const parts = token.split('.');
  const sig = parts[2];
  const flippedChar = sig[0] === 'A' ? 'B' : 'A';
  parts[2] = flippedChar + sig.slice(1);
  return parts.join('.');
}

async function apiJson(baseUrl, path, { method = 'GET', body } = {}) {
  const headers = { Accept: 'application/json' };
  let payload;
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }
  const res = await fetch(`${baseUrl}${path}`, { method, headers, body: payload });
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }
  return { status: res.status, ok: res.ok, json, text };
}

function parseCliArgs(argv) {
  const opts = {
    baseUrl: (process.env.RUTAPP_BASE_URL || process.env.ROUTAPP_BASE_URL || 'http://127.0.0.1:8000').replace(/\/+$/, ''),
    secret: process.env.RUTAPP_QR_SECRET || process.env.ROUTAPP_QR_SECRET || DEFAULT_QR_SECRET,
    unit: 'U-01',
    route: 'R1',
    fixedCedulas: false,
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--base-url' && argv[i + 1]) {
      opts.baseUrl = argv[++i].replace(/\/+$/, '');
    } else if (arg === '--secret' && argv[i + 1]) {
      opts.secret = argv[++i];
    } else if (arg === '--unit' && argv[i + 1]) {
      opts.unit = argv[++i];
    } else if (arg === '--route' && argv[i + 1]) {
      opts.route = argv[++i];
    } else if (arg === '--fixed-cedulas') {
      opts.fixedCedulas = true;
    } else if (arg === '--help' || arg === '-h') {
      console.log(
        'Uso: node scripts/simulate_qr_hid.mjs [opciones]\n' +
        '  --base-url <url>   URL base (default: env ROUTAPP_BASE_URL o http://127.0.0.1:8000)\n' +
        '  --secret <key>     Secreto HMAC MUNC2 (default: env ROUTAPP_QR_SECRET o MOVI-UNC-PILOTO-DEMO-2026)\n' +
        '  --unit <id>        Unidad destino (default: U-01)\n' +
        '  --route <id>       Ruta destino (default: R1)\n' +
        '  --fixed-cedulas    Usa cédulas fijas de ejemplo en lugar de sufijo único por corrida'
      );
      process.exit(0);
    }
  }
  return opts;
}

async function main() {
  const opts = parseCliArgs(process.argv.slice(2));
  console.log(`[QR HID SIM] Base=${opts.baseUrl} | unit=${opts.unit} | route=${opts.route}`);

  const seedNum = opts.fixedCedulas ? 111222 : Number(String(Date.now()).slice(-6));
  const users = [
    { nombres: 'Maria', apellidos: 'Gonzalez', cedula: String(20000000 + seedNum), rol: 'pasajero' },
    { nombres: 'Carlos', apellidos: 'Mendoza', cedula: String(26000000 + seedNum), rol: 'estudiante' },
    { nombres: 'Rosa', apellidos: 'Fernandez', cedula: String(8000000 + seedNum), rol: 'adulto_mayor' },
  ];

  // Snapshot inicial de aforo
  const beforeRes = await apiJson(opts.baseUrl, `/api/v1/unidades/${encodeURIComponent(opts.unit)}/aforo`);
  const beforeAforo = beforeRes.ok ? (extractAforoActual(beforeRes.json) ?? 0) : 0;
  console.log(`[INFO] Aforo inicial en ${opts.unit}: ${beforeAforo} (HTTP ${beforeRes.status})`);

  let expectedAforo = beforeAforo;
  const scannedPasses = [];

  // 1. Generar MUNC2 para los 3 perfiles, simular ráfaga HID, validar firma y abordar (201)
  for (const user of users) {
    const token = makeToken(user, opts.secret);
    const scannedRaw = simulateHidBurst(token);
    assert(scannedRaw === token, `Ráfaga HID no reconstruyó el token para ${user.rol}`);

    const parsed = readToken(scannedRaw, { secretKey: opts.secret });
    assert(parsed.ok === true && parsed.version === 'MUNC2', `Token MUNC2 inválido: ${JSON.stringify(parsed)}`);

    const perfil = roleToTariffProfile(user.rol);
    const res = await apiJson(opts.baseUrl, '/api/v1/viajes/abordar', {
      method: 'POST',
      body: {
        unidad_id: opts.unit,
        ruta_id: opts.route,
        pasajero_id: parsed.payload.i,
        perfil_tarifario: perfil,
        metodo_validacion: 'QR_HID',
      },
    });

    assert(res.status === 201, `Abordaje (${perfil}) esperaba 201, recibido ${res.status}: ${res.text}`);
    expectedAforo += 1;
    const reportedAforo = extractAforoActual(res.json);
    if (reportedAforo !== null) {
      assert(
        reportedAforo === expectedAforo,
        `aforo_actual esperado=${expectedAforo}, recibido=${reportedAforo} (${res.text})`
      );
    }

    scannedPasses.push({ user, token, parsed, perfil });
    console.log(
      `[PASS 1] Abordaje ${perfil} (${parsed.payload.i}) -> HTTP ${res.status} | ` +
      `aforo_actual=${reportedAforo ?? expectedAforo}`
    );
  }

  // 2. Re-escaneo inmediato del mismo pasajero -> 409 DUPLICATE_BOARDING
  const firstPass = scannedPasses[0];
  const dupRaw = simulateHidBurst(firstPass.token);
  const dupParsed = readToken(dupRaw, { secretKey: opts.secret });
  assert(dupParsed.ok === true, 'Token duplicado debería ser sintácticamente válido');

  const dupRes = await apiJson(opts.baseUrl, '/api/v1/viajes/abordar', {
    method: 'POST',
    body: {
      unidad_id: opts.unit,
      ruta_id: opts.route,
      pasajero_id: dupParsed.payload.i,
      perfil_tarifario: firstPass.perfil,
      metodo_validacion: 'QR_HID',
    },
  });
  assert(dupRes.status === 409, `Re-escaneo inmediato esperaba 409, recibido ${dupRes.status}: ${dupRes.text}`);
  console.log(
    `[PASS 2] Re-escaneo inmediato (${dupParsed.payload.i}) rechazado -> HTTP ${dupRes.status} ` +
    `(${dupRes.json?.code || dupRes.json?.error || 'DUPLICATE_BOARDING'})`
  );

  // 3. Token con firma alterada -> rechazado localmente ANTES de llamar al backend
  const tamperedToken = tamperSignature(firstPass.token);
  const tamperedRaw = simulateHidBurst(tamperedToken);
  assert(tamperedRaw === tamperedToken, 'Ráfaga HID debería capturar la cadena MUNC2 alterada');
  const tamperedCheck = readToken(tamperedRaw, { secretKey: opts.secret });
  assert(
    tamperedCheck.ok === false && tamperedCheck.code === 'firma',
    `Firma alterada debía rechazarse localmente con code='firma', recibido: ${JSON.stringify(tamperedCheck)}`
  );
  console.log(`[PASS 3] Firma alterada rechazada localmente (sin llamada HTTP) -> code=${tamperedCheck.code}`);

  // 4. Consulta GET /api/v1/unidades/:unit/aforo confirmando aforo actualizado
  const afterRes = await apiJson(opts.baseUrl, `/api/v1/unidades/${encodeURIComponent(opts.unit)}/aforo`);
  assert(afterRes.status === 200, `GET aforo esperaba 200, recibido ${afterRes.status}: ${afterRes.text}`);
  const afterAforo = extractAforoActual(afterRes.json);
  assert(
    afterAforo !== null && afterAforo >= expectedAforo,
    `Se esperaba aforo_actual >= ${expectedAforo}, recibido=${afterAforo} (${afterRes.text})`
  );
  console.log(`[PASS 4] GET /api/v1/unidades/${opts.unit}/aforo -> HTTP 200 | aforo_actual=${afterAforo}`);
  console.log('\n[QR HID SIM] Todas las pruebas (4/4) aprobadas.');
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  main().catch((err) => {
    console.error('[QR HID SIM] Fallo:', err instanceof Error ? err.message : err);
    process.exit(1);
  });
}
