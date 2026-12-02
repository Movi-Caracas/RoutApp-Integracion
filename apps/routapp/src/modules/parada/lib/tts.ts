// Carga de audio TTS desde el servidor local (/api/tts, voz Dalia de AssemblyAI).
//
// Es el ÚNICO punto de entrada de la voz del totem: LauraChat y la narración
// de accesibilidad pasan por aquí, así que todas las utterances usan la misma
// fuente. La voz del navegador (window.speechSynthesis) no vive en este
// módulo: sólo se usa como último recurso absoluto cuando el TTS del servidor
// no está disponible, y siempre con aviso en el log.

export type TTSFallo = 'no-disponible' | 'transitorio' | 'abortado';

export interface TTSAudio {
  ok: boolean;
  /** object URL del WAV listo para reproducir (sólo cuando ok). */
  url?: string;
  /** Libera la memoria del blob: hay que llamarlo al terminar de reproducir. */
  revocar?: () => void;
  /** Estado HTTP del último intento, si lo hubo. */
  status?: number;
  /** Motivo del fallo. 'abortado' = alguien interrumpió a propósito. */
  fallo?: TTSFallo;
  detalle?: string;
  /** Intentos realizados (1 = sin reintentos). */
  intentos?: number;
  /** Tiempo total de carga en ms (red + generación). */
  ms?: number;
}

export interface OpcionesCarga {
  /** Intentos totales (por defecto 2: el primero + uno tras fallo transitorio). */
  intentos?: number;
  /** Presupuesto por intento. El servidor corta a los 25 s, así que 20 s deja
   *  margen para el reintento con la caché ya escrita. */
  timeoutMs?: number;
}

const INTENTOS_POR_DEFECTO = 2;
const TIMEOUT_POR_DEFECTO = 12000;

/** URL exacta que consume el backend (mismo formato que usaba LauraChat). */
export function urlTTS(texto: string, lang: string): string {
  return `/api/tts?text=${encodeURIComponent(texto)}&v=dalia&lang=${encodeURIComponent(lang)}`;
}

function dormir(ms: number): Promise<void> {
  return new Promise<void>((resolve) => { window.setTimeout(resolve, ms); });
}

// Carga en curso: detenerAudio() la cancela para no dejar peticiones huérfanas.
let control: AbortController | null = null;

const ttsBlobCache = new Map<string, Blob>();
function ttsCacheKey(texto: string, lang: string): string {
  return `${lang}::${texto}`;
}
function cacheTTSBlob(key: string, blob: Blob) {
  if (ttsBlobCache.has(key)) ttsBlobCache.delete(key);
  ttsBlobCache.set(key, blob);
  while (ttsBlobCache.size > 24) {
    const k = ttsBlobCache.keys().next().value;
    if (!k) break;
    ttsBlobCache.delete(k);
  }
}

/** Cancela la carga de TTS en curso (interrupción de una respuesta). */
export function cancelarTTS(): void {
  const c = control;
  control = null;
  try { c?.abort(); } catch { /* noop */ }
}

/**
 * Descarga el WAV desde /api/tts con reintento ante fallos transitorios.
 * - 503 / 4xx / red caída => 'no-disponible' (sin reintentos inútiles).
 * - 429 / 5xx / timeout / error de red => 'transitorio' => reintento.
 * - cancelado por cancelarTTS() => 'abortado' (el llamante no debe hacer nada).
 */
export async function cargarTTS(texto: string, lang: string, opts?: OpcionesCarga): Promise<TTSAudio> {
  const intentosMax = Math.max(1, opts?.intentos ?? INTENTOS_POR_DEFECTO);
  const timeoutMs = Math.max(1000, opts?.timeoutMs ?? TIMEOUT_POR_DEFECTO);
  const url = urlTTS(texto, lang);
  const t0 = Date.now();
  let status: number | undefined;
  let fallo: TTSFallo = 'transitorio';
  let detalle = '';

  const key = ttsCacheKey(texto, lang);
  const cached = ttsBlobCache.get(key);
  if (cached && cached.size > 0) {
    const objectUrl = URL.createObjectURL(cached);
    return {
      ok: true,
      url: objectUrl,
      revocar: () => { try { URL.revokeObjectURL(objectUrl); } catch { /* noop */ } },
      status: 200,
      intentos: 0,
      ms: Date.now() - t0,
    };
  }

  for (let intento = 1; intento <= intentosMax; intento++) {
    const ctrl = new AbortController();
    control = ctrl;
    const timer = window.setTimeout(() => { try { ctrl.abort(); } catch { /* noop */ } }, timeoutMs);
    try {
      const res = await fetch(url, { signal: ctrl.signal });
      status = res.status;
      if (res.ok) {
        const blob = await res.blob();
        if (blob && blob.size > 0) {
          cacheTTSBlob(key, blob);
          const objectUrl = URL.createObjectURL(blob);
          window.clearTimeout(timer);
          if (control === ctrl) control = null;
          return {
            ok: true,
            url: objectUrl,
            revocar: () => { try { URL.revokeObjectURL(objectUrl); } catch { /* noop */ } },
            status: res.status,
            intentos: intento,
            ms: Date.now() - t0,
          };
        }
        fallo = 'transitorio';
        detalle = `respuesta vacía (HTTP ${res.status})`;
      } else if (res.status === 503 || (res.status >= 400 && res.status < 500 && res.status !== 429)) {
        // 503 = no hay proveedor TTS configurado; 4xx = petición inválida.
        fallo = 'no-disponible';
        detalle = `HTTP ${res.status}`;
        break;
      } else {
        // 429 y 5xx (incluido el 502 del proveedor): puede ser transitorio.
        fallo = 'transitorio';
        detalle = `HTTP ${res.status}`;
      }
    } catch (e) {
      if (ctrl.signal.aborted && control !== ctrl) {
        window.clearTimeout(timer);
        if (control === ctrl) control = null;
        return { ok: false, fallo: 'abortado', status, detalle: 'interrumpido', intentos: intento, ms: Date.now() - t0 };
      }
      fallo = 'transitorio';
      detalle = ctrl.signal.aborted
        ? `sin respuesta en ${Math.round(timeoutMs / 1000)}s`
        : String((e as Error)?.message || e);
    } finally {
      window.clearTimeout(timer);
      if (control === ctrl) control = null;
    }
    if (intento < intentosMax) await dormir(350 * intento);
  }

  return { ok: false, fallo, status, detalle, intentos: intentosMax, ms: Date.now() - t0 };
}

// ---------------------------------------------------------------------------
// Espera al primer gesto del usuario (autoplay bloqueado por el navegador).
// ---------------------------------------------------------------------------
let cancelarGesto: (() => void) | null = null;

/**
 * Espera hasta `ms` a que el usuario toque/pulse algo. Resuelve `true` si hubo
 * gesto y `false` si se agotó el tiempo o se canceló con cancelarEsperaGesto().
 */
export function esperarGesto(ms: number): Promise<boolean> {
  cancelarEsperaGesto();
  return new Promise<boolean>((resolve) => {
    let hecho = false;
    const terminar = (ok: boolean) => {
      if (hecho) return;
      hecho = true;
      try {
        document.removeEventListener('pointerdown', onGesto, { capture: true });
        document.removeEventListener('keydown', onGesto, { capture: true });
        document.removeEventListener('touchstart', onGesto, { capture: true });
      } catch { /* noop */ }
      window.clearTimeout(reloj);
      if (cancelarGesto === terminar) cancelarGesto = null;
      resolve(ok);
    };
    const onGesto = () => terminar(true);
    cancelarGesto = () => terminar(false);
    try {
      document.addEventListener('pointerdown', onGesto, { capture: true, passive: true });
      document.addEventListener('keydown', onGesto, { capture: true, passive: true });
      document.addEventListener('touchstart', onGesto, { capture: true, passive: true });
    } catch { /* noop */ }
    const reloj = window.setTimeout(() => terminar(false), ms);
  });
}

/** Corta una espera de gesto en marcha (al interrumpir una respuesta). */
export function cancelarEsperaGesto(): void {
  const c = cancelarGesto;
  cancelarGesto = null;
  try { c?.(); } catch { /* noop */ }
}

// ---------------------------------------------------------------------------
// Para que nunca suenen dos fuentes de voz a la vez.
// ---------------------------------------------------------------------------
type Quien = 'laura' | 'narracion';
const cortes: Partial<Record<Quien, () => void>> = {};

/** Registra cómo se corta a cada fuente de voz (LauraChat / accesibilidad). */
export function registrarCorte(quien: Quien, fn: (() => void) | null): void {
  if (fn) cortes[quien] = fn;
  else delete cortes[quien];
}

/** Corta la otra fuente de voz antes de empezar a hablar. */
export function cortarVozDe(quien: Quien): void {
  try { cortes[quien]?.(); } catch { /* noop */ }
}
