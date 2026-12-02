/**
 * Módulo F-06: Aforo transaccional determinístico, paradas solicitadas y geofencing GPS.
 * Origen: movi-unc-piloto (backend/app/services/occupancy.py + src/core.jsx líneas 1450-1645).
 * Adaptado según docs/INTEGRACION_LEGACY.md.
 */
(function (global) {
  'use strict';

  const ESTADOS_VIAJE = Object.freeze({
    ABORDO_SIN_DESTINO: 'ABORDO_SIN_DESTINO',
    PARADA_SOLICITADA: 'PARADA_SOLICITADA',
    DESCENSO_CONFIRMADO: 'DESCENSO_CONFIRMADO'
  });

  const PERFILES_TARIFARIOS = Object.freeze({
    GENERAL: 'GENERAL',
    ESTUDIANTE: 'ESTUDIANTE',
    ADULTO_MAYOR: 'ADULTO_MAYOR',
    DISCAPACIDAD: 'DISCAPACIDAD'
  });

  const PRIORITY_PROFILES = new Set([
    PERFILES_TARIFARIOS.ESTUDIANTE,
    PERFILES_TARIFARIOS.ADULTO_MAYOR,
    PERFILES_TARIFARIOS.DISCAPACIDAD
  ]);

  const GEOFENCE_DESCENSO_M = 35.0;
  const VELOCIDAD_DETENCION_KMH = 3.0;
  const TIEMPO_DETENCION_MS = 4000;
  const UNDO_WINDOW_MS = 5500;

  function haversineMeters(lat1, lng1, lat2, lng2) {
    const R = 6371000;
    const rad = (d) => (d * Math.PI) / 180;
    const dLat = rad(lat2 - lat1);
    const dLng = rad(lng2 - lng1);
    const a = Math.sin(dLat / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLng / 2) ** 2;
    return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }

  function computePublicStatus(aforo, capacity) {
    if (capacity <= 0 || aforo >= capacity) return 'UNIDAD_LLENA';
    const ratio = aforo / capacity;
    if (ratio >= 0.7) return 'AFORO_MEDIO';
    return 'AFORO_BAJO';
  }

  function computeOccupancyMetrics(onb, cap) {
    const C = Math.max(0, Number(cap) || 0);
    const P = Math.max(0, Number(onb) || 0);
    const asientosOcupados = Math.min(P, C);
    const puestosDisponibles = Math.max(0, C - P);
    const usuariosParados = Math.max(0, P - C);
    const unidadLlena = C > 0 && P >= C;
    return { P, C, asientosOcupados, puestosDisponibles, usuariosParados, unidadLlena };
  }

  function publicOccupancyInfo(onb, cap) {
    const m = computeOccupancyMetrics(onb, cap);
    const pct = m.C ? (m.P / m.C) * 100 : 0;
    const lvl = m.unidadLlena || pct >= 88 ? 2 : pct >= 60 ? 1 : 0;
    const label = m.usuariosParados > 0
      ? `Unidad llena · ${m.usuariosParados} usuario${m.usuariosParados === 1 ? '' : 's'} parado${m.usuariosParados === 1 ? '' : 's'}`
      : m.unidadLlena ? 'Unidad llena · 0 puestos disponibles'
      : lvl === 1 ? 'Aforo medio'
      : 'Aforo bajo (Asientos libres)';
    return {
      onb: m.P,
      cap: m.C,
      free: m.puestosDisponibles,
      asientosOcupados: m.asientosOcupados,
      puestosDisponibles: m.puestosDisponibles,
      usuariosParados: m.usuariosParados,
      unidadLlena: m.unidadLlena,
      pct,
      lvl,
      estadoPublico: computePublicStatus(m.P, m.C),
      label
    };
  }

  function emitOccupancyEvent(snap) {
    try {
      if (typeof global.dispatchEvent === 'function' && typeof CustomEvent === 'function') {
        global.dispatchEvent(new CustomEvent('movi:occupancy-updated', { detail: snap }));
      }
    } catch (_) {}
  }

  function createTripId() {
    if (typeof globalThis !== 'undefined' && globalThis.crypto && typeof globalThis.crypto.randomUUID === 'function') {
      return globalThis.crypto.randomUUID();
    }
    return 'vj_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 10);
  }

  function createOccupancyStore() {
    const units = new Map();
    const stops = new Map();
    const trips = new Map();
    const dwellByUnit = new Map();
    let lastUndo = null;

    function activeTripsForUnit(unidadId) {
      const out = [];
      for (const t of trips.values()) {
        if (t.unidad_id === unidadId && t.estado_viaje !== ESTADOS_VIAJE.DESCENSO_CONFIRMADO) {
          out.push(t);
        }
      }
      return out;
    }

    function snapshot(unidadId) {
      const unit = units.get(unidadId);
      if (!unit) throw new Error(`Unidad desconocida: ${unidadId}`);
      const active = activeTripsForUnit(unidadId);
      const aforo = active.length;
      const metrics = publicOccupancyInfo(aforo, unit.capacidad_total);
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
        puestos_disponibles: metrics.puestosDisponibles,
        usuarios_parados: metrics.usuariosParados,
        cupos_prioritarios_ocupados: prio,
        estado_publico: computePublicStatus(aforo, unit.capacidad_total),
        paradas_solicitadas: paradasSolicitadas,
        label: metrics.label,
        updated_at: new Date().toISOString()
      };
    }

    return {
      registerUnit(cfg) {
        const unit = {
          unidad_id: String(cfg.unidad_id),
          placa: String(cfg.placa || ''),
          tipologia: String(cfg.tipologia || 'AUTOBUS'),
          capacidad_total: Math.max(1, Number(cfg.capacidad_total) || 32),
          puestos_sentados: Math.max(0, Number(cfg.puestos_sentados ?? cfg.capacidad_total) || 32),
          cupo_prioritario: Math.max(0, Number(cfg.cupo_prioritario ?? 4)),
          ruta_id: cfg.ruta_id || null
        };
        units.set(unit.unidad_id, unit);
        return unit;
      },

      registerStop(cfg) {
        const stop = {
          parada_id: String(cfg.parada_id),
          ruta_id: String(cfg.ruta_id || ''),
          nombre: String(cfg.nombre || cfg.parada_id),
          lat: Number(cfg.lat),
          lng: Number(cfg.lng ?? cfg.lon),
          es_terminal: Boolean(cfg.es_terminal)
        };
        stops.set(stop.parada_id, stop);
        return stop;
      },

      abordar(req) {
        if (!units.has(req.unidad_id)) throw new Error(`Unidad desconocida: ${req.unidad_id}`);
        const now = new Date().toISOString();
        const perfil = String(req.perfil_tarifario || PERFILES_TARIFARIOS.GENERAL).toUpperCase();
        const trip = {
          id: req.id || createTripId(),
          unidad_id: req.unidad_id,
          ruta_id: req.ruta_id || '',
          pasajero_id: req.pasajero_id || 'anon',
          perfil_tarifario: perfil,
          metodo_validacion: req.metodo_validacion || 'QR_DINAMICO',
          parada_abordaje_id: req.parada_abordaje_id || null,
          parada_destino_id: req.parada_destino_id || null,
          estado_viaje: req.parada_destino_id ? ESTADOS_VIAJE.PARADA_SOLICITADA : ESTADOS_VIAJE.ABORDO_SIN_DESTINO,
          timestamp_abordaje: now,
          timestamp_solicitud_parada: req.parada_destino_id ? now : null,
          timestamp_descenso: null
        };
        trips.set(trip.id, trip);
        const snap = snapshot(req.unidad_id);
        emitOccupancyEvent(snap);
        return { trip, snapshot: snap };
      },

      solicitarParada({ viaje_activo_id, unidad_id, parada_destino_id }) {
        const trip = trips.get(viaje_activo_id);
        if (!trip || (unidad_id && trip.unidad_id !== unidad_id)) {
          throw new Error(`Viaje activo no encontrado: ${viaje_activo_id}`);
        }
        if (trip.estado_viaje === ESTADOS_VIAJE.DESCENSO_CONFIRMADO) {
          throw new Error('El viaje ya fue cerrado con descenso confirmado.');
        }
        trip.parada_destino_id = parada_destino_id;
        trip.estado_viaje = ESTADOS_VIAJE.PARADA_SOLICITADA;
        trip.timestamp_solicitud_parada = new Date().toISOString();
        const snap = snapshot(trip.unidad_id);
        emitOccupancyEvent(snap);
        return { trip, snapshot: snap };
      },

      procesarTelemetria(unidadId, { lat, lng, lon, velocidad_kmh = 0, timestampMs = Date.now() }) {
        if (!units.has(unidadId)) throw new Error(`Unidad desconocida: ${unidadId}`);
        const posLng = Number.isFinite(lng) ? lng : lon;
        let nearest = null;
        let minD = Infinity;
        for (const stop of stops.values()) {
          if (!Number.isFinite(stop.lat) || !Number.isFinite(stop.lng)) continue;
          const d = haversineMeters(lat, posLng, stop.lat, stop.lng);
          if (d <= GEOFENCE_DESCENSO_M && d < minD) {
            minD = d;
            nearest = stop;
          }
        }

        const confirmedIds = [];
        const dwell = dwellByUnit.get(unidadId) || { parada_id: null, started_at: null };
        if (nearest && velocidad_kmh <= VELOCIDAD_DETENCION_KMH) {
          if (dwell.parada_id !== nearest.parada_id || dwell.started_at === null) {
            dwellByUnit.set(unidadId, { parada_id: nearest.parada_id, started_at: timestampMs });
          } else if (timestampMs - dwell.started_at >= TIEMPO_DETENCION_MS) {
            const nowIso = new Date(timestampMs).toISOString();
            for (const t of activeTripsForUnit(unidadId)) {
              const matchesStop = t.estado_viaje === ESTADOS_VIAJE.PARADA_SOLICITADA && t.parada_destino_id === nearest.parada_id;
              if (matchesStop || nearest.es_terminal) {
                t.estado_viaje = ESTADOS_VIAJE.DESCENSO_CONFIRMADO;
                t.timestamp_descenso = nowIso;
                confirmedIds.push(t.id);
              }
            }
          }
        } else {
          dwellByUnit.delete(unidadId);
        }

        const snap = snapshot(unidadId);
        if (confirmedIds.length) emitOccupancyEvent(snap);
        return { confirmedIds, snapshot: snap };
      },

      confirmarDescenso(unidadId, { parada_destino_id = null, cantidad = null } = {}) {
        if (!units.has(unidadId)) throw new Error(`Unidad desconocida: ${unidadId}`);
        const active = activeTripsForUnit(unidadId);
        let candidates;
        if (parada_destino_id) {
          candidates = active.filter(
            (t) => t.estado_viaje === ESTADOS_VIAJE.PARADA_SOLICITADA && t.parada_destino_id === parada_destino_id
          );
        } else {
          candidates = active.filter((t) => t.estado_viaje === ESTADOS_VIAJE.PARADA_SOLICITADA);
          if (!candidates.length) candidates = active;
        }
        if (cantidad != null) {
          candidates = candidates.slice(0, Math.max(0, Number(cantidad) || 0));
        }
        const nowIso = new Date().toISOString();
        const undoRecords = [];
        for (const t of candidates) {
          undoRecords.push({ id: t.id, prevState: t.estado_viaje, prevTs: t.timestamp_descenso });
          t.estado_viaje = ESTADOS_VIAJE.DESCENSO_CONFIRMADO;
          t.timestamp_descenso = nowIso;
        }
        if (undoRecords.length) {
          lastUndo = { unidad_id: unidadId, records: undoRecords, ts: Date.now() };
        }
        const snap = snapshot(unidadId);
        emitOccupancyEvent(snap);
        return { confirmed: candidates.length, snapshot: snap };
      },

      undoLastExit(unidadId) {
        if (!lastUndo || lastUndo.unidad_id !== unidadId) return false;
        if (Date.now() - lastUndo.ts > UNDO_WINDOW_MS) {
          lastUndo = null;
          return false;
        }
        for (const rec of lastUndo.records) {
          const t = trips.get(rec.id);
          if (t) {
            t.estado_viaje = rec.prevState;
            t.timestamp_descenso = rec.prevTs;
          }
        }
        lastUndo = null;
        const snap = snapshot(unidadId);
        emitOccupancyEvent(snap);
        return true;
      },

      finalizarCiclo(unidadId) {
        if (!units.has(unidadId)) throw new Error(`Unidad desconocida: ${unidadId}`);
        const active = activeTripsForUnit(unidadId);
        const nowIso = new Date().toISOString();
        for (const t of active) {
          t.estado_viaje = ESTADOS_VIAJE.DESCENSO_CONFIRMADO;
          t.timestamp_descenso = nowIso;
        }
        dwellByUnit.delete(unidadId);
        lastUndo = null;
        const snap = snapshot(unidadId);
        emitOccupancyEvent(snap);
        return { closed: active.length, snapshot: snap };
      },

      snapshot
    };
  }

  const defaultStore = createOccupancyStore();

  const MoviOccupancy = {
    ESTADOS_VIAJE,
    PERFILES_TARIFARIOS,
    PRIORITY_PROFILES,
    GEOFENCE_DESCENSO_M,
    VELOCIDAD_DETENCION_KMH,
    TIEMPO_DETENCION_MS,
    haversineMeters,
    computePublicStatus,
    computeOccupancyMetrics,
    publicOccupancyInfo,
    createOccupancyStore,
    store: defaultStore
  };

  global.MoviLegacy = Object.assign(global.MoviLegacy || {}, { occupancy: MoviOccupancy });
})(typeof window !== 'undefined' ? window : globalThis);
