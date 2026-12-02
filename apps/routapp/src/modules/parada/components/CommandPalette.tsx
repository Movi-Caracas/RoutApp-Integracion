import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { useShouldReduceMotion } from '@animate-ui/react/utils/motion';
import { DESTINATIONS } from '../data/destinations';
import { pick } from '../data/i18n';
import type { Lang } from '../data/types';

interface Props {
  lang: Lang;
  onOpenDestination: (id: string) => void;
}

/** Paleta de mando: buscan zonas reales sinajar con el teclado ni con la voz. */
export function CommandPalette({ lang, onOpenDestination }: Props) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  const reduce = useShouldReduceMotion();

  useEffect(() => {
    const abrir = () => setOpen(true);
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOpen((o) => !o);
      } else if (e.key === '/' && !/input|textarea/i.test((e.target as HTMLElement)?.tagName || '')) {
        e.preventDefault();
        setOpen(true);
      } else if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('totem:command', abrir);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('totem:command', abrir);
      window.removeEventListener('keydown', onKey);
    };
  }, []);

  useEffect(() => {
    if (open) window.setTimeout(() => inputRef.current?.focus(), 60);
    else setQ('');
  }, [open]);

  const resultados = useMemo(() => {
    const needle = q.trim().toLocaleLowerCase();
    return Object.values(DESTINATIONS)
      .map((d) => ({ id: d.id, name: pick(d.name, lang) || d.id, desc: pick(d.desc, lang) || '' }))
      .filter((d) => !needle || `${d.name} ${d.desc} ${d.id}`.toLocaleLowerCase().includes(needle))
      .slice(0, 8);
  }, [q, lang]);

  const elegir = (id: string) => {
    setOpen(false);
    onOpenDestination(id);
  };

  return (
    <AnimatePresence>
      {open ? (
        <motion.div
          className="nx-cmd-overlay"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: reduce ? 0 : 0.16 }}
          onClick={() => setOpen(false)}
        >
          <motion.div
            className="nx-cmd-dialog nx-panel"
            role="dialog"
            aria-modal="true"
            aria-label="Buscar destino"
            initial={reduce ? { opacity: 0 } : { opacity: 0, y: 24, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={reduce ? { opacity: 0 } : { opacity: 0, y: 12, scale: 0.98 }}
            transition={{ type: 'spring', stiffness: 280, damping: 26 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="nx-cmd-head">
              <span className="nx-eyebrow">Ir a</span>
              <button type="button" onClick={() => setOpen(false)} aria-label="Cerrar">×</button>
            </div>
            <div className="nx-cmd-input-row">
              <span aria-hidden="true">⌕</span>
              <input
                ref={inputRef}
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Escribe un destino o una zona…"
                aria-label="Buscar destino"
              />
              <span className="nx-command-key">ESC</span>
            </div>
            <div className="nx-cmd-results" role="listbox">
              {resultados.map((r) => (
                <button key={r.id} type="button" role="option" aria-selected={false} onClick={() => elegir(r.id)}>
                  <span className="nx-cmd-pin" aria-hidden="true">↗</span>
                  <span>
                    <strong>{r.name}</strong>
                    <small>{r.desc}</small>
                  </span>
                </button>
              ))}
              {resultados.length === 0 ? <p className="nx-cmd-empty">No hay zonas verificadas con ese nombre.</p> : null}
            </div>
            <div className="nx-cmd-foot">
              <span>Datos reales OSM · sin conexiones externas</span>
              <button type="button" onClick={() => { setOpen(false); document.dispatchEvent(new CustomEvent('totem:laura:control', { detail: { payload: 'open' } })); }}>
                Preguntarle a Laura →
              </button>
            </div>
          </motion.div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}
