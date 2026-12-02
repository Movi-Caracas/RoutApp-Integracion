import type { KpiDelta, Snapshot } from './types';

export const pct = (x: number, digits = 1) => `${((Number(x) || 0) * 100).toFixed(digits)}%`;
export const num = (x: number) => (Number(x) || 0).toLocaleString('es-VE');
export const compact = (x: number) => {
  const v = Number(x) || 0;
  if (Math.abs(v) >= 1_000_000) return `${(v / 1_000_000).toFixed(1)}M`;
  if (Math.abs(v) >= 1_000) return `${(v / 1_000).toFixed(1)}K`;
  return num(v);
};
export const seg = (ms: number) => {
  const v = Number(ms) || 0;
  if (v >= 60000) return `${(v / 60000).toFixed(1)} min`;
  if (v >= 1000) return `${(v / 1000).toFixed(1)} s`;
  return `${Math.round(v)} ms`;
};
export const deltaLabel = (d: KpiDelta | undefined, period = 'periodo previo') => {
  if (!d) return null;
  const raw = d.delta;
  if (!Number.isFinite(raw)) return null;
  const up = raw > 0.005;
  const down = raw < -0.005;
  const arrow = up ? '▲' : down ? '▼' : '■';
  const cls = up ? 'up' : down ? 'down' : 'flat';
  const val = `${Math.abs(raw * 100).toFixed(1)}%`;
  return { arrow, cls, val, period, text: `${arrow} ${val} vs ${period}` };
};

export function byId(snapshot: Snapshot | null): Record<string, KpiDelta> {
  const out: Record<string, KpiDelta> = {};
  for (const c of snapshot?.comparativo || []) out[c.id] = c;
  return out;
}

export function formatDate(iso?: string) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('es-VE', { dateStyle: 'medium', timeStyle: 'short' });
}

export function shortDay(dia: string) {
  // dia expected YYYY-MM-DD
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dia || '');
  if (!m) return dia;
  return `${m[3]}/${m[2]}`;
}

export function clamp(n: number, a: number, b: number) { return Math.max(a, Math.min(b, n)); }

export function safeMax(values: number[], fallback = 1) {
  const m = Math.max(fallback, ...values.map((v) => Number(v) || 0));
  return m <= 0 ? fallback : m;
}
