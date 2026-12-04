import { useCallback, useEffect, useMemo, useState } from 'react';
import { cargarTTS, cortarVozDe, esperarGesto, registrarCorte } from '../lib/tts';
import { pickFemaleSpeechVoice } from '../../../shared/laura/lauraClient';

export type A11yProfile = 'none' | 'baja_vision' | 'movilidad' | 'motricidad' | 'cognitivo' | 'sordera' | 'fotosensibilidad';

export interface A11ySettings {
  profile: A11yProfile;
  // conmutadores
  altoContraste: boolean;
  menosMovimiento: boolean;
  menosBrillo: boolean;
  narracion: boolean;
  navegacionPorVoz: boolean;
  fuenteLegible: boolean;
  modoSimplificado: boolean;
  alertasVisuales: boolean;
  pulsacionSostenida: boolean;
  tiempoExtendido: boolean;
  sonido: boolean;
  lenguaSenas: boolean;
  // rangos
  escalaTexto: number;   // 0.8..2
  tamanoObjetivos: number; // px 40..72
  permanenciaMs: number; // 500..8000
  velocidadVoz: number;  // 0.5..2
  volumenVoz: number;    // 0..1
  alcancePx: number;     // 0..160 reach
}

export const A11Y_DEFAULT: A11ySettings = {
  profile: 'none',
  altoContraste: false, menosMovimiento: false, menosBrillo: false,
  narracion: false, navegacionPorVoz: false, fuenteLegible: false,
  modoSimplificado: false, alertasVisuales: false,
  pulsacionSostenida: false, tiempoExtendido: false, sonido: true,
  lenguaSenas: false,
  escalaTexto: 1, tamanoObjetivos: 46, permanenciaMs: 1500, velocidadVoz: 1, volumenVoz: 1, alcancePx: 0
};

export const A11Y_PROFILES: Record<A11yProfile, Partial<A11ySettings>> = {
  none: {},
  baja_vision: { escalaTexto: 1.35, altoContraste: true, fuenteLegible: true, tamanoObjetivos: 56, menosBrillo: true },
  movilidad: { tamanoObjetivos: 64, alcancePx: 90, tiempoExtendido: true, permanenciaMs: 3000 },
  motricidad: { tamanoObjetivos: 68, pulsacionSostenida: true, permanenciaMs: 4000, alcancePx: 60 },
  cognitivo: { modoSimplificado: true, menosMovimiento: true, narracion: true, tiempoExtendido: true, permanenciaMs: 5000 },
  sordera: { alertasVisuales: true, sonido: false, navegacionPorVoz: false, lenguaSenas: true },
  fotosensibilidad: { menosMovimiento: true, menosBrillo: true }
};

const KEY = 'totem.accesibilidad';

function load(): A11ySettings {
  try { const raw = localStorage.getItem(KEY); if (raw) return { ...A11Y_DEFAULT, ...JSON.parse(raw) }; } catch { /* noop */ }
  return A11Y_DEFAULT;
}

// Narración de la UI (panel de accesibilidad): usa la MISMA fuente de voz que
// Laura (/api/tts, voz Dalia). La voz del navegador sólo entra si el TTS del
// servidor no está disponible y queda marcada en el log.
let narracionAudio: HTMLAudioElement | null = null;
let narracionRevocar: (() => void) | null = null;
let narracionToken = 0;

function cortarNarracion() {
  narracionToken++;
  if (narracionAudio) {
    const a = narracionAudio;
    narracionAudio = null;
    a.onended = null;
    a.onerror = null;
    try { a.pause(); } catch { /* noop */ }
    try { a.removeAttribute('src'); a.load(); } catch { /* noop */ }
  }
  if (narracionRevocar) {
    const r = narracionRevocar;
    narracionRevocar = null;
    try { r(); } catch { /* noop */ }
  }
  try { window.speechSynthesis?.cancel(); } catch { /* noop */ }
}

// Laura corta la narración (y la narración corta a Laura) para que nunca
// suenen dos voces a la vez.
registrarCorte('narracion', cortarNarracion);

export function speak(text: string, rate = 1, volume = 1) {
  const limpio = String(text ?? '').trim();
  if (!limpio) return;
  cortarVozDe('laura');
  cortarNarracion();
  const lang = (document.documentElement.lang || 'es').split('-')[0].toLowerCase();
  const textoTTS = limpio.slice(0, 450);
  const token = narracionToken;
  void (async () => {
    const cargado = await cargarTTS(textoTTS, lang);
    if (token !== narracionToken) { cargado.revocar?.(); return; } // se cortó
    if (!cargado.ok || !cargado.url) {
      if (cargado.fallo === 'abortado') return;
      if (cargado.fallo === 'no-disponible') {
        console.warn(`[Accesibilidad] /api/tts no disponible (${cargado.fallo}${cargado.status ? ` HTTP ${cargado.status}` : ''}): voz del navegador como ÚLTIMO RECURSO.`);
        try {
          const synth = window.speechSynthesis;
          if (!synth || typeof SpeechSynthesisUtterance === 'undefined') return;
          synth.cancel();
          const u = new SpeechSynthesisUtterance(textoTTS);
          const voices = synth.getVoices?.() || [];
          const chosen = pickFemaleSpeechVoice(voices, document.documentElement.lang || 'es-VE');
          if (chosen) u.voice = chosen;
          u.pitch = 1.06;
          u.rate = rate;
          u.volume = volume;
          u.lang = document.documentElement.lang || 'es';
          synth.speak(u);
        } catch { /* noop */ }
        return;
      }
      console.warn(`[Accesibilidad] /api/tts falló de forma transitoria (${cargado.status ? `HTTP ${cargado.status}` : ''} ${cargado.detalle || ''}); se omite narración para mantener una sola voz.`);
      return;
    }
    const url = cargado.url;
    const revocar = () => { try { cargado.revocar?.(); } catch { /* noop */ } };
    const audio = new Audio(url);
    audio.playbackRate = rate;
    audio.volume = Math.max(0, Math.min(1, volume));
    narracionAudio = audio;
    narracionRevocar = revocar;
    const terminar = () => {
      if (narracionAudio === audio) narracionAudio = null;
      if (narracionRevocar === revocar) { narracionRevocar = null; revocar(); }
    };
    audio.onended = terminar;
    audio.onerror = () => {
      console.warn('[Accesibilidad] error reproduciendo el TTS de narración.');
      terminar();
    };
    try {
      await audio.play();
    } catch (e) {
      if (token !== narracionToken) { terminar(); return; }
      if ((e as { name?: string })?.name === 'NotAllowedError') {
        // Autoplay pendiente de gesto: se espera al primer toque y se sigue
        // con la MISMA voz (no se cambia a la del navegador).
        const hayGesto = await esperarGesto(15000);
        if (!hayGesto || token !== narracionToken || narracionAudio !== audio) { terminar(); return; }
        try { await audio.play(); } catch { terminar(); }
      } else {
        terminar();
      }
    }
  })();
}

export function useAccessibility() {
  const [a11y, setA11yState] = useState<A11ySettings>(load);

  const set = useCallback((patch: Partial<A11ySettings>) => setA11yState((s) => ({ ...s, ...patch })), []);
  const toggle = useCallback((key: keyof A11ySettings) => setA11yState((s) => ({ ...s, [key]: !(s[key] as boolean) })), []);
  const applyProfile = useCallback((profile: A11yProfile) => setA11yState((s) => ({ ...s, ...A11Y_PROFILES[profile], profile })), []);
  const reset = useCallback(() => setA11yState(A11Y_DEFAULT), []);

  useEffect(() => {
    try { localStorage.setItem(KEY, JSON.stringify(a11y)); } catch { /* noop */ }
    const b = document.body;
    const cls = b.className.split(/\s+/).filter((c) => c.startsWith('a11y-'));
    for (const c of cls) b.classList.remove(c);
    const add = (n: string, on: boolean) => { if (on) b.classList.add('a11y-' + n); };
    add('high-contrast', a11y.altoContraste); add('reduced-motion', a11y.menosMovimiento); add('low-brightness', a11y.menosBrillo);
    add('readable-font', a11y.fuenteLegible); add('simplified', a11y.modoSimplificado); add('visual-alerts', a11y.alertasVisuales);
    add('hold', a11y.pulsacionSostenida); add('no-sound', !a11y.sonido);
    b.dataset.a11yProfile = a11y.profile;
    const r = document.documentElement.style;
    r.setProperty('--a11y-text-scale', String(a11y.escalaTexto));
    r.setProperty('--a11y-target', `${a11y.tamanoObjetivos}px`);
    r.setProperty('--a11y-permanencia', `${a11y.permanenciaMs}ms`);
    r.setProperty('--a11y-reach', `${a11y.alcancePx}px`);
    r.setProperty('--a11y-voice-rate', String(a11y.velocidadVoz));
    r.setProperty('--a11y-voice-volume', String(a11y.volumenVoz));
    return () => {
      const activeCls = document.body.className.split(/\s+/).filter((c) => c.startsWith('a11y-'));
      for (const c of activeCls) document.body.classList.remove(c);
      delete document.body.dataset.a11yProfile;
    };
  }, [a11y]);

  // atajo Alt+A
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.altKey && (e.key === 'a' || e.key === 'A'))) return;
      e.preventDefault();
      document.dispatchEvent(new CustomEvent('totem:a11y'));
    };
    document.addEventListener('keydown', onKey); return () => document.removeEventListener('keydown', onKey);
  }, []);

  return useMemo(() => ({ a11y, set, toggle, applyProfile, reset }), [a11y, set, toggle, applyProfile, reset]);
}
