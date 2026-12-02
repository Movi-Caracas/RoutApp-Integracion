import { useCallback, useEffect, useRef, useState } from 'react';

const EVENTS = [
  'pointerdown', 'pointermove', 'keydown', 'touchstart', 'touchmove', 'touchend',
  'wheel', 'scroll', 'mousedown', 'mousemove', 'mouseup', 'input', 'change', 'click', 'focus'
] as const;

/**
 * `idle=true` tras `ms` sin interacción. Cualquier evento reinicia. `reset` manual.
 */
export function useIdle(ms = 10000, enabled = true): { idle: boolean; reset: () => void } {
  const [idle, setIdle] = useState(false);
  const reiniciarRef = useRef<() => void>(() => {});

  // `reset()` debe reiniciar el contador, no solo borrar el flag: si no, un
  // temporizador antiguo puede disparar segundos después y make que el anuncio
  // aparezca "de repente" justo después de una interacción.
  const reset = useCallback(() => {
    reiniciarRef.current();
  }, []);

  useEffect(() => {
    if (!enabled) {
      setIdle(false);
      return;
    }
    let timer: number | undefined;
    const reiniciar = () => {
      setIdle(false);
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setIdle(true), ms);
    };
    reiniciarRef.current = reiniciar;
    reiniciar();
    for (const ev of EVENTS) {
      document.addEventListener(ev, reiniciar, { passive: true });
    }
    const onVisible = () => { if (document.visibilityState === 'visible') reiniciar(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearTimeout(timer);
      reiniciarRef.current = () => {};
      for (const ev of EVENTS) document.removeEventListener(ev, reiniciar);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [ms, enabled]);

  return { idle, reset };
}
