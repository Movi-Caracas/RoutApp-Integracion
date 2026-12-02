// Registro detallado de peticiones/respuestas a las APIs del totem (solo debug).
export interface ApiLogEntry {
  id: number;
  ts: number;
  method: string;
  url: string;
  status?: number;
  ok: boolean;
  durationMs: number;
  body?: string;
  error?: string;
  fuente?: string;
}

type Listener = (e: ApiLogEntry) => void;
const listeners = new Set<Listener>();
let entries: ApiLogEntry[] = [];
let seq = 1;

export function getApiLogs(): ApiLogEntry[] {
  return entries;
}
export function clearApiLogs(): void {
  entries = [];
}
export function logDebug(e: { method?: string; url?: string; status?: number; ok?: boolean; durationMs?: number; body?: string; error?: string; fuente?: string }): void {
  emit({ id: seq++, ts: Date.now(), method: e.method || 'DEBUG', url: e.url || '', status: e.status, ok: e.ok ?? true, durationMs: e.durationMs ?? 0, body: e.body, error: e.error, fuente: e.fuente });
}

// Entradas publicadas por la sesión de OpenCode u otro proceso local.
// Se desplazan de id para no chocar con los ids locales del panel.
export function ingestarLogsExternos(entradas: Array<Partial<ApiLogEntry> & { id: number }>): number {
  const OFFSET = 1_000_000;
  let ultimo = 0;
  for (const e of entradas) {
    if (!e || typeof e.id !== 'number') continue;
    if (e.id > ultimo) ultimo = e.id;
    emit({
      id: OFFSET + e.id,
      ts: e.ts || Date.now(),
      method: e.method || 'SESION',
      url: e.url || '',
      status: e.status,
      ok: e.ok ?? true,
      durationMs: e.durationMs || 0,
      body: e.body,
      error: e.error,
      fuente: e.fuente || 'sesion',
    });
  }
  return ultimo;
}
export function subscribeApiLogs(l: Listener): () => void {
  listeners.add(l);
  return () => { listeners.delete(l); };
}

function emit(e: ApiLogEntry) {
  entries = [...entries.slice(-199), e];
  listeners.forEach((l) => { try { l(e); } catch { /* noop */ } });
}

let patched = false;

export function initApiDebug(enabled: boolean): void {
  if (!enabled || patched) return;
  patched = true;
  const w = window as any;
  if (w.__totemApiDebug) return;
  w.__totemApiDebug = true;
  const origFetch: typeof fetch = w.fetch ? w.fetch.bind(w) : (async () => { throw new Error('fetch no disponible'); });
  w.fetch = async (input: any, init?: RequestInit): Promise<Response> => {
    const url = typeof input === 'string' ? input : String(input?.url || input?.href || '');
    // El sondeo del puente de debug no se registra a sí mismo.
    if (url.includes('/api/debug/logs')) return origFetch(input, init);
    const method = String(init?.method || (typeof input === 'object' && input?.method) || 'GET').toUpperCase();
    const started = typeof performance !== 'undefined' ? performance.now() : Date.now();
    try {
      const res = await origFetch(input, init);
      const durationMs = Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - started);
      let body: string | undefined;
      const ct = String(res.headers?.get?.('content-type') || '');
      if (ct.includes('json')) {
        try { body = JSON.stringify(await res.clone().json()); } catch { try { body = await res.text(); } catch { /* noop */ } }
      }
      emit({ id: seq++, ts: Date.now(), method, url, status: res.status, ok: res.ok, durationMs, body });
      return res;
    } catch (err: any) {
      emit({ id: seq++, ts: Date.now(), method, url, ok: false, durationMs: Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - started), error: String(err?.message || err) });
      throw err;
    }
  };
}
