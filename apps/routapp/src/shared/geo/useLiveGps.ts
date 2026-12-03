export interface LiveUnit {
  unit_id: string;
  lat: number;
  lon: number;
  speed_ms: number;
  speed_kmh: number;
  heading: number;
  accuracy_m: number | null;
  src: string;
  route_name: string | null;
  occupancy_aboard: number | null;
  occupancy_capacity: number | null;
  recorded_at: string;
  age_sec: number;
  stale: boolean;
}

export interface UseLiveGpsOptions {
  enabled?: boolean;
  intervalMs?: number;
  unitId?: string;
  maxAgeSec?: number;
}

export interface UseLiveGpsResult {
  liveUnits: LiveUnit[];
  loading: boolean;
  error: string | null;
  lastSyncAt: number | null;
  refresh: () => Promise<void>;
}

function resolveLiveGpsUrl(unitId?: string, maxAgeSec?: number): string {
  const rawBase =
    typeof window !== 'undefined' &&
    (window as any).MoviLegacy &&
    (window as any).MoviLegacy.api &&
    typeof (window as any).MoviLegacy.api.baseUrl === 'string'
      ? (window as any).MoviLegacy.api.baseUrl
      : '';
  // SonarQube javascript:S8786 fix: loop without regex
  let base = rawBase;
  while (base.endsWith('/')) {
    base = base.slice(0, -1);
  }
  const params = new URLSearchParams();
  if (unitId) params.set('unit_id', String(unitId));
  if (maxAgeSec !== undefined && maxAgeSec !== null && maxAgeSec !== ('' as any)) {
    params.set('max_age_sec', String(maxAgeSec));
  }
  const qs = params.toString();
  const path = qs ? `/api/gps/live?${qs}` : '/api/gps/live';
  return base ? `${base}${path}` : path;
}

function normalizeUnit(u: any): LiveUnit | null {
  if (!u || !u.unit_id) return null;
  const lat = Number(u.lat);
  const lon = Number(u.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;

  const speedMs = Number.isFinite(Number(u.speed_ms))
    ? Number(u.speed_ms)
    : Number.isFinite(Number(u.speed_kmh))
      ? Number(u.speed_kmh) / 3.6
      : 0;
  const speedKmh = Number.isFinite(Number(u.speed_kmh))
    ? Number(u.speed_kmh)
    : speedMs * 3.6;
  const recordedAt = u.recorded_at || new Date().toISOString();
  const recordedMs = Date.parse(recordedAt);
  const computedAgeSec = Number.isFinite(recordedMs)
    ? Math.max(0, Math.round((Date.now() - recordedMs) / 1000))
    : 0;
  const ageSec = Number.isFinite(Number(u.age_sec)) ? Number(u.age_sec) : computedAgeSec;
  const stale = typeof u.stale === 'boolean' ? u.stale : ageSec > 60;

  return {
    unit_id: String(u.unit_id),
    lat,
    lon,
    speed_ms: speedMs,
    speed_kmh: speedKmh,
    heading: Number.isFinite(Number(u.heading)) ? Number(u.heading) : 0,
    accuracy_m:
      u.accuracy_m !== null && u.accuracy_m !== undefined && Number.isFinite(Number(u.accuracy_m))
        ? Number(u.accuracy_m)
        : null,
    src: u.src || 'ble_bus_gps',
    route_name: u.route_name ?? null,
    occupancy_aboard:
      u.occupancy_aboard !== null &&
      u.occupancy_aboard !== undefined &&
      Number.isFinite(Number(u.occupancy_aboard))
        ? Number(u.occupancy_aboard)
        : null,
    occupancy_capacity:
      u.occupancy_capacity !== null &&
      u.occupancy_capacity !== undefined &&
      Number.isFinite(Number(u.occupancy_capacity))
        ? Number(u.occupancy_capacity)
        : null,
    recorded_at: recordedAt,
    age_sec: ageSec,
    stale
  };
}

import { useState, useEffect, useCallback, useRef } from 'react';

export function useLiveGps(opts: UseLiveGpsOptions = {}): UseLiveGpsResult {
  const enabled = opts.enabled !== false;
  const intervalMs = Math.max(1000, Number(opts.intervalMs) || 2500);
  const unitId = opts.unitId ? String(opts.unitId) : '';
  const maxAgeSec = opts.maxAgeSec;

  const [liveUnits, setLiveUnits] = useState<LiveUnit[]>([]);
  const [loading, setLoading] = useState<boolean>(Boolean(enabled));
  const [error, setError] = useState<string | null>(null);
  const [lastSyncAt, setLastSyncAt] = useState<number | null>(null);

  const aliveRef = useRef<boolean>(true);
  const controllerRef = useRef<AbortController | null>(null);

  const refresh = useCallback(async () => {
    if (typeof fetch !== 'function') {
      if (aliveRef.current) setLoading(false);
      return;
    }

    if (controllerRef.current) {
      try {
        controllerRef.current.abort();
      } catch (_) {}
    }

    const controller = typeof AbortController === 'function' ? new AbortController() : null;
    controllerRef.current = controller;

    try {
      const url = resolveLiveGpsUrl(unitId, maxAgeSec);
      const res = await fetch(url, {
        method: 'GET',
        credentials: 'include',
        signal: controller ? controller.signal : undefined
      });
      if (!res.ok) {
        throw new Error(`Error ${res.status} al consultar /api/gps/live`);
      }
      const data = await res.json();
      if (!aliveRef.current) return;

      const rawList = Array.isArray(data)
        ? data
        : Array.isArray(data?.units)
          ? data.units
          : Array.isArray(data?.data)
            ? data.data
            : [];

      const normalized = (rawList as any[]).map((u: any) => normalizeUnit(u)).filter((u): u is LiveUnit => u !== null);
      setLiveUnits(normalized);
      setError(null);
      setLastSyncAt(Date.now());
      setLoading(false);
    } catch (err: any) {
      if (err && err.name === 'AbortError') return;
      if (!aliveRef.current) return;
      setError((err && err.message) || 'Sin conexión con el servidor GPS en vivo');
      setLoading(false);
    } finally {
      if (controllerRef.current === controller) {
        controllerRef.current = null;
      }
    }
  }, [unitId, maxAgeSec]);

  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
      if (controllerRef.current) {
        try {
          controllerRef.current.abort();
        } catch (_) {}
        controllerRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (!enabled) {
      setLoading(false);
      return undefined;
    }

    setLoading(true);
    refresh();
    const timer = setInterval(() => {
      refresh();
    }, intervalMs);

    return () => {
      clearInterval(timer);
      if (controllerRef.current) {
        try {
          controllerRef.current.abort();
        } catch (_) {}
        controllerRef.current = null;
      }
    };
  }, [enabled, intervalMs, refresh]);

  useEffect(() => {
    if (!enabled || typeof window === 'undefined') return undefined;

    const handleLocalFix = (ev: any) => {
      const detail = ev && ev.detail;
      if (!detail || !detail.unit_id) return;
      if (unitId && String(detail.unit_id) !== unitId) return;

      const incoming = normalizeUnit({
        ...detail,
        age_sec: 0,
        stale: false
      });
      if (!incoming) return;

      setLiveUnits((prev) => {
        const idx = prev.findIndex((u) => u.unit_id === incoming.unit_id);
        if (idx === -1) {
          return [incoming, ...prev];
        }
        const existing = prev[idx];
        const merged: LiveUnit = {
          ...existing,
          ...incoming,
          route_name: incoming.route_name ?? existing.route_name,
          occupancy_aboard: incoming.occupancy_aboard ?? existing.occupancy_aboard,
          occupancy_capacity: incoming.occupancy_capacity ?? existing.occupancy_capacity
        };
        const next = prev.slice();
        next[idx] = merged;
        return next;
      });
      setLastSyncAt(Date.now());
    };

    window.addEventListener('movi:gps-fix', handleLocalFix as EventListener);
    return () => {
      window.removeEventListener('movi:gps-fix', handleLocalFix as EventListener);
    };
  }, [enabled, unitId]);

  return {
    liveUnits,
    loading,
    error,
    lastSyncAt,
    refresh
  };
}

export default useLiveGps;
