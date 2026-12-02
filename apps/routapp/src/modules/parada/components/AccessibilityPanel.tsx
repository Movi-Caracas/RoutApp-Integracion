import { useEffect, useState } from 'react';
import type { Lang } from '../data/types';
import { TOOL_LABELS } from '../data/tools';
import { type A11yProfile, type A11ySettings, speak } from '../hooks/useAccessibility';
import { Portal } from './Portal';

interface Props {
  lang: Lang;
  a11y: A11ySettings;
  onChange: (patch: Partial<A11ySettings>) => void;
  onProfile: (p: A11yProfile) => void;
  onReset: () => void;
}

const PROFILES: { id: A11yProfile; label: string }[] = [
  { id: 'none', label: 'Sin perfil' }, { id: 'baja_vision', label: 'Baja visión' }, { id: 'movilidad', label: 'Movilidad' },
  { id: 'motricidad', label: 'Motricidad' }, { id: 'cognitivo', label: 'Cognitivo' }, { id: 'sordera', label: 'Sordera / hipoacusia' },
  { id: 'fotosensibilidad', label: 'Fotosensibilidad' }
];

const SWITCHES: { key: keyof A11ySettings; label: string }[] = [
  { key: 'altoContraste', label: 'Contraste alto' }, { key: 'menosMovimiento', label: 'Menos movimiento' },
  { key: 'menosBrillo', label: 'Menos brillo' }, { key: 'narracion', label: 'Narración' },
  { key: 'navegacionPorVoz', label: 'Navegación por voz' }, { key: 'fuenteLegible', label: 'Fuente legible' },
  { key: 'modoSimplificado', label: 'Modo simplificado' }, { key: 'alertasVisuales', label: 'Alertas visuales' },
  { key: 'pulsacionSostenida', label: 'Pulsación sostenida' },
  { key: 'tiempoExtendido', label: 'Tiempo extendido' }, { key: 'sonido', label: 'Sonido' },
  { key: 'lenguaSenas', label: 'Lengua de señas / subtítulos' }
];

/** Accesibilidad. Todo local. Persiste `totem.accesibilidad`. `Alt+A`. `aria-live`. */
export function AccessibilityPanel({ lang, a11y, onChange, onProfile, onReset }: Props) {
  const [open, setOpen] = useState(false);

  // Alt+A: el dock se monta primero y luego abre este panel.
  useEffect(() => {
    const abrir = () => setOpen(true);
    document.addEventListener('totem:a11y-panel', abrir);
    return () => document.removeEventListener('totem:a11y-panel', abrir);
  }, []);

  const narrar = (txt: string) => { if (a11y.narracion || a11y.navegacionPorVoz) speak(txt, a11y.velocidadVoz, a11y.volumenVoz); };

  return (
    <>
      <button
        type="button"
        data-a11y-open
        data-tut="a11y"
        data-voice-action="accesibilidad"
        className="toolbar-btn toolbar-btn-label"
        aria-label={`${TOOL_LABELS[lang].a11y} (Alt+A)`}
        title={`${TOOL_LABELS[lang].a11y} (Alt+A)`}
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => setOpen((o) => !o)}
      >
        <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="4" r="2"/><path d="M19 8h-7V6"/><path d="M4 8h7"/><path d="M12 21l-3-8 3-2 3 2-3 8z"/><path d="M9 14l-3 5M15 14l3 5"/></svg>
        <span className="toolbar-btn-text">{TOOL_LABELS[lang].a11y}</span>
      </button>

      {open ? (
        <Portal>
        <aside className="a11y-panel glass-panel" role="dialog" aria-modal="true" aria-label={TOOL_LABELS[lang].a11y}>
          <div className="a11y-head"><strong>Accesibilidad</strong><button type="button" onClick={() => setOpen(false)} aria-label="Cerrar">×</button></div>
          <div className="a11y-live" aria-live="polite" role="status">Ajustes guardados localmente.</div>

          <fieldset><legend>Perfil</legend>
            <select value={a11y.profile} onChange={(e) => onProfile(e.target.value as A11yProfile)} aria-label="Perfil de accesibilidad">
              {PROFILES.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
            </select>
          </fieldset>

          <div className="a11y-switches">
            {SWITCHES.map((sw) => (
              <label key={sw.key} className="a11y-switch">
                <input type="checkbox" checked={Boolean(a11y[sw.key])} onChange={() => onChange({ [sw.key]: !(a11y[sw.key] as boolean) })} />
                <span>{sw.label}</span>
              </label>
            ))}
          </div>

          <div className="a11y-ranges">
            <label>Escala de texto <output>{Math.round(a11y.escalaTexto * 100)}%</output><input type="range" min={0.8} max={2} step={0.05} value={a11y.escalaTexto} onChange={(e) => onChange({ escalaTexto: Number(e.target.value) })} /></label>
            <label>Tamaño de objetivos <output>{a11y.tamanoObjetivos}px</output><input type="range" min={40} max={72} step={2} value={a11y.tamanoObjetivos} onChange={(e) => onChange({ tamanoObjetivos: Number(e.target.value) })} /></label>
            <label>Permanencia <output>{a11y.permanenciaMs}ms</output><input type="range" min={500} max={8000} step={250} value={a11y.permanenciaMs} onChange={(e) => onChange({ permanenciaMs: Number(e.target.value) })} /></label>
            <label>Velocidad voz <output>{a11y.velocidadVoz.toFixed(2)}x</output><input type="range" min={0.5} max={2} step={0.1} value={a11y.velocidadVoz} onChange={(e) => onChange({ velocidadVoz: Number(e.target.value) })} /></label>
            <label>Volumen voz <output>{Math.round(a11y.volumenVoz * 100)}%</output><input type="range" min={0} max={1} step={0.05} value={a11y.volumenVoz} onChange={(e) => onChange({ volumenVoz: Number(e.target.value) })} /></label>
            <label>Alcance <output>{a11y.alcancePx}px</output><input type="range" min={0} max={160} step={4} value={a11y.alcancePx} onChange={(e) => onChange({ alcancePx: Number(e.target.value) })} /></label>
          </div>

          <div className="a11y-actions">
            <button type="button" onClick={() => narrar('Probar voz')} className="a11y-btn">Probar voz</button>
            <button type="button" onClick={onReset} className="a11y-btn">Restablecer</button>
            <button type="button" onClick={() => setOpen(false)} className="a11y-btn a11y-btn-primary">Listo</button>
          </div>
          <p className="text-[10px] opacity-70">Tus ajustes se guardan en este dispositivo.</p>
        </aside>
        </Portal>
      ) : null}
    </>
  );
}
