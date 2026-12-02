/**
 * Servicio determinístico de Aforo Transaccional (Sin cámaras 3D).
 * Migrado de movi-unc-piloto/backend/app/services/occupancy.py a Node ESM.
 */
import crypto from 'node:crypto';
import { supabaseRequest } from '../lib/supabase.js';

export const ESTADOS_VIAJE = Object.freeze({
  ABORDO_SIN_DESTINO: 'ABORDO_SIN_DESTINO',
  PARADA_SOLICITADA: 'PARADA_SOLICITADA',
  DESCENSO_CONFIRMADO: 'DESCENSO_CONFIRMADO'
});

export const PRIORITY_PROFILES = new Set(['ESTUDIANTE', 'ADULTO_MAYOR', 'DISCAPACIDAD']);
export const VALID_PROFILES = new Set(['GENERAL', 'ESTUDIANTE', 'ADULTO_MAYOR', 'DISCAPACIDAD']);
export const GEOFENCE_RADIUS_M = 35.0;
export const STOP_SPEED_KMH = 3.0;
export const STOP_DWELL_MS = 4000;
export const DUPLICATE_BOARDING_WINDOW_MS = 60_000;

export function haversineMeters(lat1, lng1, lat2, lng2) {
  const R = 6371000;
  const rad = (d) => (d * Math.PI) / 180;
  const dLat = rad(lat2 - lat1);
  const dLng = rad(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function computePublicStatus(aforo, capacity) {
  if (capacity <= 0 || aforo >= capacity) return 'UNIDAD_LLENA';
  const ratio = aforo / capacity;
  if (ratio >= 0.7) return 'AFORO_MEDIO';
  return 'AFORO_BAJO';
}

export class TransactionalOccupancyService {
  constructor({
    cachePublisher = null,
    persistToSupabase = true,
    duplicateWindowMs = DUPLICATE_BOARDING_WINDOW_MS
  } = {}) {
    this.units = new Map();
    this.stops = new Map();
    this.trips = new Map();
    this.dwellByUnit = new Map();
    this.recentBoardings = new Map();
    this.cachePublisher = cachePublisher;
    this.persistToSupabase = Boolean(persistToSupabase);
    this.duplicateWindowMs = Math.max(0, Number(duplicateWindowMs) || DUPLICATE_BOARDING_WINDOW_MS);
  }

  registerUnit(unit) {
    this.units.set(unit.unidad_id, {
      unidad_id: String(unit.unidad_id),
      placa: String(unit.placa || ''),
      tipologia: String(unit.tipologia || 'AUTOBUS'),
      capacidad_total: Math.max(1, Number(unit.capacidad_total) || 32),
      puestos_sentados: Math.max(0, Number(unit.puestos_sentados ?? unit.capacidad_total) || 32),
      cupo_prioritario: Math.max(0, Number(unit.cupo_prioritario ?? 4)),
      ruta_id: unit.ruta_id || null
    });
  }

  registerStop(stop) {
    this.stops.set(stop.parada_id, {
      parada_id: String(stop.parada_id),
      ruta_id: String(stop.ruta_id || ''),
      nombre: String(stop.nombre || stop.parada_id),
      lat: Number(stop.lat),
      lng: Number(stop.lng ?? stop.lon),
      es_terminal: Boolean(stop.es_terminal)
    });
  }

  _activeTrips(unidadId) {
    const out = [];
    for (const t of this.trips.values()) {
      if (t.unidad_id === unidadId && t.estado_viaje !== ESTADOS_VIAJE.DESCENSO_CONFIRMADO) {
        out.push(t);
      }
    }
    return out;
  }

  snapshot(unidadId) {
    const unit = this.units.get(unidadId);
    if (!unit) throw new Error(`Unidad desconocida: ${unidadId}`);
    const active = this._activeTrips(unidadId);
    const aforo = Math.min(active.length, unit.capacidad_total);
    const disponibles = Math.max(unit.capacidad_total - aforo, 0);
    const prio = active.filter((t) => PRIORITY_PROFILES.has(t.perfil_tarifario)).length;
    const paradasSolicitadas = {};
    for (const t of active) {
      if (t.estado_viaje === ESTADOS_VIAJE.PARADA_SOLICITADA && t.parada_destino_id) {
        paradasSolicitadas[t.parada_destino_id] = (paradasSolicitadas[t.parada_destino_id] || 0) + 1;
      }
    }
    return {
      unidad_id: unidadId,
      capacidad_total: unit.capacidad_total,
      puestos_sentados: unit.puestos_sentados,
      cupo_prioritario: unit.cupo_prioritario,
      aforo_actual: aforo,
      puestos_disponibles: disponibles,
      cupos_prioritarios_ocupados: prio,
      estado_publico: computePublicStatus(aforo, unit.capacidad_total),
      paradas_solicitadas: paradasSolicitadas,
      updated_at: new Date().toISOString()
    };
  }

  async _cacheSnapshot(snap) {
    if (typeof this.cachePublisher === 'function') {
      await Promise.resolve(this.cachePublisher(`movi:unidad:${snap.unidad_id}:aforo`, snap, 300)).catch(() => {});
    }
  }

  async _persistOcupacion(snap) {
    if (!this.persistToSupabase) return;
    try {
      await Promise.all([
        supabaseRequest('/rest/v1/ocupacion_unidad?on_conflict=unidad_id', {
          method: 'POST',
          headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
          body: {
            unidad_id: snap.unidad_id,
            aforo_actual: snap.aforo_actual,
            puestos_disponibles: snap.puestos_disponibles,
            cupos_prioritarios_ocupados: snap.cupos_prioritarios_ocupados,
            estado_publico: snap.estado_publico,
            updated_at: snap.updated_at
          }
        }),
        supabaseRequest(`/rest/v1/gps_live_units?unit_id=eq.${encodeURIComponent(snap.unidad_id)}`, {
          method: 'PATCH',
          headers: { Prefer: 'return=minimal' },
          body: {
            occupancy_aboard: snap.aforo_actual,
            occupancy_capacity: snap.capacidad_total,
            updated_at: snap.updated_at
          }
        })
      ]);
    } catch {
      // Modo offline/demo o error transitorio de red: no interrumpir aforo local
    }
  }

  async _persistTripInsert(trip) {
    if (!this.persistToSupabase) return;
    try {
      await supabaseRequest('/rest/v1/viaje_pasajero_activo', {
        method: 'POST',
        headers: { Prefer: 'return=minimal' },
        body: {
          id: trip.id,
          unidad_id: trip.unidad_id,
          ruta_id: String(trip.ruta_id || 'R1').slice(0, 64),
          pasajero_id: String(trip.pasajero_id || 'anon').slice(0, 64),
          perfil_tarifario: String(trip.perfil_tarifario || 'GENERAL').slice(0, 32),
          metodo_validacion: String(trip.metodo_validacion || 'QR_DINAMICO').slice(0, 16),
          parada_abordaje_id: trip.parada_abordaje_id ? String(trip.parada_abordaje_id).slice(0, 64) : null,
          parada_destino_id: trip.parada_destino_id ? String(trip.parada_destino_id).slice(0, 64) : null,
          estado_viaje: trip.estado_viaje,
          timestamp_abordaje: trip.timestamp_abordaje,
          timestamp_solicitud_parada: trip.timestamp_solicitud_parada,
          timestamp_descenso: trip.timestamp_descenso
        }
      });
    } catch {
      // No romper modo offline/demo
    }
  }

  async _persistTripPatch(tripId, patch) {
    if (!this.persistToSupabase) return;
    try {
      await supabaseRequest(`/rest/v1/viaje_pasajero_activo?id=eq.${encodeURIComponent(tripId)}`, {
        method: 'PATCH',
        headers: { Prefer: 'return=minimal' },
        body: patch
      });
    } catch {
      // No romper modo offline/demo
    }
  }

  async _persistTripsClosedByIds(ids, nowIso) {
    if (!this.persistToSupabase || !ids.length) return;
    try {
      const encodedIds = ids.map((id) => encodeURIComponent(id)).join(',');
      await supabaseRequest(`/rest/v1/viaje_pasajero_activo?id=in.(${encodedIds})`, {
        method: 'PATCH',
        headers: { Prefer: 'return=minimal' },
        body: {
          estado_viaje: ESTADOS_VIAJE.DESCENSO_CONFIRMADO,
          timestamp_descenso: nowIso
        }
      });
    } catch {
      // No romper modo offline/demo
    }
  }

  async _persistTripsClosedByUnit(unidadId, nowIso) {
    if (!this.persistToSupabase) return;
    try {
      await supabaseRequest(
        `/rest/v1/viaje_pasajero_activo?unidad_id=eq.${encodeURIComponent(unidadId)}&estado_viaje=neq.${ESTADOS_VIAJE.DESCENSO_CONFIRMADO}`,
        {
          method: 'PATCH',
          headers: { Prefer: 'return=minimal' },
          body: {
            estado_viaje: ESTADOS_VIAJE.DESCENSO_CONFIRMADO,
            timestamp_descenso: nowIso
          }
        }
      );
    } catch {
      // No romper modo offline/demo
    }
  }

  async getSnapshotWithFallback(unidadId) {
    const snap = this.snapshot(unidadId);
    if (snap.aforo_actual === 0 && this.persistToSupabase) {
      try {
        const res = await supabaseRequest(
          `/rest/v1/ocupacion_unidad?unidad_id=eq.${encodeURIComponent(unidadId)}&select=*&limit=1`
        );
        if (res.ok && Array.isArray(res.data) && res.data[0]) {
          const row = res.data[0];
          const aforo = Number(row.aforo_actual ?? snap.aforo_actual);
          const disponibles = Number(row.puestos_disponibles ?? Math.max(snap.capacidad_total - aforo, 0));
          const prio = Number(row.cupos_prioritarios_ocupados ?? snap.cupos_prioritarios_ocupados);
          return {
            ...snap,
            aforo_actual: aforo,
            puestos_disponibles: disponibles,
            cupos_prioritarios_ocupados: prio,
            estado_publico: row.estado_publico || computePublicStatus(aforo, snap.capacidad_total),
            updated_at: row.updated_at || snap.updated_at,
            source: 'supabase'
          };
        }
      } catch {
        // Fallback silencioso a snapshot en memoria
      }
    }
    return snap;
  }

  async abordar(req) {
    const unit = this.units.get(req.unidad_id);
    if (!unit) throw new Error(`Unidad desconocida: ${req.unidad_id}`);

    const pasajeroId = String(req.pasajero_id || 'anon').trim() || 'anon';
    const nowMs = Date.now();
    if (pasajeroId !== 'anon' && this.duplicateWindowMs > 0) {
      const dedupeKey = `${req.unidad_id}::${pasajeroId}`;
      const lastBoardingMs = this.recentBoardings.get(dedupeKey);
      if (lastBoardingMs !== undefined && nowMs - lastBoardingMs < this.duplicateWindowMs) {
        const err = new Error('Pasajero ya validado recientemente en esta unidad.');
        err.code = 'DUPLICATE_BOARDING';
        err.status = 409;
        err.ocupacion = this.snapshot(req.unidad_id);
        throw err;
      }
      this.recentBoardings.set(dedupeKey, nowMs);
    }

    const rawProfile = String(req.perfil_tarifario || 'GENERAL').trim().toUpperCase();
    const perfilTarifario = VALID_PROFILES.has(rawProfile) ? rawProfile : 'GENERAL';

    const now = new Date(nowMs).toISOString();
    const trip = {
      id: crypto.randomUUID(),
      unidad_id: req.unidad_id,
      ruta_id: req.ruta_id || unit.ruta_id || 'R1',
      pasajero_id: pasajeroId,
      perfil_tarifario: perfilTarifario,
      metodo_validacion: req.metodo_validacion || 'QR_DINAMICO',
      parada_abordaje_id: req.parada_abordaje_id || null,
      parada_destino_id: req.parada_destino_id || null,
      estado_viaje: req.parada_destino_id ? ESTADOS_VIAJE.PARADA_SOLICITADA : ESTADOS_VIAJE.ABORDO_SIN_DESTINO,
      timestamp_abordaje: now,
      timestamp_solicitud_parada: req.parada_destino_id ? now : null,
      timestamp_descenso: null
    };
    this.trips.set(trip.id, trip);
    const snap = this.snapshot(req.unidad_id);
    await Promise.all([
      this._cacheSnapshot(snap),
      this._persistTripInsert(trip),
      this._persistOcupacion(snap)
    ]);
    return { trip, snapshot: snap };
  }

  async solicitarParada(req) {
    const trip = this.trips.get(req.viaje_activo_id);
    if (!trip || trip.unidad_id !== req.unidad_id) {
      throw new Error(`Viaje activo no encontrado: ${req.viaje_activo_id}`);
    }
    if (trip.estado_viaje === ESTADOS_VIAJE.DESCENSO_CONFIRMADO) {
      const err = new Error('El viaje ya fue cerrado con descenso confirmado.');
      err.code = 'CONFLICT';
      throw err;
    }
    trip.parada_destino_id = req.parada_destino_id;
    trip.estado_viaje = ESTADOS_VIAJE.PARADA_SOLICITADA;
    trip.timestamp_solicitud_parada = new Date().toISOString();
    const snap = this.snapshot(req.unidad_id);
    await Promise.all([
      this._cacheSnapshot(snap),
      this._persistTripPatch(trip.id, {
        parada_destino_id: trip.parada_destino_id,
        estado_viaje: trip.estado_viaje,
        timestamp_solicitud_parada: trip.timestamp_solicitud_parada
      }),
      this._persistOcupacion(snap)
    ]);
    return { trip, snapshot: snap };
  }

  async procesarTelemetria(unidadId, req) {
    if (!this.units.has(unidadId)) throw new Error(`Unidad desconocida: ${unidadId}`);
    const nowMs = req.timestamp ? new Date(req.timestamp).getTime() : Date.now();
    const lng = Number.isFinite(req.lng) ? req.lng : req.lon;
    let nearest = null;
    let minD = Infinity;
    for (const stop of this.stops.values()) {
      const d = haversineMeters(req.lat, lng, stop.lat, stop.lng);
      if (d <= GEOFENCE_RADIUS_M && d < minD) {
        minD = d;
        nearest = stop;
      }
    }

    const confirmedIds = [];
    const nowIso = new Date(nowMs).toISOString();
    const dwell = this.dwellByUnit.get(unidadId) || { parada_id: null, started_at: null };
    if (nearest && Number(req.velocidad_kmh || 0) <= STOP_SPEED_KMH) {
      if (dwell.parada_id !== nearest.parada_id || dwell.started_at === null) {
        this.dwellByUnit.set(unidadId, { parada_id: nearest.parada_id, started_at: nowMs });
      } else if (nowMs - dwell.started_at >= STOP_DWELL_MS) {
        for (const t of this._activeTrips(unidadId)) {
          if (
            (t.estado_viaje === ESTADOS_VIAJE.PARADA_SOLICITADA && t.parada_destino_id === nearest.parada_id) ||
            nearest.es_terminal
          ) {
            t.estado_viaje = ESTADOS_VIAJE.DESCENSO_CONFIRMADO;
            t.timestamp_descenso = nowIso;
            confirmedIds.push(t.id);
          }
        }
      }
    } else {
      this.dwellByUnit.delete(unidadId);
    }

    const snap = this.snapshot(unidadId);
    if (confirmedIds.length) {
      await Promise.all([
        this._cacheSnapshot(snap),
        this._persistTripsClosedByIds(confirmedIds, nowIso),
        this._persistOcupacion(snap)
      ]);
    }
    return { confirmedIds, snapshot: snap };
  }

  async confirmarDescensoManual(unidadId, req = {}) {
    if (!this.units.has(unidadId)) throw new Error(`Unidad desconocida: ${unidadId}`);
    const active = this._activeTrips(unidadId);
    let candidates;
    if (req.parada_destino_id) {
      candidates = active.filter(
        (t) => t.estado_viaje === ESTADOS_VIAJE.PARADA_SOLICITADA && t.parada_destino_id === req.parada_destino_id
      );
    } else {
      candidates = active.filter((t) => t.estado_viaje === ESTADOS_VIAJE.PARADA_SOLICITADA);
      if (!candidates.length) candidates = active;
    }
    if (req.cantidad != null) {
      candidates = candidates.slice(0, Math.max(0, Number(req.cantidad) || 0));
    }
    const nowIso = new Date().toISOString();
    const closedIds = [];
    for (const t of candidates) {
      t.estado_viaje = ESTADOS_VIAJE.DESCENSO_CONFIRMADO;
      t.timestamp_descenso = nowIso;
      closedIds.push(t.id);
    }
    const snap = this.snapshot(unidadId);
    await Promise.all([
      this._cacheSnapshot(snap),
      this._persistTripsClosedByIds(closedIds, nowIso),
      this._persistOcupacion(snap)
    ]);
    return { count: candidates.length, snapshot: snap };
  }

  async finalizarCiclo(unidadId) {
    if (!this.units.has(unidadId)) throw new Error(`Unidad desconocida: ${unidadId}`);
    const active = this._activeTrips(unidadId);
    const nowIso = new Date().toISOString();
    for (const t of active) {
      t.estado_viaje = ESTADOS_VIAJE.DESCENSO_CONFIRMADO;
      t.timestamp_descenso = nowIso;
    }
    this.dwellByUnit.delete(unidadId);
    for (const key of this.recentBoardings.keys()) {
      if (key.startsWith(`${unidadId}::`)) {
        this.recentBoardings.delete(key);
      }
    }
    const snap = this.snapshot(unidadId);
    await Promise.all([
      this._cacheSnapshot(snap),
      this._persistTripsClosedByUnit(unidadId, nowIso),
      this._persistOcupacion(snap)
    ]);
    return { closed: active.length, snapshot: snap };
  }
}

export function createDefaultOccupancyService(options = {}) {
  const svc = new TransactionalOccupancyService(options);
  svc.registerUnit({
    unidad_id: 'U-01',
    placa: 'UNC-101',
    tipologia: 'ENCAVA_ENT610',
    capacidad_total: 32,
    puestos_sentados: 32,
    cupo_prioritario: 6,
    ruta_id: 'R1'
  });
  svc.registerUnit({
    unidad_id: 'R1-07',
    placa: 'CAR-007',
    tipologia: 'ENCAVA_ENT610',
    capacidad_total: 42,
    puestos_sentados: 32,
    cupo_prioritario: 4,
    ruta_id: 'R1'
  });
  svc.registerStop({
    parada_id: 'R1-P01',
    ruta_id: 'R1',
    nombre: 'Plaza Venezuela',
    lat: 10.4963,
    lng: -66.8851,
    es_terminal: true
  });
  svc.registerStop({
    parada_id: 'R1-P02',
    ruta_id: 'R1',
    nombre: 'Chacaíto',
    lat: 10.4910,
    lng: -66.8692,
    es_terminal: false
  });
  svc.registerStop({
    parada_id: 'R1-P03',
    ruta_id: 'R1',
    nombre: 'Altamira',
    lat: 10.4961,
    lng: -66.8490,
    es_terminal: true
  });
  return svc;
}
