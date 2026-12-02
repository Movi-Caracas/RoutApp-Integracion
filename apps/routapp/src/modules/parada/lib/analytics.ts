const TOKEN_KEY = 'totem.token';

type TrackDatos = Record<string, unknown>;

/** Registra un evento de uso en la analítica agregada. Sin datos personales. */
export function track(tipo: string, datos: TrackDatos = {}): void {
  try {
    const token = localStorage.getItem(TOKEN_KEY);
    void fetch('/api/analitica/evento', {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ tipo, ...datos }),
      keepalive: true,
    }).catch(() => {});
  } catch {
    /* noop */
  }
}

export const trackUI = (etiqueta: string, datos: TrackDatos = {}) => track('click_ui', { etiqueta, ...datos });
export const trackSeccion = (seccion: string, datos: TrackDatos = {}) => track('seccion_vista', { seccion, ...datos });
export const trackModal = (accion: 'abrir' | 'cerrar', etiqueta: string, datos: TrackDatos = {}) => track(accion === 'abrir' ? 'modal_abrir' : 'modal_cerrar', { etiqueta, ...datos });
export const trackBusqueda = (etiqueta: string, datos: TrackDatos = {}) => track('busqueda', { etiqueta, ...datos });
export const trackError = (etiqueta: string, datos: TrackDatos = {}) => track('error_ui', { etiqueta, ...datos });
export const trackRendimiento = (etiqueta: string, ms: number, datos: TrackDatos = {}) => track('rendimiento', { etiqueta, ms, ...datos });

let autoTrackingInit = false;
export function initAutoTracking(): void {
  if (autoTrackingInit || typeof window === 'undefined') return;
  autoTrackingInit = true;

  window.addEventListener('error', (e) => {
    const msg = (e?.message || 'error').slice(0, 80);
    trackError(msg, { seccion: 'window', etiqueta: msg });
  });
  window.addEventListener('unhandledrejection', (e) => {
    const reason = typeof e?.reason === 'string' ? e.reason : (e?.reason?.message || 'promise_rejection');
    trackError(String(reason).slice(0, 80), { seccion: 'promise', etiqueta: String(reason).slice(0, 64) });
  });

  document.addEventListener('click', (e) => {
    const target = e.target as HTMLElement | null;
    if (!target) return;
    const el = target.closest('button,a,[role="button"],[data-track]') as HTMLElement | null;
    if (!el) return;
    const etiqueta = (el.getAttribute('data-track') || el.getAttribute('aria-label') || el.textContent || 'ui').trim().slice(0, 48);
    const seccion = (el.getAttribute('data-track-section') || el.closest('[data-section]')?.getAttribute('data-section') || '').slice(0, 32);
    trackUI(etiqueta, { seccion });
  }, { passive: true });

  // Rendimiento básico
  try {
    const nav = performance.getEntriesByType?.('navigation')?.[0] as PerformanceNavigationTiming | undefined;
    if (nav) trackRendimiento('navigation_load', Math.round(nav.loadEventEnd || nav.duration || 0), { seccion: 'app' });
  } catch { /* noop */ }
}
