/**
 * Rutas Express de Telemetría GPS en Vivo e Histórico (/api/gps/*).
 * Contrato: docs/integracion-unidad/01_CONTRATO_HARDWARE_GPS_QR.md (Sección 2).
 */
import express from 'express';
import { supabaseRequest } from '../lib/supabase.js';

const MAX_HISTORY_PER_UNIT = 200;
const STALE_THRESHOLD_MS = 60_000;

const liveCache = new Map();
const historyCache = new Map();

function toFiniteNumber(value) {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function normalizeRecordedAt(value) {
  if (value) {
    const d = new Date(value);
    if (!Number.isNaN(d.getTime())) return d.toISOString();
  }
  return new Date().toISOString();
}

function round(value, decimals = 2) {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

function pushHistoryCache(unitId, eventRow) {
  const list = historyCache.get(unitId) || [];
  list.unshift(eventRow);
  list.sort((a, b) => Date.parse(b.recorded_at) - Date.parse(a.recorded_at));
  if (list.length > MAX_HISTORY_PER_UNIT) {
    list.length = MAX_HISTORY_PER_UNIT;
  }
  historyCache.set(unitId, list);
}

function enrichLiveUnit(row, nowMs = Date.now(), occupancyService = null) {
  const speedMsRaw = toFiniteNumber(row.speed_ms);
  const speedMs = speedMsRaw !== null ? speedMsRaw : 0;
  const speedKmh = round(speedMs * 3.6, 2);
  const recordedMs = Date.parse(row.recorded_at || row.updated_at || '');
  const diffMs = Number.isFinite(recordedMs) ? nowMs - recordedMs : Infinity;
  const ageSec = Number.isFinite(diffMs) ? Math.max(0, Math.round(diffMs / 1000)) : 0;
  const stale = !Number.isFinite(diffMs) || diffMs > STALE_THRESHOLD_MS;

  let occupancyAboard = row.occupancy_aboard != null ? Number(row.occupancy_aboard) : null;
  let occupancyCapacity = row.occupancy_capacity != null ? Number(row.occupancy_capacity) : null;

  if (occupancyService && typeof occupancyService.snapshot === 'function') {
    try {
      const snap = occupancyService.snapshot(row.unit_id);
      occupancyAboard = snap.aforo_actual;
      occupancyCapacity = snap.capacidad_total;
    } catch {
      // Unidad no registrada en occupancyService
    }
  }

  return {
    unit_id: String(row.unit_id),
    lat: Number(row.lat),
    lon: Number(row.lon),
    speed_ms: round(speedMs, 3),
    speed_kmh: speedKmh,
    heading: toFiniteNumber(row.heading) ?? 0,
    accuracy_m: toFiniteNumber(row.accuracy_m),
    src: row.src || 'ble_bus_gps',
    route_name: row.route_name ?? null,
    occupancy_aboard: occupancyAboard,
    occupancy_capacity: occupancyCapacity,
    recorded_at: row.recorded_at,
    updated_at: row.updated_at || row.recorded_at,
    age_sec: ageSec,
    stale
  };
}

/**
 * Valida, almacena en caché local y persiste en Supabase un fix GPS individual.
 * Reutilizado por POST /api/gps/fix y POST /api/telemetry/batch.
 */
export async function recordGpsFix(rawFix = {}, { occupancyService = null, updateLive = true } = {}) {
  const unitId = typeof rawFix.unit_id === 'string' ? rawFix.unit_id.trim() : '';
  const lat = toFiniteNumber(rawFix.lat);
  const lon = toFiniteNumber(rawFix.lon !== undefined ? rawFix.lon : rawFix.lng);

  if (!unitId) {
    const err = new Error('Campo unit_id requerido (string no vacío).');
    err.status = 400;
    throw err;
  }
  if (lat === null || lat < -90 || lat > 90) {
    const err = new Error('Campo lat inválido. Debe ser un número finito en [-90, 90].');
    err.status = 400;
    throw err;
  }
  if (lon === null || lon < -180 || lon > 180) {
    const err = new Error('Campo lon inválido. Debe ser un número finito en [-180, 180].');
    err.status = 400;
    throw err;
  }

  const rawSpeedMs = toFiniteNumber(rawFix.speed_ms);
  const rawSpeedKmh = toFiniteNumber(rawFix.speed_kmh);
  let speedMs = 0;
  let speedKmh = 0;
  if (rawSpeedMs !== null) {
    speedMs = Math.max(0, rawSpeedMs);
    speedKmh = rawSpeedKmh !== null ? Math.max(0, rawSpeedKmh) : speedMs * 3.6;
  } else if (rawSpeedKmh !== null) {
    speedKmh = Math.max(0, rawSpeedKmh);
    speedMs = speedKmh / 3.6;
  }

  const heading = toFiniteNumber(rawFix.heading);
  const accuracyM = toFiniteNumber(rawFix.accuracy_m);
  const src = typeof rawFix.src === 'string' && rawFix.src.trim() ? rawFix.src.trim() : 'ble_bus_gps';
  const routeName =
    typeof rawFix.route_name === 'string' && rawFix.route_name.trim() ? rawFix.route_name.trim() : null;
  const recordedAt = normalizeRecordedAt(rawFix.recorded_at);
  const updatedAt = new Date().toISOString();

  let occupancyAboard = null;
  let occupancyCapacity = null;
  if (occupancyService && typeof occupancyService.snapshot === 'function') {
    try {
      const snap = occupancyService.snapshot(unitId);
      occupancyAboard = snap.aforo_actual;
      occupancyCapacity = snap.capacidad_total;
    } catch {
      // Unidad no registrada en occupancyService; continuar sin fallar
    }
  }

  const liveRow = {
    unit_id: unitId,
    lat,
    lon,
    speed_ms: round(speedMs, 3),
    heading,
    accuracy_m: accuracyM,
    src,
    route_name: routeName,
    occupancy_aboard: occupancyAboard,
    occupancy_capacity: occupancyCapacity,
    recorded_at: recordedAt,
    updated_at: updatedAt
  };

  const eventRow = {
    unit_id: unitId,
    lat,
    lon,
    speed_ms: round(speedMs, 3),
    heading,
    accuracy_m: accuracyM,
    src,
    recorded_at: recordedAt
  };

  if (updateLive) {
    const prev = liveCache.get(unitId);
    if (!prev || Date.parse(recordedAt) >= Date.parse(prev.recorded_at)) {
      liveCache.set(unitId, liveRow);
    }
  }
  pushHistoryCache(unitId, { ...eventRow, received_at: updatedAt });

  let source = 'memory-fallback';
  let persistedUnit = liveRow;

  try {
    const requests = [];
    if (updateLive) {
      requests.push(
        supabaseRequest('/rest/v1/gps_live_units?on_conflict=unit_id', {
          method: 'POST',
          headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
          body: liveRow
        })
      );
    } else {
      requests.push(Promise.resolve({ ok: true, skipped: true }));
    }

    requests.push(
      supabaseRequest('/rest/v1/gps_telemetry_events', {
        method: 'POST',
        headers: { Prefer: 'return=minimal' },
        body: eventRow
      })
    );

    const [upsertRes, insertRes] = await Promise.all(requests);
    if (upsertRes.ok && insertRes.ok) {
      source = 'supabase';
      if (Array.isArray(upsertRes.data) && upsertRes.data[0]) {
        persistedUnit = upsertRes.data[0];
        if (updateLive) liveCache.set(unitId, persistedUnit);
      }
    }
  } catch {
    // Mantener source = 'memory-fallback' sin interrumpir telemetría en vivo
  }

  if (updateLive && occupancyService && occupancyService.units?.has(unitId)) {
    Promise.resolve()
      .then(() =>
        occupancyService.procesarTelemetria(unitId, {
          lat,
          lng: lon,
          velocidad_kmh: round(speedKmh, 2),
          timestamp: recordedAt
        })
      )
      .catch(() => {});
  }

  return {
    ok: true,
    source,
    unit: {
      unit_id: persistedUnit.unit_id,
      lat: Number(persistedUnit.lat),
      lon: Number(persistedUnit.lon),
      speed_ms: toFiniteNumber(persistedUnit.speed_ms) ?? round(speedMs, 3),
      speed_kmh: round((toFiniteNumber(persistedUnit.speed_ms) ?? speedMs) * 3.6, 2),
      heading: toFiniteNumber(persistedUnit.heading),
      accuracy_m: toFiniteNumber(persistedUnit.accuracy_m),
      src: persistedUnit.src || src,
      route_name: persistedUnit.route_name ?? routeName,
      occupancy_aboard: persistedUnit.occupancy_aboard ?? occupancyAboard,
      occupancy_capacity: persistedUnit.occupancy_capacity ?? occupancyCapacity,
      recorded_at: persistedUnit.recorded_at || recordedAt,
      updated_at: persistedUnit.updated_at || updatedAt
    }
  };
}

export function createGpsRouter({ occupancyService = null } = {}) {
  const router = express.Router();

  router.post('/fix', async (req, res) => {
    try {
      const result = await recordGpsFix(req.body || {}, { occupancyService });
      return res.status(200).json(result);
    } catch (err) {
      const status = err.status || 400;
      return res.status(status).json({ ok: false, error: err.message });
    }
  });

  router.get('/live', async (req, res) => {
    const unitIdFilter = typeof req.query.unit_id === 'string' ? req.query.unit_id.trim() : '';
    const rawMaxAge = req.query.max_age_sec;
    let maxAgeSec = 300;
    if (rawMaxAge !== undefined && rawMaxAge !== '') {
      const parsed = Number(rawMaxAge);
      if (Number.isFinite(parsed) && parsed >= 0) {
        maxAgeSec = parsed;
      }
    }

    const nowMs = Date.now();
    let source = 'memory-fallback';
    let rows = null;

    try {
      const params = ['select=*', 'order=updated_at.desc'];
      if (unitIdFilter) {
        params.push(`unit_id=eq.${encodeURIComponent(unitIdFilter)}`);
      }
      const dbRes = await supabaseRequest(`/rest/v1/gps_live_units?${params.join('&')}`);
      if (dbRes.ok && Array.isArray(dbRes.data)) {
        source = 'supabase';
        rows = dbRes.data;
      }
    } catch {
      rows = null;
    }

    if (!rows) {
      rows = Array.from(liveCache.values())
        .filter((row) => !unitIdFilter || row.unit_id === unitIdFilter)
        .sort((a, b) => Date.parse(b.updated_at || b.recorded_at) - Date.parse(a.updated_at || a.recorded_at));
    }

    const units = rows
      .map((row) => enrichLiveUnit(row, nowMs, source === 'memory-fallback' ? occupancyService : null))
      .filter((u) => maxAgeSec === 0 || u.age_sec <= maxAgeSec);

    return res.status(200).json({
      ok: true,
      source,
      server_time: new Date(nowMs).toISOString(),
      units
    });
  });

  router.get('/history/:unitId', async (req, res) => {
    const unitId = String(req.params.unitId || '').trim();
    if (!unitId) {
      return res.status(400).json({ ok: false, error: 'unitId requerido.' });
    }

    const rawLimit = toFiniteNumber(req.query.limit);
    const limit = rawLimit !== null ? Math.min(200, Math.max(1, Math.trunc(rawLimit))) : 50;

    let source = 'memory-fallback';
    let events = null;

    try {
      const dbRes = await supabaseRequest(
        `/rest/v1/gps_telemetry_events?unit_id=eq.${encodeURIComponent(unitId)}&order=recorded_at.desc&limit=${limit}`
      );
      if (dbRes.ok && Array.isArray(dbRes.data)) {
        source = 'supabase';
        events = dbRes.data;
      }
    } catch {
      events = null;
    }

    if (!events) {
      events = (historyCache.get(unitId) || []).slice(0, limit);
    }

    return res.status(200).json({
      ok: true,
      source,
      unit_id: unitId,
      events
    });
  });

  return router;
}
