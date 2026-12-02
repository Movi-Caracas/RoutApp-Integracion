/**
 * Servicio determinístico de Aforo Transaccional (Sin cámaras 3D).
 * Migrado de movi-unc-piloto/backend/app/services/occupancy.py a Node ESM.
 */
import crypto from 'node:crypto';

export const ESTADOS_VIAJE = Object.freeze({
  ABORDO_SIN_DESTINO: 'ABORDO_SIN_DESTINO',
  PARADA_SOLICITADA: 'PARADA_SOLICITADA',
  DESCENSO_CONFIRMADO: 'DESCENSO_CONFIRMADO'
});

export const PRIORITY_PROFILES = new Set(['ESTUDIANTE', 'ADULTO_MAYOR', 'DISCAPACIDAD']);
export const GEOFENCE_RADIUS_M = 35.0;
export const STOP_SPEED_KMH = 3.0;
export const STOP_DWELL_MS = 4000;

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
  constructor({ cachePublisher = null } = {}) {
    this.units = new Map();
    this.stops = new Map();
    this.trips = new Map();
    this.dwellByUnit = new Map();
    this.cachePublisher = cachePublisher;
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

  async abordar(req) {
    if (!this.units.has(req.unidad_id)) throw new Error(`Unidad desconocida: ${req.unidad_id}`);
    const now = new Date().toISOString();
    const trip = {
      id: crypto.randomUUID(),
      unidad_id: req.unidad_id,
      ruta_id: req.ruta_id || '',
      pasajero_id: req.pasajero_id || 'anon',
      perfil_tarifario: String(req.perfil_tarifario || 'GENERAL').toUpperCase(),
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
    await this._cacheSnapshot(snap);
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
    await this._cacheSnapshot(snap);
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
    const dwell = this.dwellByUnit.get(unidadId) || { parada_id: null, started_at: null };
    if (nearest && Number(req.velocidad_kmh || 0) <= STOP_SPEED_KMH) {
      if (dwell.parada_id !== nearest.parada_id || dwell.started_at === null) {
        this.dwellByUnit.set(unidadId, { parada_id: nearest.parada_id, started_at: nowMs });
      } else if (nowMs - dwell.started_at >= STOP_DWELL_MS) {
        const nowIso = new Date(nowMs).toISOString();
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
    if (confirmedIds.length) await this._cacheSnapshot(snap);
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
    for (const t of candidates) {
      t.estado_viaje = ESTADOS_VIAJE.DESCENSO_CONFIRMADO;
      t.timestamp_descenso = nowIso;
    }
    const snap = this.snapshot(unidadId);
    await this._cacheSnapshot(snap);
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
    const snap = this.snapshot(unidadId);
    await this._cacheSnapshot(snap);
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
    ruta_id: 'R-IVIC-01'
  });
  return svc;
}
