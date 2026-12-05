/**
 * Suite E2E Pre-Unidad — Gate Obligatorio (7 pruebas secuenciales).
 * Verifica el flujo completo Hardware BLE GPS + Cola Offline + Lector QR HID MUNC2 + Aforo
 * con dos sesiones independientes (Conductor A y Pasajero B).
 *
 * Cero dependencias externas (Node ESM + fetch nativo + node:crypto).
 *
 * Uso:
 *   node scripts/verify_unidad_e2e.mjs
 *   ROUTAPP_BASE_URL=https://rutapp-web-production.up.railway.app node scripts/verify_unidad_e2e.mjs
 */

import {
  buildGpsFixPayload,
  decodeBusGpsPacket,
  encodeBusGpsPacket,
  formatPacketHex,
} from './simulate_gps_ble.mjs';
import {
  DEFAULT_QR_SECRET,
  extractAforoActual,
  makeToken,
  readToken,
  simulateHidBurst,
} from './simulate_qr_hid.mjs';

const BASE_URL = (process.env.RUTAPP_BASE_URL || process.env.ROUTAPP_BASE_URL || 'http://127.0.0.1:8000').replace(/\/+$/, '');
const UNIT_ID = process.env.RUTAPP_UNIT_ID || process.env.ROUTAPP_UNIT_ID || 'U-01';
const ROUTE_ID = process.env.RUTAPP_ROUTE_ID || process.env.ROUTAPP_ROUTE_ID || 'R1';
const QR_SECRET = process.env.RUTAPP_QR_SECRET || process.env.ROUTAPP_QR_SECRET || DEFAULT_QR_SECRET;

const CONDUCTOR_CREDS = {
  correo: process.env.RUTAPP_CONDUCTOR_EMAIL || process.env.ROUTAPP_CONDUCTOR_EMAIL || 'conductor@rutapp.ve',
  password: process.env.RUTAPP_CONDUCTOR_PASS || process.env.ROUTAPP_CONDUCTOR_PASS || 'RutApp2026!',
};

const PASAJERO_CREDS = {
  correo: process.env.RUTAPP_PASAJERO_EMAIL || process.env.ROUTAPP_PASAJERO_EMAIL || 'pasajero@rutapp.ve',
  password: process.env.RUTAPP_PASAJERO_PASS || process.env.ROUTAPP_PASAJERO_PASS || 'RutApp2026!',
};

const PLAZA_VENEZUELA = {
  lat: 10.4965,
  lon: -66.8835,
  speedKmh: 20.0,
  heading: 92.5,
  flag: 2,
  seq: 42,
};

function assert(condition, message) {
  if (!condition) {
    throw new Error(message);
  }
}

class CookieJar {
  constructor() {
    this.cookies = new Map();
  }

  updateFromResponse(res) {
    const setCookies = typeof res.headers.getSetCookie === 'function'
      ? res.headers.getSetCookie()
      : (res.headers.get('set-cookie') ? [res.headers.get('set-cookie')] : []);

    for (const raw of setCookies) {
      if (!raw) continue;
      const [pair] = raw.split(';');
      const eq = pair.indexOf('=');
      if (eq === -1) continue;
      const name = pair.slice(0, eq).trim();
      const val = pair.slice(eq + 1).trim();
      if (!val || /max-age=0/i.test(raw)) {
        this.cookies.delete(name);
      } else {
        this.cookies.set(name, val);
      }
    }
  }

  header() {
    if (!this.cookies.size) return '';
    return Array.from(this.cookies.entries())
      .map(([k, v]) => `${k}=${v}`)
      .join('; ');
  }
}

async function request(path, { method = 'GET', body, jar } = {}) {
  const headers = { Accept: 'application/json' };
  const cookieHeader = jar?.header();
  if (cookieHeader) headers.Cookie = cookieHeader;

  let payload;
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }

  const res = await fetch(`${BASE_URL}${path}`, {
    method,
    headers,
    body: payload,
  });
  jar?.updateFromResponse(res);

  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }
  return { status: res.status, ok: res.ok, json, text };
}

async function runCheck(name, fn) {
  try {
    const info = await fn();
    console.log(`[PASS] ${name}${info ? ` (${info})` : ''}`);
    return true;
  } catch (err) {
    console.error(`[FAIL] ${name}: ${err instanceof Error ? err.message : String(err)}`);
    return false;
  }
}

function extractHistoryEvents(json) {
  if (Array.isArray(json)) return json;
  if (!json || typeof json !== 'object') return null;
  if (Array.isArray(json.events)) return json.events;
  if (Array.isArray(json.history)) return json.history;
  if (Array.isArray(json.points)) return json.points;
  if (Array.isArray(json.data)) return json.data;
  return null;
}

async function main() {
  console.log(`Ejecutando Suite E2E Pre-Unidad contra ${BASE_URL} (unidad=${UNIT_ID}, ruta=${ROUTE_ID}) ...\n`);
  const results = [];

  const conductorJar = new CookieJar();
  const pasajeroJar = new CookieJar();
  let pasajeroUser = null;

  // 1. Salud & Proxy
  results.push(await runCheck('1. Salud & Proxy: GET /api/health -> 200 ok: true', async () => {
    const h = await request('/api/health');
    assert(h.status === 200 && h.json?.ok === true, `/api/health devolvió ${h.status}: ${h.text}`);
    return `status=${h.status}`;
  }));

  // 2. Auth Dual (Conductor A + Pasajero B en 2 CookieJar separados)
  results.push(await runCheck('2. Auth Dual: login conductor@rutapp.ve y pasajero@rutapp.ve (CookieJars separados)', async () => {
    const loginA = await request('/api/auth/login', {
      method: 'POST',
      body: CONDUCTOR_CREDS,
      jar: conductorJar,
    });
    assert(loginA.status === 200 && loginA.json?.ok === true, `Login conductor falló (${loginA.status}): ${loginA.text}`);
    assert(
      loginA.json?.user?.es_parada === false,
      `Conductor esperaba es_parada === false, recibido: ${loginA.json?.user?.es_parada}`
    );
    assert(conductorJar.cookies.size > 0, 'Sesión Conductor A no recibió cookie');

    const loginB = await request('/api/auth/login', {
      method: 'POST',
      body: PASAJERO_CREDS,
      jar: pasajeroJar,
    });
    assert(loginB.status === 200 && loginB.json?.ok === true, `Login pasajero falló (${loginB.status}): ${loginB.text}`);
    assert(
      loginB.json?.user?.es_parada === false,
      `Pasajero esperaba es_parada === false, recibido: ${loginB.json?.user?.es_parada}`
    );
    assert(pasajeroJar.cookies.size > 0, 'Sesión Pasajero B no recibió cookie');
    assert(
      conductorJar.header() !== pasajeroJar.header(),
      'Las cookies de Conductor A y Pasajero B deberían ser sesiones distintas'
    );

    pasajeroUser = loginB.json?.user || null;
    return '2 sesiones activas, es_parada=false';
  }));

  // 3. P0 — Paquete BLE 15 bytes + CRC-8 -> POST /api/gps/fix (Sesión Conductor A)
  results.push(await runCheck(`3. P0 BLE 15 bytes CRC-8 -> POST /api/gps/fix (${UNIT_ID}, Conductor A)`, async () => {
    const packet = encodeBusGpsPacket(PLAZA_VENEZUELA);
    assert(packet.length === 15, `Se esperaba paquete de 15 bytes, generado: ${packet.length}`);

    const decoded = decodeBusGpsPacket(packet);
    assert(decoded.ok === true && decoded.tieneFix === true, `Decodificación BLE falló: ${JSON.stringify(decoded)}`);
    assert(decoded.acc === 3, `Flag 2 debía producir acc=3, recibido: ${decoded.acc}`);

    const fixBody = buildGpsFixPayload(decoded, { unitId: UNIT_ID, routeName: ROUTE_ID });
    const res = await request('/api/gps/fix', {
      method: 'POST',
      body: fixBody,
      jar: conductorJar,
    });
    assert(res.status === 200 && res.json?.ok === true, `POST /api/gps/fix falló (${res.status}): ${res.text}`);
    return `source=${res.json?.source || 'unknown'}, hex=${formatPacketHex(packet)}`;
  }));

  // 4. P0 — Visibilidad por otro usuario: GET /api/gps/live?unit_id=U-01 (Sesión Pasajero B)
  results.push(await runCheck(`4. P0 Visibilidad cruzada: GET /api/gps/live?unit_id=${UNIT_ID} (Pasajero B)`, async () => {
    const res = await request(`/api/gps/live?unit_id=${encodeURIComponent(UNIT_ID)}`, {
      jar: pasajeroJar,
    });
    assert(res.status === 200 && res.json?.ok === true, `GET /api/gps/live falló (${res.status}): ${res.text}`);
    assert(Array.isArray(res.json?.units), `Respuesta no contiene arreglo units: ${res.text}`);

    const unit = res.json.units.find((u) => u && u.unit_id === UNIT_ID);
    assert(unit, `Unidad ${UNIT_ID} no encontrada en /api/gps/live: ${res.text}`);

    const latDiff = Math.abs(Number(unit.lat) - PLAZA_VENEZUELA.lat);
    const lonDiff = Math.abs(Number(unit.lon) - PLAZA_VENEZUELA.lon);
    assert(latDiff < 0.0001, `Latitud fuera de tolerancia: esperada ${PLAZA_VENEZUELA.lat}, recibida ${unit.lat}`);
    assert(lonDiff < 0.0001, `Longitud fuera de tolerancia: esperada ${PLAZA_VENEZUELA.lon}, recibida ${unit.lon}`);
    assert(unit.stale === false, `Se esperaba stale === false, recibido: ${unit.stale}`);

    return `source=${res.json?.source || 'unknown'}, lat=${unit.lat}, lon=${unit.lon}, stale=${unit.stale}`;
  }));

  // 5. P0 — Respaldo Cola Offline: POST /api/telemetry/batch (con queuedAt) + GET /api/gps/history/U-01
  results.push(await runCheck(`5. P0 Cola Offline: POST /api/telemetry/batch (queuedAt) + GET /api/gps/history/${UNIT_ID}`, async () => {
    const nowIso = new Date().toISOString();
    const batchRes = await request('/api/telemetry/batch', {
      method: 'POST',
      jar: conductorJar,
      body: {
        records: [
          {
            unit_id: UNIT_ID,
            event_type: 'gps_fix',
            payload: {
              unit_id: UNIT_ID,
              lat: 10.4966,
              lon: -66.8830,
              speed_ms: 5.56,
              speed_kmh: 20.0,
              heading: 93.0,
              accuracy_m: 3,
              src: 'ble_bus_gps',
              hardware: 'BUS_GPS',
              recorded_at: nowIso,
            },
            recorded_at: nowIso,
            queuedAt: nowIso,
          },
        ],
      },
    });
    assert(
      batchRes.status === 201 || batchRes.status === 202,
      `POST /api/telemetry/batch esperaba 201 o 202 (nunca 400), recibido ${batchRes.status}: ${batchRes.text}`
    );

    const histRes = await request(`/api/gps/history/${encodeURIComponent(UNIT_ID)}?limit=20`, {
      jar: pasajeroJar,
    });
    assert(histRes.status === 200, `GET /api/gps/history/${UNIT_ID} falló (${histRes.status}): ${histRes.text}`);
    const events = extractHistoryEvents(histRes.json);
    assert(
      Array.isArray(events) && events.length >= 1,
      `GET /api/gps/history/${UNIT_ID} no devolvió eventos registrados: ${histRes.text}`
    );
    return `batch=${batchRes.status}, history_events=${events.length}`;
  }));

  // 6. P1 — QR MUNC2 + POST /api/v1/viajes/abordar (201) + reintento inmediato (409) + aforo >= 1 (Pasajero B)
  results.push(await runCheck('6. P1 QR MUNC2: abordar 201 -> duplicado 409 -> aforo >= 1 (Pasajero B)', async () => {
    const uniqueCed = String(20000000 + Number(String(Date.now()).slice(-6)));
    const token = makeToken(
      {
        nombres: pasajeroUser?.nombres || pasajeroUser?.nombre || 'Pasajero',
        apellidos: pasajeroUser?.apellidos || 'Prueba',
        cedula: uniqueCed,
        rol: 'pasajero',
      },
      QR_SECRET
    );

    const rawScanned = simulateHidBurst(token);
    assert(rawScanned === token, 'Simulación HID no reconstruyó el token MUNC2');

    const parsed = readToken(rawScanned, { secretKey: QR_SECRET });
    assert(parsed.ok === true && parsed.version === 'MUNC2', `Validación local MUNC2 falló: ${JSON.stringify(parsed)}`);

    const boardBody = {
      unidad_id: UNIT_ID,
      ruta_id: ROUTE_ID,
      pasajero_id: parsed.payload.i,
      perfil_tarifario: 'GENERAL',
      metodo_validacion: 'QR_HID',
    };

    const board1 = await request('/api/v1/viajes/abordar', {
      method: 'POST',
      body: boardBody,
      jar: conductorJar,
    });
    assert(board1.status === 201, `Primer abordaje esperaba 201, recibido ${board1.status}: ${board1.text}`);

    const board2 = await request('/api/v1/viajes/abordar', {
      method: 'POST',
      body: boardBody,
      jar: conductorJar,
    });
    assert(board2.status === 409, `Reintento inmediato esperaba 409, recibido ${board2.status}: ${board2.text}`);

    const aforoRes = await request(`/api/v1/unidades/${encodeURIComponent(UNIT_ID)}/aforo`, {
      jar: pasajeroJar,
    });
    assert(aforoRes.status === 200, `GET aforo falló (${aforoRes.status}): ${aforoRes.text}`);
    const aforoActual = extractAforoActual(aforoRes.json);
    assert(
      aforoActual !== null && aforoActual >= 1,
      `Se esperaba aforo_actual >= 1, recibido=${aforoActual} (${aforoRes.text})`
    );

    return `pasajero_id=${parsed.payload.i}, aforo_actual=${aforoActual}`;
  }));

  // 7. Limpieza post-prueba: finalizar-ciclo + logout en ambas sesiones
  results.push(await runCheck(`7. Limpieza: finalizar-ciclo ${UNIT_ID} (aforo=0) y logout en ambas sesiones`, async () => {
    const fin = await request(`/api/v1/unidades/${encodeURIComponent(UNIT_ID)}/finalizar-ciclo`, {
      method: 'POST',
      body: {},
      jar: conductorJar,
    });
    assert(fin.ok, `POST /api/v1/unidades/${UNIT_ID}/finalizar-ciclo falló (${fin.status}): ${fin.text}`);

    const aforoAfter = await request(`/api/v1/unidades/${encodeURIComponent(UNIT_ID)}/aforo`, {
      jar: conductorJar,
    });
    assert(aforoAfter.status === 200, `GET aforo post-ciclo falló (${aforoAfter.status}): ${aforoAfter.text}`);
    const aforoVal = extractAforoActual(aforoAfter.json);
    assert(aforoVal === 0, `Se esperaba aforo_actual === 0 tras finalizar-ciclo, recibido=${aforoVal} (${aforoAfter.text})`);

    const outA = await request('/api/auth/logout', { method: 'POST', body: {}, jar: conductorJar });
    assert(outA.status === 200 && outA.json?.ok === true, `Logout Conductor A falló (${outA.status}): ${outA.text}`);

    const outB = await request('/api/auth/logout', { method: 'POST', body: {}, jar: pasajeroJar });
    assert(outB.status === 200 && outB.json?.ok === true, `Logout Pasajero B falló (${outB.status}): ${outB.text}`);

    return 'aforo_actual=0, 2 logouts OK';
  }));

  const passed = results.filter(Boolean).length;
  console.log(`\nResultado E2E Pre-Unidad: ${passed}/${results.length} pruebas aprobadas.`);
  if (passed !== results.length) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error('Error fatal en verify_unidad_e2e.mjs:', err);
  process.exit(1);
});
