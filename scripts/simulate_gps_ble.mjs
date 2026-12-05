/**
 * Simulador de Hardware GPS BLE (`BUS_GPS` — ESP32 + NEO-M8N).
 * Implementa el protocolo binario de 15 bytes Little-Endian + CRC-8 Dallas/Maxim
 * definido en docs/integracion-unidad/01_CONTRATO_HARDWARE_GPS_QR.md.
 *
 * Uso:
 *   node scripts/simulate_gps_ble.mjs
 *   node scripts/simulate_gps_ble.mjs --unit U-01 --interval 2000 --count 10 --verify-crc
 *   ROUTAPP_BASE_URL=https://rutapp-web-production.up.railway.app node scripts/simulate_gps_ble.mjs --count 0
 */

import { pathToFileURL } from 'node:url';

export const BUS_GPS_BLE_NAME = 'BUS_GPS';
export const BUS_GPS_SERVICE_UUID = '6e400001-b5a3-f393-e0a9-e50e24dcca9e';
export const BUS_GPS_TX_CHAR_UUID = '6e400003-b5a3-f393-e0a9-e50e24dcca9e';

export const BUS_GPS_FLAGS = Object.freeze({
  0: 'SIN FIX',
  1: 'FIX OK',
  2: 'ALTA PRECISIÓN',
});

/**
 * Ruta realista en Caracas (10 waypoints):
 * Plaza Venezuela -> Sabana Grande -> Chacaíto -> Chacao -> Altamira -> Los Dos Caminos
 */
export const CARACAS_ROUTE_WAYPOINTS = Object.freeze([
  { name: 'Plaza Venezuela', lat: 10.4965, lon: -66.8835, speedKmh: 18.5, heading: 92.0, flag: 2 },
  { name: 'Sabana Grande Oeste', lat: 10.4956, lon: -66.8780, speedKmh: 22.0, heading: 95.5, flag: 2 },
  { name: 'Sabana Grande Este', lat: 10.4944, lon: -66.8725, speedKmh: 25.4, heading: 98.0, flag: 2 },
  { name: 'Chacaíto', lat: 10.4926, lon: -66.8672, speedKmh: 16.0, heading: 88.5, flag: 2 },
  { name: 'El Rosal', lat: 10.4932, lon: -66.8615, speedKmh: 28.5, heading: 85.0, flag: 2 },
  { name: 'Chacao', lat: 10.4945, lon: -66.8555, speedKmh: 24.0, heading: 82.0, flag: 1 },
  { name: 'Altamira', lat: 10.4962, lon: -66.8492, speedKmh: 19.5, heading: 84.5, flag: 2 },
  { name: 'Los Palos Grandes', lat: 10.4968, lon: -66.8435, speedKmh: 31.0, heading: 91.0, flag: 2 },
  { name: 'Parque del Este (Miranda)', lat: 10.4964, lon: -66.8378, speedKmh: 27.5, heading: 93.0, flag: 2 },
  { name: 'Los Dos Caminos', lat: 10.4960, lon: -66.8320, speedKmh: 14.0, heading: 90.0, flag: 2 },
]);

/**
 * CRC-8 Dallas/Maxim (polinomio reflejado 0x8C, init 0x00).
 * Idéntico a apps/routapp/public/sistema/js/legacy-modules/telemetry.js.
 */
export function crc8Dallas(bytes) {
  let crc = 0;
  for (let i = 0; i < bytes.length; i++) {
    crc ^= bytes[i] & 0xff;
    for (let bit = 0; bit < 8; bit++) {
      crc = (crc & 0x01) ? ((crc >>> 1) ^ 0x8c) : (crc >>> 1);
    }
  }
  return crc & 0xff;
}

/**
 * Codifica un paquete binario BUS_GPS de 15 bytes Little-Endian + CRC-8 Dallas/Maxim.
 */
export function encodeBusGpsPacket({
  flag = 2,
  lat = 0,
  lon = 0,
  speedKmh = 0,
  heading = 0,
  seq = 0,
} = {}) {
  const bytes = new Uint8Array(15);
  const view = new DataView(bytes.buffer);

  const safeFlag = Number(flag) & 0xff;
  const latI = safeFlag > 0 ? Math.round(Number(lat) * 1e7) : 0;
  const lonI = safeFlag > 0 ? Math.round(Number(lon) * 1e7) : 0;
  const velU = safeFlag > 0 ? Math.max(0, Math.min(65535, Math.round(Number(speedKmh) * 10))) : 0;
  const normHeading = (((Number(heading) % 360) + 360) % 360);
  const rumboU = safeFlag > 0 ? Math.max(0, Math.min(3600, Math.round(normHeading * 10))) : 0;
  const safeSeq = Number(seq) & 0xff;

  view.setUint8(0, safeFlag);
  view.setInt32(1, latI, true);
  view.setInt32(5, lonI, true);
  view.setUint16(9, velU, true);
  view.setUint16(11, rumboU, true);
  view.setUint8(13, safeSeq);
  view.setUint8(14, crc8Dallas(bytes.subarray(0, 14)));

  return bytes;
}

/**
 * Decodifica y valida un paquete binario BUS_GPS de 15 bytes Little-Endian.
 * Idéntico a apps/routapp/public/sistema/js/legacy-modules/telemetry.js.
 */
export function decodeBusGpsPacket(input) {
  let view;
  let bytes;
  if (input instanceof DataView) {
    view = input;
    bytes = new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
  } else if (input instanceof Uint8Array) {
    bytes = input;
    view = new DataView(input.buffer, input.byteOffset, input.byteLength);
  } else if (ArrayBuffer.isView(input)) {
    bytes = new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
    view = new DataView(input.buffer, input.byteOffset, input.byteLength);
  } else {
    return { ok: false, error: 'formato' };
  }

  if (bytes.length !== 15) {
    return { ok: false, error: 'longitud', length: bytes.length };
  }

  const expectedCrc = crc8Dallas(bytes.subarray(0, 14));
  if (bytes[14] !== expectedCrc) {
    return { ok: false, error: 'crc', expected: expectedCrc, received: bytes[14] };
  }

  const flag = view.getUint8(0);
  const latI = view.getInt32(1, true);
  const lonI = view.getInt32(5, true);
  const velU = view.getUint16(9, true);
  const rumboU = view.getUint16(11, true);
  const seq = view.getUint8(13);

  const tieneFix = flag > 0;
  const lat = tieneFix ? latI / 1e7 : null;
  const lon = tieneFix ? lonI / 1e7 : null;
  const speedKmh = tieneFix ? velU / 10 : 0;
  const speed = tieneFix ? speedKmh / 3.6 : 0;
  const heading = tieneFix ? rumboU / 10 : 0;
  const acc = flag === 2 ? 3 : flag === 1 ? 10 : null;

  return {
    ok: true,
    tieneFix,
    flag,
    estado: BUS_GPS_FLAGS[flag] || `FLAG ${flag}`,
    lat,
    lon,
    speedKmh,
    speed,
    heading,
    acc,
    seq,
  };
}

export function formatPacketHex(bytes) {
  return Array.from(bytes, (b) => b.toString(16).toUpperCase().padStart(2, '0')).join(' ');
}

export function buildGpsFixPayload(decoded, { unitId = 'U-01', routeName = 'R1', recordedAt } = {}) {
  return {
    unit_id: String(unitId),
    lat: decoded.lat,
    lon: decoded.lon,
    speed_ms: Number(decoded.speed.toFixed(2)),
    speed_kmh: Number(decoded.speedKmh.toFixed(1)),
    heading: Number(decoded.heading.toFixed(1)),
    accuracy_m: decoded.acc,
    src: 'ble_bus_gps',
    hardware: BUS_GPS_BLE_NAME,
    route_name: String(routeName),
    seq: decoded.seq,
    recorded_at: recordedAt || new Date().toISOString(),
  };
}

export function runNegativeCrcChecks() {
  const sample = encodeBusGpsPacket({
    ...CARACAS_ROUTE_WAYPOINTS[0],
    seq: 1,
  });

  // Caso negativo 1: paquete truncado (14 bytes)
  const truncated = sample.subarray(0, 14);
  const resTruncated = decodeBusGpsPacket(truncated);
  if (resTruncated.ok || resTruncated.error !== 'longitud') {
    throw new Error(`Fallo prueba negativa (14 bytes): esperado error='longitud', recibido ${JSON.stringify(resTruncated)}`);
  }
  console.log(`[CRC-CHECK PASS] Paquete truncado (14 bytes) rechazado -> error=${resTruncated.error}, length=${resTruncated.length}`);

  // Caso negativo 2: paquete con 1 bit corrupto en payload
  const corrupted = new Uint8Array(sample);
  corrupted[4] ^= 0x01;
  const resCorrupted = decodeBusGpsPacket(corrupted);
  if (resCorrupted.ok || resCorrupted.error !== 'crc') {
    throw new Error(`Fallo prueba negativa (1 bit corrupto): esperado error='crc', recibido ${JSON.stringify(resCorrupted)}`);
  }
  console.log(
    `[CRC-CHECK PASS] Paquete con 1 bit corrupto rechazado -> error=${resCorrupted.error} ` +
    `(expected=0x${resCorrupted.expected.toString(16).toUpperCase().padStart(2, '0')}, ` +
    `received=0x${resCorrupted.received.toString(16).toUpperCase().padStart(2, '0')})`
  );
}

function parseCliArgs(argv) {
  const opts = {
    baseUrl: (process.env.RUTAPP_BASE_URL || process.env.ROUTAPP_BASE_URL || 'http://127.0.0.1:8000').replace(/\/+$/, ''),
    unit: 'U-01',
    route: 'R1',
    interval: 2000,
    count: 10,
    verifyCrc: false,
    onlyCrc: false,
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--unit' && argv[i + 1]) {
      opts.unit = argv[++i];
    } else if (arg === '--route' && argv[i + 1]) {
      opts.route = argv[++i];
    } else if (arg === '--base-url' && argv[i + 1]) {
      opts.baseUrl = argv[++i].replace(/\/+$/, '');
    } else if (arg === '--interval' && argv[i + 1]) {
      const n = Number(argv[++i]);
      if (Number.isFinite(n) && n >= 0) opts.interval = n;
    } else if (arg === '--count' && argv[i + 1]) {
      const n = Number(argv[++i]);
      if (Number.isFinite(n) && n >= 0) opts.count = Math.floor(n);
    } else if (arg === '--verify-crc') {
      opts.verifyCrc = true;
    } else if (arg === '--only-crc') {
      opts.verifyCrc = true;
      opts.onlyCrc = true;
    } else if (arg === '--help' || arg === '-h') {
      console.log(
        'Uso: node scripts/simulate_gps_ble.mjs [opciones]\n' +
        '  --base-url <url>   URL base (default: env ROUTAPP_BASE_URL o http://127.0.0.1:8000)\n' +
        '  --unit <id>        ID de unidad (default: U-01)\n' +
        '  --route <id>       Nombre/ID de ruta (default: R1)\n' +
        '  --interval <ms>    Intervalo entre paquetes en ms (default: 2000)\n' +
        '  --count <n>        Paquetes a enviar; 0 = bucle infinito (default: 10)\n' +
        '  --verify-crc       Ejecuta 2 casos negativos (14 bytes y 1 bit corrupto) al inicio\n' +
        '  --only-crc         Solo ejecuta los casos negativos CRC-8 y finaliza'
      );
      process.exit(0);
    }
  }
  return opts;
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function main() {
  const opts = parseCliArgs(process.argv.slice(2));
  console.log(
    `[BUS_GPS SIM] Base=${opts.baseUrl} | unit=${opts.unit} | route=${opts.route} | ` +
    `interval=${opts.interval}ms | count=${opts.count === 0 ? 'infinito' : opts.count}`
  );

  if (opts.verifyCrc) {
    runNegativeCrcChecks();
    if (opts.onlyCrc) return;
  }

  let stopped = false;
  process.on('SIGINT', () => {
    stopped = true;
    console.log('\n[BUS_GPS SIM] Detenido por usuario (SIGINT).');
  });

  let sent = 0;
  let seq = 0;

  while (!stopped && (opts.count === 0 || sent < opts.count)) {
    const wp = CARACAS_ROUTE_WAYPOINTS[sent % CARACAS_ROUTE_WAYPOINTS.length];
    const packet = encodeBusGpsPacket({
      flag: wp.flag,
      lat: wp.lat,
      lon: wp.lon,
      speedKmh: wp.speedKmh,
      heading: wp.heading,
      seq,
    });
    const hex = formatPacketHex(packet);
    const decoded = decodeBusGpsPacket(packet);

    if (!decoded.ok || !decoded.tieneFix) {
      throw new Error(`Paquete inválido generado en waypoint ${wp.name}: ${JSON.stringify(decoded)}`);
    }

    const payload = buildGpsFixPayload(decoded, {
      unitId: opts.unit,
      routeName: opts.route,
    });

    let status = 0;
    let source = 'n/a';
    let detail = '';

    try {
      const res = await fetch(`${opts.baseUrl}/api/gps/fix`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify(payload),
      });
      status = res.status;
      const text = await res.text();
      let json = null;
      try {
        json = text ? JSON.parse(text) : null;
      } catch {
        json = null;
      }
      source = json?.source || 'unknown';
      if (!res.ok) {
        detail = ` | body=${text.slice(0, 160)}`;
      }
    } catch (err) {
      detail = ` | network_error=${err instanceof Error ? err.message : String(err)}`;
    }

    console.log(
      `[#${sent + 1}] ${wp.name} | HEX: ${hex}\n` +
      `      lat=${decoded.lat.toFixed(6)} lon=${decoded.lon.toFixed(6)} ` +
      `vel=${decoded.speedKmh.toFixed(1)} km/h rumbo=${decoded.heading.toFixed(1)}° ` +
      `seq=${decoded.seq} -> HTTP ${status} source=${source}${detail}`
    );

    sent += 1;
    seq = (seq + 1) & 0xff;

    if (!stopped && (opts.count === 0 || sent < opts.count) && opts.interval > 0) {
      await sleep(opts.interval);
    }
  }

  console.log(`[BUS_GPS SIM] Finalizado. Paquetes transmitidos: ${sent}.`);
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  main().catch((err) => {
    console.error('[BUS_GPS SIM] Error fatal:', err);
    process.exit(1);
  });
}
