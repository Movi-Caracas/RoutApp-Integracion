import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { useShouldReduceMotion } from '@animate-ui/react/utils/motion';
import type { Lang } from '../data/types';
import type { A11yProfile, A11ySettings } from '../hooks/useAccessibility';
import { TOOL_LABELS } from '../data/tools';
import { Tutorial } from './Tutorial';
import { AccessibilityPanel } from './AccessibilityPanel';
import { SecurityPanel } from './SecurityPanel';
import { Portal } from './Portal';
import { LanguageWheel } from './LanguageWheel';

interface Props {
  lang: Lang;
  userName?: string;
  a11y: A11ySettings;
  onA11yChange: (patch: Partial<A11ySettings>) => void;
  onProfile: (p: A11yProfile) => void;
  onReset: () => void;
  onChangeLang?: (lang: Lang) => void;
}

type DockAction = 'home' | 'mapa' | 'agenda' | 'laura' | 'tools';

const ICONS: Record<DockAction, string> = {
  home: '◎',
  mapa: '◇',
  agenda: '◷',
  laura: '✦',
  tools: '☰',
};

/**
 * Dock inferior de RutApp Parada. Mantiene todos los puentes de eventos y los
 * selectores usados por Laura y las pruebas (`data-tut`, `#app-toolbar-menu`).
 */
export function AppToolbar({ lang, a11y, onA11yChange, onProfile, onReset, onChangeLang }: Props) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState<DockAction>('home');
  const reduce = useShouldReduceMotion();

  useEffect(() => {
    let timer = 0;
    const abrir = () => {
      setOpen(true);
      window.clearTimeout(timer);
      timer = window.setTimeout(() => document.dispatchEvent(new CustomEvent('totem:a11y-panel')), 60);
    };
    const abrirSeguridad = () => {
      setOpen(true);
      window.clearTimeout(timer);
      timer = window.setTimeout(() => document.dispatchEvent(new CustomEvent('totem:security-panel')), 60);
    };
    const abrirMenu = () => setOpen(true);
    document.addEventListener('totem:a11y', abrir);
    document.addEventListener('totem:security', abrirSeguridad);
    document.addEventListener('totem:menu', abrirMenu);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('totem:a11y', abrir);
      document.removeEventListener('totem:security', abrirSeguridad);
      document.removeEventListener('totem:menu', abrirMenu);
    };
  }, []);

  const ejecutar = (accion: DockAction) => {
    setActive(accion);
    if (accion === 'home') document.dispatchEvent(new CustomEvent('totem:voice', { detail: { type: 'home' } }));
    if (accion === 'mapa') document.dispatchEvent(new CustomEvent('totem:voice', { detail: { type: 'ui-action', target: 'mapa', click: false } }));
    if (accion === 'agenda') document.dispatchEvent(new CustomEvent('totem:voice', { detail: { type: 'events' } }));
    if (accion === 'laura') document.dispatchEvent(new CustomEvent('totem:laura:control', { detail: { payload: 'open' } }));
    if (accion === 'tools') setOpen((o) => !o);
  };

  // Laura ya vive siempre en su widget de la esquina: no se duplica aquí.
  const items: { id: DockAction; label: string }[] = [
    { id: 'home', label: lang === 'en' ? 'Home' : 'Inicio' },
    { id: 'mapa', label: lang === 'en' ? 'Map' : 'Mapa' },
    { id: 'agenda', label: lang === 'en' ? 'Agenda' : 'Agenda' },
    { id: 'tools', label: lang === 'en' ? 'Tools' : 'Ajustes' },
  ];

  return (
    <>
      <motion.nav
        className={`app-toolbar app-toolbar-side nx-dock ${open ? 'is-open' : ''}`}
        role="toolbar"
        aria-label="Herramientas rápidas"
        data-tut="toolbar"
        data-voice-action="menu"
        initial={reduce ? false : { y: 30, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ type: 'spring', stiffness: 240, damping: 24, delay: 0.25 }}
      >
        <div className="nx-dock-inner">
          {items.map((item) => (
            <motion.button
              key={item.id}
              type="button"
              className={`nx-dock-item${active === item.id ? ' is-active' : ''}`}
              aria-label={item.label}
              aria-expanded={item.id === 'tools' ? open : undefined}
              onClick={() => ejecutar(item.id)}
              whileTap={reduce ? undefined : { scale: 0.9 }}
            >
              {active === item.id && !reduce ? (
                <motion.span className="nx-dock-highlight" layoutId="nx-dock-highlight" transition={{ type: 'spring', stiffness: 380, damping: 30 }} />
              ) : null}
              <span className="nx-dock-icon" aria-hidden="true">{ICONS[item.id]}</span>
              <span className="nx-dock-label">{item.label}</span>
            </motion.button>
          ))}
        </div>
      </motion.nav>

      {/* El tutorial se monta siempre: Laura puede iniciarlo por voz aunque el
          panel de ajustes esté cerrado. */}
      <Tutorial lang={lang} mostrarBoton={false} />

      <AnimatePresence>
        {open ? (
          <Portal>
            <motion.div
              id="app-toolbar-menu"
              className="app-toolbar-menu glass-panel nx-tools-panel"
              role="menu"
              aria-label="Acciones rápidas"
              initial={reduce ? { opacity: 0 } : { opacity: 0, y: 18, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={reduce ? { opacity: 0 } : { opacity: 0, y: 10, scale: 0.98 }}
            >
              <div className="nx-tools-head">
                <span className="nx-eyebrow">Panel de control</span>
                <button type="button" onClick={() => setOpen(false)} aria-label="Cerrar">×</button>
              </div>
              {onChangeLang ? (
                <div className="nx-tools-lang" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 12 }}>
                  <span className="nx-eyebrow">Idioma / Language</span>
                  <LanguageWheel lang={lang} onChange={onChangeLang} compact />
                </div>
              ) : null}
              <button
                type="button"
                data-tut="tutorial"
                data-voice-action="tutorial"
                className="toolbar-btn toolbar-btn-label"
                onClick={() => document.dispatchEvent(new CustomEvent('totem:tutorial:start'))}
                aria-label={TOOL_LABELS[lang].tutorial}
                title={TOOL_LABELS[lang].tutorial}
              >
                <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M2.5 9 12 5l9.5 4L12 13 2.5 9Z" />
                  <path d="M6.5 11v4.2c0 1.4 2.5 2.8 5.5 2.8s5.5-1.4 5.5-2.8V11" />
                  <path d="M21.5 9v5" />
                </svg>
                <span className="toolbar-btn-text">{TOOL_LABELS[lang].tutorial}</span>
              </button>
              <AccessibilityPanel lang={lang} a11y={a11y} onChange={onA11yChange} onProfile={onProfile} onReset={onReset} />
              <SecurityPanel lang={lang} />
            </motion.div>
          </Portal>
        ) : null}
      </AnimatePresence>
    </>
  );
}
