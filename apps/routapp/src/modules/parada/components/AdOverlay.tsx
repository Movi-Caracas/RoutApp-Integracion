import { useCallback, useEffect, useRef, useState } from 'react';
import type { CSSProperties, KeyboardEvent as ReactKeyboardEvent } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import type { Lang } from '../data/types';
import type { Advertisement } from '../data/ads';
import { pick } from '../data/i18n';
import { track } from '../lib/analytics';

const CERRAR: Record<Lang, string> = { es: 'Cerrar', en: 'Close', zh: '关闭', ru: 'Закрыть', fa: 'بستن', tr: 'Kapat', pt: 'Fechar' };
/** Cierre de dos pasos: segundo toque confirma. */
const CONFIRMAR_CERRAR: Record<Lang, string> = { es: '¿Cerrar anuncio?', en: 'Close ad?', zh: '关闭广告？', ru: 'Закрыть рекламу?', fa: 'آگهی بسته شود؟', tr: 'Reklam kapatılsın mı?', pt: 'Fechar anúncio?' };
const CONFIRMAR_CERRAR_SI: Record<Lang, string> = { es: 'Sí, cerrar', en: 'Yes, close', zh: '是，关闭', ru: 'Да, закрыть', fa: 'بله، ببند', tr: 'Evet, kapat', pt: 'Sim, fechar' };
const CANCELAR: Record<Lang, string> = { es: 'Cancelar', en: 'Cancel', zh: '取消', ru: 'Отмена', fa: 'لغو', tr: 'İptal', pt: 'Cancelar' };
const PATROCINADO: Record<Lang, string> = { es: 'Patrocinado', en: 'Sponsored', zh: '赞助', ru: 'Реклама', fa: 'تبلیغی', tr: 'Sponsorlu', pt: 'Patrocinado' };
const SONIDO: Record<Lang, string> = { es: 'Sonido', en: 'Sound', zh: '声音', ru: 'Звук', fa: 'صدا', tr: 'Ses', pt: 'Som' };
const SILENCIO: Record<Lang, string> = { es: 'Silencio', en: 'Mute', zh: '静音', ru: 'Без звука', fa: 'بی‌صدا', tr: 'Sessiz', pt: 'Mudo' };
const MAS_INFO: Record<Lang, string> = { es: 'Más información', en: 'More info', zh: '更多信息', ru: 'Подробнее', fa: 'اطلاعات بیشتر', tr: 'Daha fazla bilgi', pt: 'Mais informações' };
const ESCANEA_QR: Record<Lang, string> = { es: 'Escanea el QR para ver más', en: 'Scan QR to learn more', zh: '扫码了解更多', ru: 'Сканируйте QR', fa: 'QR را اسکن کنید', tr: 'Daha fazla bilgi için QR tarayın', pt: 'Escaneie o QR para saber mais' };

interface AdOverlayProps {
  ads: Advertisement[];
  lang: Lang;
  onClose: () => void;
  onClosed?: () => void;
  closing?: boolean;
  onGo?: (destId: string) => void;
  onLocateAd?: (adId: string) => void;
  /**
   * En modo reposo (lock/antes de login) el anuncio no se cierra manualmente:
   * solo se retira cuando se detecta un rostro cercano. Se mantienen
   * interacciones de contenido (QR/info, sonido, puntos), pero sin botón cerrar
   * ni cierre por Escape/video único.
   */
  manualClose?: boolean;
}

const BASE = '/parada/';

function srcImagen(ad: Advertisement): string {
  const img = ad.image ?? 'ads/patrocinado.svg';
  if (img.startsWith('/') || img.startsWith('data:')) return img;
  return `${BASE}${img}`;
}

function srcVideo(ad: Advertisement): string {
  const v = ad.video ?? '';
  if (v.startsWith('/') || v.startsWith('data:') || v.startsWith('http')) return v;
  return `${BASE}${v.replace(/^\//, '')}`;
}

/**
 * Anuncio **vertical a lo largo de toda la pantalla**. Las empresas proveen
 * imágenes/videos (locales, sin remoto). Pantalla completa `100dvh`.
 * Se dispara por inactividad (>10s). `Cerrar` reset. `Ver ruta` opcional.
 */
export function AdOverlay({ ads, lang, onClose, onClosed, closing = false, onGo, onLocateAd, manualClose = true }: AdOverlayProps) {
  const [idx, setIdx] = useState(0);
  const [exiting, setExiting] = useState(false);
  const [muted, setMuted] = useState(false);
  const [audioBlocked, setAudioBlocked] = useState(false);
  // Pista sin frames visuales (o video irrecuperable): usar fallback visual.
  const [videoBroken, setVideoBroken] = useState(false);
  const [infoAdId, setInfoAdId] = useState<string | null>(null);
  // Cierre de dos pasos para no cerrar el anuncio accidentalmente.
  const [confirmingClose, setConfirmingClose] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const closeTimer = useRef<number | null>(null);
  const confirmTimer = useRef<number | null>(null);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const prevFocusRef = useRef<HTMLElement | null>(null);
  const videoRecoveriesRef = useRef(0);
  const videoStuckRef = useRef(0);
  const reduceMotion = useReducedMotion();
  const total = ads.length;
  const ad = ads[total ? idx % total : 0];
  const hasVideo = !!ad?.video;
  const isClosing = closing || exiting;
  const infoOpen = !!(ad?.url && infoAdId === ad.id);

  const shownRef = useRef<{ id: string; kind?: string; start: number } | null>(null);

  const endView = () => {
    const s = shownRef.current;
    if (!s) return;
    const ms = Date.now() - s.start;
    if (ms > 300) track('anuncio_vista', { anuncio: s.id, categoria: s.kind, ms });
    shownRef.current = null;
  };

  useEffect(() => { setIdx(0); }, [ads]);

  useEffect(() => {
    if (total <= 1 || hasVideo) return;
    const id = window.setInterval(() => setIdx((i) => (i + 1) % total), 6000);
    return () => window.clearInterval(id);
  }, [total, hasVideo, idx]);

  // impresión + tiempo de visualización
  useEffect(() => {
    if (!ad) return;
    endView();
    track('anuncio_impresion', { anuncio: ad.id, categoria: ad.kind, destino: ad.destId });
    shownRef.current = { id: ad.id, kind: ad.kind, start: Date.now() };
    videoRecoveriesRef.current = 0;
    videoStuckRef.current = 0;
    setVideoBroken(false);
    return endView;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ad?.id]);

  useEffect(() => () => endView(), []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => () => { if (closeTimer.current) window.clearTimeout(closeTimer.current); }, []);

  // Cierre externo (p. ej. detección de rostro): aplica la transición y luego notifica.
  useEffect(() => {
    if (!closing || exiting) return;
    setExiting(true);
    if (closeTimer.current) window.clearTimeout(closeTimer.current);
    closeTimer.current = window.setTimeout(() => {
      onClosed?.();
    }, 420);
  }, [closing, exiting, onClosed]);

  // Silencia y pausa el video al cerrar o al desmontar: nunca deja audio fantasma.
  useEffect(() => {
    const v = videoRef.current;
    if (isClosing && v) { v.muted = true; v.pause(); }
    return () => {
      if (v) { v.muted = true; v.pause(); }
    };
  }, [isClosing, ad?.id]);

  // Watchdog: si el video se congela (currentTime no avanza), recupera reproducción.
  useEffect(() => {
    if (!hasVideo || isClosing) return;
    let lastTime = -1;
    let stuckTicks = 0;
    const recover = (hard: boolean) => {
      const v = videoRef.current;
      if (!v || isClosing) return;
      videoRecoveriesRef.current += 1;
      if (hard && videoRecoveriesRef.current <= 3) {
        const t = Number.isFinite(v.currentTime) ? v.currentTime : 0;
        const src = ad?.video ? srcVideo(ad) : (v.currentSrc || v.src);
        try { v.pause(); } catch { /* noop */ }
        if (src) {
          v.src = src;
          v.load();
          try { v.currentTime = t; } catch { /* noop */ }
        }
      } else {
        try {
          if (v.currentTime > 0.05 && Number.isFinite(v.duration)) {
            v.currentTime = Math.min(v.duration - 0.05, v.currentTime + 0.03);
          }
        } catch { /* noop */ }
      }
      v.muted = muted;
      v.volume = muted ? 0 : 1;
      void v.play().catch(() => {});
    };

    const id = window.setInterval(() => {
      const v = videoRef.current;
      if (!v || v.ended || isClosing) { stuckTicks = 0; lastTime = v?.currentTime ?? -1; return; }
      if (v.paused) {
        void v.play().catch(() => {});
        return;
      }
      if (v.readyState < 2) {
        stuckTicks += 1;
        if (stuckTicks >= 4) { recover(true); stuckTicks = 0; }
        return;
      }
      if (Math.abs(v.currentTime - lastTime) < 0.01) {
        stuckTicks += 1;
        videoStuckRef.current = stuckTicks;
        if (stuckTicks === 2) recover(false);
        if (stuckTicks === 4) recover(false);
        if (stuckTicks >= 6) { recover(true); stuckTicks = 0; }
      } else {
        stuckTicks = 0;
        videoStuckRef.current = 0;
        videoRecoveriesRef.current = 0;
      }
      lastTime = v.currentTime;
    }, 2000);

    const onVis = () => {
      if (document.visibilityState === 'visible') {
        const v = videoRef.current;
        if (v && !v.ended && !isClosing) void v.play().catch(() => {});
      }
    };
    document.addEventListener('visibilitychange', onVis);
    return () => { window.clearInterval(id); document.removeEventListener('visibilitychange', onVis); };
  }, [hasVideo, isClosing, ad?.id, idx, muted]);

  useEffect(() => {
    const v = videoRef.current;
    if (!v || !hasVideo) return;
    v.muted = muted;
    v.volume = muted ? 0 : 1;
    v.defaultMuted = muted;
    v.playsInline = true;
    v.preload = 'auto';
    if (isClosing) { v.pause(); return; }

    let cancelled = false;
    const tryPlay = async () => {
      try {
        // Esperar a que haya suficiente buffer para evitar arranques entrecortados.
        if (v.readyState < 2) {
          await new Promise<void>((resolve) => {
            const done = () => { v.removeEventListener('loadeddata', done); v.removeEventListener('canplay', done); resolve(); };
            v.addEventListener('loadeddata', done, { once: true });
            v.addEventListener('canplay', done, { once: true });
            window.setTimeout(done, 1200);
          });
        }
        if (cancelled) return;
        v.muted = muted;
        v.volume = muted ? 0 : 1;
        await v.play();
        if (!cancelled && !muted) setAudioBlocked(false);
      } catch {
        try {
          v.muted = true;
          v.volume = 0;
          await v.play();
          if (!cancelled && !muted) setAudioBlocked(true);
        } catch {
          if (!cancelled) setAudioBlocked(true);
        }
      }
    };
    void tryPlay();
    return () => { cancelled = true; };
  }, [hasVideo, idx, isClosing, muted, ad?.id]);

  // Desbloqueo global de audio: el primer gesto en cualquier parte activa sonido del anuncio actual.
  useEffect(() => {
    if (!audioBlocked || muted || !hasVideo) return;
    const unlock = () => {
      const v = videoRef.current;
      setMuted(false);
      setAudioBlocked(false);
      if (v) { v.muted = false; v.volume = 1; void v.play().catch(() => {}); }
    };
    window.addEventListener('pointerdown', unlock, { once: true });
    window.addEventListener('keydown', unlock, { once: true });
    return () => { window.removeEventListener('pointerdown', unlock); window.removeEventListener('keydown', unlock); };
  }, [audioBlocked, muted, hasVideo, idx]);

  const requestClose = (after?: () => void) => {
    if (isClosing) return;
    if (ad) track('anuncio_cerrar', { anuncio: ad.id, categoria: ad.kind, destino: ad.destId || '', seccion: 'ad_overlay' });
    endView();
    setExiting(true);
    if (closeTimer.current) window.clearTimeout(closeTimer.current);
    closeTimer.current = window.setTimeout(() => {
      after?.();
      onClose();
      onClosed?.();
    }, 420);
  };

  // ---- Cierre de dos pasos ("no se cierre accidentalmente") ----
  const CONFIRM_WINDOW_MS = 5000;

  const cancelConfirmClose = useCallback(() => {
    setConfirmingClose(false);
    if (confirmTimer.current) { window.clearTimeout(confirmTimer.current); confirmTimer.current = null; }
  }, []);

  const armCloseConfirm = useCallback(() => {
    if (isClosing) return;
    setConfirmingClose(true);
    if (confirmTimer.current) window.clearTimeout(confirmTimer.current);
    confirmTimer.current = window.setTimeout(() => { confirmTimer.current = null; setConfirmingClose(false); }, CONFIRM_WINDOW_MS);
  }, [isClosing]);

  /** Primer toque arma la confirmación; segundo toque ejecuta requestClose. */
  const handleCloseClick = () => {
    if (isClosing) return;
    if (!confirmingClose) { armCloseConfirm(); return; }
    cancelConfirmClose();
    requestClose();
  };

  // Reinicia la confirmación al cambiar de anuncio, abrir info o al empezar a cerrar.
  useEffect(() => { cancelConfirmClose(); }, [ad?.id, isClosing, infoOpen, cancelConfirmClose]);

  // Limpieza del temporizador de confirmación.
  useEffect(() => () => { if (confirmTimer.current) window.clearTimeout(confirmTimer.current); }, []);

  // Accesibilidad: foco inicial, restaura foco al salir, Esc + trap de Tab.
  useEffect(() => {
    prevFocusRef.current = (document.activeElement as HTMLElement) ?? null;
    const id = window.setTimeout(() => {
      if (closeBtnRef.current) { closeBtnRef.current.focus(); return; }
      const first = rootRef.current?.querySelector<HTMLElement>('button:not([disabled]), [href], [tabindex]:not([tabindex="-1"])');
      first?.focus();
    }, 60);
    return () => {
      window.clearTimeout(id);
      const prev = prevFocusRef.current;
      if (prev && typeof prev.focus === 'function') { try { prev.focus(); } catch { /* noop */ } }
    };
  }, []);

  const handleKeyDown = useCallback((e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      // Esc nunca cierra de golpe: cierra panel info, cancela confirmación o arma confirmación.
      if (infoOpen) { setInfoAdId(null); return; }
      if (!manualClose) return;
      if (confirmingClose) { cancelConfirmClose(); return; }
      armCloseConfirm();
      closeBtnRef.current?.focus();
      return;
    }
    if (e.key === 'Tab' && rootRef.current) {
      const focusables = Array.from(
        rootRef.current.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), video, [tabindex]:not([tabindex="-1"])',
        ),
      ).filter((el) => el.offsetParent !== null || el === document.activeElement);
      if (focusables.length === 0) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const active = document.activeElement as HTMLElement | null;
      if (e.shiftKey) {
        if (active === first || !rootRef.current.contains(active)) { e.preventDefault(); last.focus(); }
      } else {
        if (active === last || !rootRef.current.contains(active)) { e.preventDefault(); first.focus(); }
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [infoOpen, confirmingClose, cancelConfirmClose, armCloseConfirm]);

  if (!ad) return null;

  return (
    <div
      ref={rootRef}
      className={"ad-vertical absolute z-[120] bg-black/80 backdrop-blur-sm " + (isClosing ? "ad-vertical-closing" : "ad-vertical-enter")}
      data-tut="ads"
      data-voice-action="promos"
      role="dialog"
      aria-modal="true"
      aria-label={PATROCINADO[lang] ?? PATROCINADO.es}
      aria-hidden={isClosing ? 'true' : undefined}
      onKeyDown={handleKeyDown}
      style={{
        '--ad-accent': ad.accent,
        zIndex: 120,
        opacity: isClosing ? 0 : 1,
        visibility: 'visible',
      } as CSSProperties}
      onPointerDown={() => {
        // Cualquier toque en el anuncio activa el audio (política de autoplay).
        if (!isClosing) {
          setMuted(false);
          setAudioBlocked(false);
          const v = videoRef.current;
          if (v) { v.muted = false; v.volume = 1; void v.play().catch(() => {}); }
        }
      }}
    >
      <div className="nx-ambient" aria-hidden="true">
        <div className="nx-ambient-lines">
          <svg viewBox="0 0 1000 700" preserveAspectRatio="none" aria-hidden="true">
            <path d="M-60 600 C 200 480, 420 660, 660 480 S 900 320, 1060 400" />
            <path d="M-60 180 C 240 300, 420 80, 680 220 S 900 420, 1060 280" />
            <circle cx="660" cy="480" r="4" />
          </svg>
        </div>
      </div>
      {hasVideo && !videoBroken ? (
        <video
          ref={videoRef}
          key={ad.id}
          className="ad-vertical-img"
          style={{ width: '100%', height: '100%', objectFit: 'cover', opacity: 1, display: 'block' }}
          src={srcVideo(ad)}
          autoPlay
          muted={muted}
          playsInline
          preload="auto"
          disablePictureInPicture
          controls={false}
          onEnded={() => {
            if (isClosing) return;
            if (total > 1) { setIdx((i) => (i + 1) % total); }
            else if (manualClose) { requestClose(); }
            else {
              // Modo reposo: el anuncio no se cierra solo; se reinicia.
              const v = videoRef.current;
              if (v) { try { v.currentTime = 0; void v.play().catch(() => {}); } catch { setIdx(0); } }
            }
          }}
          onError={() => {
            if (isClosing) return;
            const v = videoRef.current;
            if (v && videoRecoveriesRef.current < 2) {
              videoRecoveriesRef.current += 1;
              const src = ad?.video ? srcVideo(ad) : '';
              if (src) {
                v.src = src;
                v.load();
                void v.play().catch(() => {});
                return;
              }
            }
            // Recuperaciones agotadas: muestra el fallback visual en vez de una pantalla vacía.
            setVideoBroken(true);
          }}
          onLoadedData={() => {
            if (isClosing) return;
            const v = videoRef.current;
            if (!v) return;
            // videoWidth === 0 => pista solo de audio, sin frames visuales.
            if (v.videoWidth === 0) { setVideoBroken(true); return; }
            videoStuckRef.current = 0;
          }}
          onPlaying={() => {
            const v = videoRef.current;
            if (!v || isClosing) return;
            if (v.videoWidth === 0) { setVideoBroken(true); return; }
            videoStuckRef.current = 0;
          }}
          onCanPlay={() => { const v = videoRef.current; if (v && !isClosing && v.paused) void v.play().catch(() => {}); }}
          onWaiting={() => { const v = videoRef.current; if (v && !isClosing) void v.play().catch(() => {}); }}
          onStalled={() => { const v = videoRef.current; if (v && !isClosing) { try { if (v.currentTime > 0.1) v.currentTime = v.currentTime - 0.01; } catch {} void v.play().catch(() => {}); } }}
          onSuspend={() => { const v = videoRef.current; if (v && !isClosing && v.paused && !v.ended) void v.play().catch(() => {}); }}
        />
      ) : (
        <img
          className="ad-vertical-img"
          src={srcImagen(ad)}
          alt={pick(ad.imageAlt ?? ad.title, lang)}
          loading="eager"
          decoding="async"
          onError={(e) => { (e.currentTarget as HTMLImageElement).src = `${BASE}ads/patrocinado.svg`; }}
        />
      )}

      <div aria-hidden="true" style={{ position: 'absolute', top: 14, right: 16, zIndex: 5, display: 'grid', justifyItems: 'end', gap: 2 }}>
        <span className="nx-label" style={{ color: 'rgba(255,255,255,0.92)' }}>RutApp Parada</span>
        <span className="nx-eyebrow" style={{ color: 'rgba(255,255,255,0.66)', fontSize: 9, letterSpacing: '.1em' }}>Tu ruta, tu ritmo, tu ciudad</span>
      </div>
      {hasVideo && muted ? (
        <motion.button
          type="button"
          className="ad-vertical-cta nx-btn-ghost ad-vertical-sound"
          style={{ zIndex: 6 }}
          whileTap={reduceMotion ? undefined : { scale: 0.97 }}
          whileHover={reduceMotion ? undefined : { scale: 1.02 }}
          transition={{ duration: reduceMotion ? 0 : 0.14 }}
          onClick={() => { setMuted(false); setAudioBlocked(false); const v = videoRef.current; if (v) { v.muted = false; v.volume = 1; void v.play().catch(() => {}); } }}
        >
          Toca para activar sonido
        </motion.button>
      ) : null}

      {/* capa mínima accesible, no tapa la imagen */}
      <motion.div
        className="ad-vertical-bar"
        style={{ zIndex: 30 }}
        initial={reduceMotion ? { opacity: 1 } : { opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: reduceMotion ? 0 : 0.32, ease: [0.22, 1, 0.36, 1] }}
      >
        <span className="ad-vertical-badge nx-label">
          {pick(ad.tag ?? { es: 'Anuncio', en: 'Ad', zh: '广告', ru: 'Реклама', fa: 'آگهی', tr: 'Reklam' }, lang)}
        </span>
        <div className="ad-vertical-actions">
          {hasVideo ? (
            <motion.button type="button" disabled={isClosing} whileTap={reduceMotion || isClosing ? undefined : { scale: 0.97 }} transition={{ duration: 0.12 }} onClick={() => { const next = !muted; setMuted(next); setAudioBlocked(false); const v = videoRef.current; if (v) { v.muted = next; v.volume = next ? 0 : 1; void v.play().catch(() => {}); } track('anuncio_audio', { anuncio: ad.id, categoria: ad.kind, destino: ad.destId || '', valor: next ? 'mute' : 'unmute', seccion: 'ad_overlay' }); }} aria-label={muted ? (SONIDO[lang] ?? SONIDO.es) : (SILENCIO[lang] ?? SILENCIO.es)} className="ad-vertical-close nx-btn-ghost">
              {muted ? (SONIDO[lang] ?? SONIDO.es) : (SILENCIO[lang] ?? SILENCIO.es)}
            </motion.button>
          ) : null}
          <motion.button type="button" disabled={isClosing} whileTap={reduceMotion || isClosing ? undefined : { scale: 0.97 }} transition={{ duration: 0.12 }} onClick={() => { const url = ad.url || 'https://www.caracas.gob.ve/'; cancelConfirmClose(); setInfoAdId(ad.id); track('anuncio_info', { anuncio: ad.id, categoria: ad.kind, destino: ad.destId, url }); }} className="ad-vertical-close nx-btn-ghost ad-vertical-info">
            {MAS_INFO[lang] ?? MAS_INFO.es} / QR
          </motion.button>
          {ad.sites?.length && onLocateAd ? (
            <motion.button type="button" disabled={isClosing} whileTap={reduceMotion || isClosing ? undefined : { scale: 0.97 }} transition={{ duration: 0.12 }} onClick={() => { track('anuncio_click', { anuncio: ad.id, categoria: ad.kind, destino: 'sede_mas_cercana' }); requestClose(() => onLocateAd(ad.id)); }} className="ad-vertical-cta nx-btn-primary">
              {pick(ad.cta ?? { es: 'Ver sede más cercana', en: 'View nearest site' }, lang)}
            </motion.button>
          ) : ad.destId && onGo ? (
            <motion.button type="button" disabled={isClosing} whileTap={reduceMotion || isClosing ? undefined : { scale: 0.97 }} transition={{ duration: 0.12 }} onClick={() => { track('anuncio_click', { anuncio: ad.id, categoria: ad.kind, destino: ad.destId }); requestClose(() => onGo(ad.destId!)); }} className="ad-vertical-cta nx-btn-primary">
              {pick(ad.cta ?? { es: 'Ver ruta', en: 'See route' }, lang)}
            </motion.button>
          ) : null}
          {manualClose ? (
            <>
              <motion.button
                ref={closeBtnRef}
                type="button"
                disabled={isClosing}
                onClick={handleCloseClick}
                aria-label={CERRAR[lang] ?? CERRAR.es}
                aria-pressed={confirmingClose}
                data-confirming={confirmingClose ? 'true' : 'false'}
                title={confirmingClose ? (CONFIRMAR_CERRAR_SI[lang] ?? CONFIRMAR_CERRAR_SI.es) : (CERRAR[lang] ?? CERRAR.es)}
                className={"ad-vertical-close nx-btn-ghost ad-vertical-close-ad" + (confirmingClose ? " confirm-close ad-vertical-close--confirm" : "")}
                whileTap={reduceMotion || isClosing ? undefined : { scale: 0.97 }}
                transition={{ duration: reduceMotion ? 0 : 0.12 }}
              >
                {confirmingClose ? (
                  <span className="ad-vertical-close-label" aria-live="polite">
                    {CONFIRMAR_CERRAR[lang] ?? CONFIRMAR_CERRAR.es}
                    <span className="sr-only"> {CONFIRMAR_CERRAR_SI[lang] ?? CONFIRMAR_CERRAR_SI.es}</span>
                  </span>
                ) : (
                  <span className="ad-vertical-close-label">× {CERRAR[lang] ?? CERRAR.es}</span>
                )}
              </motion.button>
              <AnimatePresence initial={false}>
                {confirmingClose ? (
                  <motion.button
                    key="cancel-close"
                    type="button"
                    disabled={isClosing}
                    className="ad-vertical-close nx-btn-ghost ad-vertical-cancel"
                    aria-label={CANCELAR[lang] ?? CANCELAR.es}
                    onClick={cancelConfirmClose}
                    initial={reduceMotion ? { opacity: 1 } : { opacity: 0, scale: 0.9 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={reduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.9 }}
                    transition={{ duration: reduceMotion ? 0 : 0.16 }}
                  >
                    {CANCELAR[lang] ?? CANCELAR.es}
                  </motion.button>
                ) : null}
              </AnimatePresence>
            </>
          ) : null}
        </div>
      </motion.div>

      {infoOpen ? (
        <div className="ad-info-panel" role="dialog" aria-label={MAS_INFO[lang] ?? MAS_INFO.es} onPointerDown={(e) => e.stopPropagation()}>
          <div className="ad-info-card nx-panel anim-fade-in-scale">
            <span className="nx-eyebrow" aria-hidden="true">QR / Info</span>
            <strong style={{ color: ad.accent }}>{pick(ad.title, lang)}</strong>
            <p>{ESCANEA_QR[lang] ?? ESCANEA_QR.es}</p>
            <img
              src={`/api/anuncios/qr?id=${encodeURIComponent(ad.id)}&url=${encodeURIComponent(ad.url || 'https://www.caracas.gob.ve/')}`}
              alt="QR"
              width={220}
              height={220}
              className="ad-info-qr"
              style={{ background:'#fff', padding:8, borderRadius:12 }}
            />
            <small className="ad-info-url" style={{ wordBreak:'break-all', opacity:.8 }}>{ad.url || 'https://www.caracas.gob.ve/'}</small>
            <button type="button" className="ad-vertical-close nx-btn-ghost" onClick={() => setInfoAdId(null)}>{CERRAR[lang] ?? CERRAR.es}</button>
          </div>
        </div>
      ) : null}

      {total > 1 ? (
        <div className="ad-vertical-dots" aria-label={PATROCINADO[lang] ?? 'Ads'} role="tablist">
          {ads.map((_, i) => (
            <motion.button
              key={i}
              type="button"
              role="tab"
              onClick={() => { setInfoAdId(null); cancelConfirmClose(); setIdx(i); }}
              aria-label={`${i + 1}`}
              aria-current={i === idx % total ? 'true' : undefined}
              aria-selected={i === idx % total}
              className={"ad-vertical-dot" + (i === idx % total ? " is-active" : "")}
              disabled={isClosing}
              whileTap={reduceMotion || isClosing ? undefined : { scale: 0.9 }}
              transition={{ duration: 0.12 }}
            />
          ))}
        </div>
      ) : null}
    </div>
  );
}
