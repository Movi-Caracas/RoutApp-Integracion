import { useCallback, useEffect, useRef, useState } from 'react';
import type { Lang } from '../data/types';
import { fetchPlaces, fetchRoute, sendChat, type ChatMessage } from '../lib/api';
import { AiAuroraBlob } from './lightswind/ai-aurora-blob';
import { Portal } from './Portal';
import { track } from '../lib/analytics';
import { logDebug } from '../lib/apiDebug';
import { toast } from '../hooks/use-toast';
import { ADVERTISEMENTS } from '../data/ads';
import { DESTINATIONS, closestDestination } from '../data/destinations';
import { EVENTS_DATA } from '../data/events';
import type { Destination } from '../data/types';
import { pick } from '../data/i18n';
import { idiomaDeFraseCatalogo, matchUiCatalog, respuestaUiCatalog } from '../lib/uiVoiceCatalog';
import { QuickReplies } from './QuickReplies';
import { cancelarEsperaGesto, cancelarTTS, cargarTTS, cortarVozDe, esperarGesto, registrarCorte, urlTTS } from '../lib/tts';
import { pickFemaleSpeechVoice } from '../../../shared/laura/lauraClient';

const STRINGS: Record<Lang, { title: string; placeholder: string; send: string; close: string; listen: string; stop: string; listening: string; noVoice: string }> = {
  es: { title: 'Laura', placeholder: 'Pregúntame por rutas, contratiempos o lugares cerca…', send: 'Enviar', close: 'Cerrar', listen: 'Hablar con Laura', stop: 'Detener', listening: 'Escuchando… toca para enviar', noVoice: 'Voz no disponible en este navegador.' },
  en: { title: 'Laura', placeholder: 'Ask about routes, incidents or nearby places…', send: 'Send', close: 'Close', listen: 'Talk to Laura', stop: 'Stop', listening: 'Listening… tap to send', noVoice: 'Voice not available in this browser.' },
  zh: { title: 'Laura', placeholder: '询问路线、突发情况或附近地点…', send: '发送', close: '关闭', listen: '与 Laura 交谈', stop: '停止', listening: '正在聆听…点击发送', noVoice: '浏览器不支持语音。' },
  ru: { title: 'Laura', placeholder: 'Спросите о маршрутах, происшествиях или местах рядом…', send: 'Отправить', close: 'Закрыть', listen: 'Говорить с Лаурой', stop: 'Стоп', listening: 'Слушаю… нажмите, чтобы отправить', noVoice: 'Голос недоступен.' },
  fa: { title: 'Laura', placeholder: 'درباره مسیرها، حوادث یا مکان‌های نزدیک بپرسید…', send: 'ارسال', close: 'بستن', listen: 'با لورا صحبت کنید', stop: 'توقف', listening: 'در حال گوش دادن… برای ارسال ضربه بزنید', noVoice: 'صدا در دسترس نیست.' },
  tr: { title: 'Laura', placeholder: 'Rotalar, aksamalar veya yakındaki yerler hakkında sorun…', send: 'Gönder', close: 'Kapat', listen: "Laura ile konuş", stop: 'Durdur', listening: 'Dinleniyor… göndermek için dokun', noVoice: 'Ses desteklenmiyor.' },
  pt: { title: 'Laura', placeholder: 'Pergunte sobre rotas, contratempos ou lugares próximos…', send: 'Enviar', close: 'Fechar', listen: 'Falar com a Laura', stop: 'Parar', listening: 'Ouvindo… toque para enviar', noVoice: 'Voz não disponível neste navegador.' }
};

// Ritmo de voz un poco más ágil, también usado por el tutorial.
const VOICE_RATE = 1.15;

let currentAudio: HTMLAudioElement | null = null;
// El elemento que desbloquea el audio es independiente del que habla: reutilizarlo
// era lo que provocaba "play() request was interrupted by a call to pause()".
let unlockEl: HTMLAudioElement | null = null;
let audioUnlocked = false;
// Para que un audio cortado libere siempre a quien estaba esperando su fin.
let pendingSpeak: (() => void) | null = null;
// WAV en memoria de la utterance en curso (blob de /api/tts): se revoca al terminar.
let blobRevocar: (() => void) | null = null;
// Momento en que empezó la última respuesta: evita que la propia voz se tome
// como wake word durante el primer segundo.
let ultimoAudioEnMs = 0;
// Generaciones: una respuesta interrumpida no debe ejecutar sus callbacks ni
// reabrir el micrófono cuando ya llegó una instrucción nueva.
let speechGeneration = 0;
let conversacionGeneration = 0;
// Deduplicación global (comparte instancias durante el cambio lock -> home).
let ultimoEnvioGlobal = { texto: '', ts: 0 };

// El autoplay sólo se desbloquea con un gesto REAL del usuario. Antes
// unlockAudio() marcaba audioUnlocked=true aunque play() fuera rechazado con
// NotAllowedError, así que el saludo (1,4 s tras cargar, antes de cualquier
// toque) se rendía y acababa en el fallback: dos voces distintas.
const GESTO_OPT: AddEventListenerOptions = { capture: true, passive: true };
const GESTO_QUITAR: EventListenerOptions = { capture: true };
let gestoUnlock: (() => void) | null = null;
let audioCtxUnlock: AudioContext | null = null;
// WAV silencioso mínimo válido (1 muestra, 8kHz, 16-bit mono) para desbloquear autoplay.
const SILENT_WAV = 'data:audio/wav;base64,UklGRiYAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQIAAAAAAA==';

function quitarGestosUnlock() {
  if (!gestoUnlock) return;
  const g = gestoUnlock;
  gestoUnlock = null;
  try {
    document.removeEventListener('pointerdown', g, GESTO_QUITAR);
    document.removeEventListener('keydown', g, GESTO_QUITAR);
    document.removeEventListener('touchstart', g, GESTO_QUITAR);
  } catch { /* noop */ }
}

function desbloquearPorGesto() {
  audioUnlocked = true;
  quitarGestosUnlock();
}

function intentarDesbloqueo() {
  try {
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (Ctx) {
      audioCtxUnlock = audioCtxUnlock || new Ctx();
      if (audioCtxUnlock.state === 'suspended') void audioCtxUnlock.resume().catch(() => { /* noop */ });
    }
  } catch { /* noop */ }
  try {
    unlockEl = new Audio(SILENT_WAV);
    unlockEl.preload = 'auto';
    unlockEl.muted = true;
    unlockEl.volume = 0;
    const p = unlockEl.play();
    if (p && typeof p.then === 'function') p.then(desbloquearPorGesto, () => { /* aún sin gesto */ });
    else desbloquearPorGesto();
    window.setTimeout(() => { try { unlockEl?.pause(); } catch { /* noop */ } }, 250);
  } catch { /* sin audio */ }
}

function unlockAudio() {
  if (audioUnlocked) return;
  if (!gestoUnlock) {
    gestoUnlock = () => { intentarDesbloqueo(); };
    try {
      document.addEventListener('pointerdown', gestoUnlock, GESTO_OPT);
      document.addEventListener('keydown', gestoUnlock, GESTO_OPT);
      document.addEventListener('touchstart', gestoUnlock, GESTO_OPT);
    } catch { /* noop */ }
  }
  intentarDesbloqueo();
}

function detenerAudio(razon: string, invalidar = true) {
  if (invalidar) speechGeneration++;
  // Corta también la carga en curso de /api/tts y la espera de gesto para que
  // nadie quede colgado dentro de speak().
  cancelarTTS();
  cancelarEsperaGesto();
  if (currentAudio) {
    const a = currentAudio;
    currentAudio = null;
    a.onended = null;
    a.onerror = null;
    try { a.pause(); } catch { /* noop */ }
    try { a.removeAttribute('src'); a.load(); } catch { /* noop */ }
  }
  if (blobRevocar) {
    const r = blobRevocar;
    blobRevocar = null;
    try { r(); } catch { /* noop */ }
  }
  try { window.speechSynthesis?.cancel(); } catch { /* noop */ }
  // Antes el await de speak() se quedaba colgado para siempre cuando otra
  // respuesta (o una interrupción) cortaba el audio.
  const liberar = pendingSpeak;
  pendingSpeak = null;
  liberar?.();
  logDebug({ method: 'AUDIO', url: 'tts:stop', ok: true, body: razon });
}

// La narración de accesibilidad corta a Laura (y al revés) para que nunca
// suenen dos voces a la vez.
registrarCorte('laura', () => detenerAudio('narracion de accesibilidad'));

function speechLang(l: Lang): string {
  return ({ es: 'es-VE', en: 'en-US', zh: 'zh-CN', ru: 'ru-RU', fa: 'fa-IR', tr: 'tr-TR', pt: 'pt-BR' } as Record<Lang, string>)[l] || 'es-VE';
}

// ÚLTIMO RECURSO ABSOLUTO: sólo se llega aquí cuando /api/tts no está
// disponible tras agotar los reintentos. Nunca por autoplay ni por un error
// transitorio (eso se reintenta dentro de speak()). Queda marcado en el log
// para que cualquier voz distinta a la del servidor sea detectable.
function fallbackSpeech(text: string, langCode: string, onEnd?: () => void, gen = -1) {
  let resuelto = false;
  const terminar = () => { if (resuelto) return; resuelto = true; onEnd?.(); };
  try {
    if (typeof window === 'undefined' || !window.speechSynthesis || typeof SpeechSynthesisUtterance === 'undefined') { terminar(); return; }
    // Si esta respuesta ya fue interrumpida por otra mas nueva, no la hablemos
    // (evita que un fallback atrasado corte el audio de la respuesta actual).
    if (gen >= 0 && gen !== speechGeneration) { terminar(); return; }
    window.speechSynthesis.cancel();
    try { window.speechSynthesis.resume?.(); } catch { /* noop */ }
    const u = new SpeechSynthesisUtterance(text.slice(0, 450));
    u.lang = langCode || 'es-VE';
    u.rate = VOICE_RATE;
    try {
      const voices = window.speechSynthesis.getVoices?.() || [];
      const matchedVoice = pickFemaleSpeechVoice(voices, u.lang || 'es-VE');
      if (matchedVoice) {
        u.voice = matchedVoice;
        const femaleRegex = /dalia|sabina|helena|monica|mónica|laura|paloma|paulina|salome|salomé|camila|sofia|sofía|ximena|valeria|elena|lucia|lucía|maría|maria|zira|aria|jenny|samantha|victoria|karen|tessa|luciana|francisca|irina|milena|svetlana|katya|female|mujer|femenin/i;
        if (!femaleRegex.test(matchedVoice.name || '')) {
          u.pitch = 1.12;
        } else {
          u.pitch = 1.04;
        }
      }
    } catch { /* noop */ }
    u.onend = () => { if (gen >= 0 && gen !== speechGeneration) return; terminar(); };
    u.onerror = () => { if (gen >= 0 && gen !== speechGeneration) return; terminar(); };
    logDebug({ method: 'AUDIO', url: 'VOZ-NAVEGADOR-FALLBACK', ok: false, error: `speechSynthesis lang=${u.lang}` });
    console.warn(`[Laura] VOZ DEL NAVEGADOR (fallback): /api/tts no disponible. lang=${u.lang} texto="${text.slice(0, 60)}"`);
    window.speechSynthesis.speak(u);
    // Algunos navegadores no disparan onend ni onerror: sin este guard el
    // caption se quedaba "hablando" para siempre sin emitir sonido.
    window.setTimeout(() => {
      if (resuelto) return;
      if (gen >= 0 && gen !== speechGeneration) return;
      try { window.speechSynthesis.cancel(); } catch { /* noop */ }
      terminar();
    }, 30000);
  } catch { terminar(); }
}

function normalizeVoz(s: string): string {
  return normalize(s).replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();
}

type EstadoRep = 'ended' | 'autoplay' | 'error' | 'interrumpido';

function dormir(ms: number): Promise<void> {
  return new Promise<void>((resolve) => { window.setTimeout(resolve, ms); });
}

/**
 * Reproduce una respuesta con la voz del servidor (/api/tts, Dalia).
 * Política de voz (una sola voz):
 *  - La descarga se reintenta ante fallos transitorios (ver lib/tts.ts).
 *  - El autoplay bloqueado espera al primer gesto del usuario y sigue con la
 *    MISMA voz: nunca se cambia a la voz del navegador por un toque pendiente.
 *  - speechSynthesis sólo entra si el TTS del servidor no está disponible, y
 *    queda marcado en el log como VOZ-NAVEGADOR-FALLBACK.
 */
async function speak(text: string, onEnd?: () => void, langCode = 'es-VE') {
  if (!text.trim()) { onEnd?.(); return; }
  detenerAudio('nueva respuesta');
  cortarVozDe('narracion');
  const gen = speechGeneration;
  ultimoAudioEnMs = Date.now();
  let finished = false;
  let resolverInterno: ((e: EstadoRep) => void) | null = null;
  let guard: number | null = null;
  // detenerAudio() lo invoca para liberar cualquier espera en curso.
  const liberar = () => { resolverInterno?.('interrumpido'); };
  const finish = () => {
    if (finished) return;
    finished = true;
    if (guard !== null) { window.clearTimeout(guard); guard = null; }
    resolverInterno = null;
    if (pendingSpeak === liberar) pendingSpeak = null;
    if (blobRevocar) {
      const r = blobRevocar;
      blobRevocar = null;
      try { r(); } catch { /* noop */ }
    }
    // Una respuesta cortada por otra no debe ejecutar su callback (podría
    // reabrir el micro encima de la nueva respuesta).
    if (gen === speechGeneration) onEnd?.();
  };
  pendingSpeak = liberar;

  try {
    // El código corto es el que entiende el backend (en, es, pt...). Antes no
    // se enviaba y AssemblyAI siempre hablaba español aunque la UI estuviera
    // en inglés.
    const ttsLang = (langCode || 'es-VE').split('-')[0].toLowerCase();
    const textoTTS = text.slice(0, 450);
    const urlAudio = urlTTS(textoTTS, ttsLang);
    logDebug({ method: 'GET', url: urlAudio, body: `texto=${textoTTS}&v=dalia&lang=${ttsLang}` });

    const cargado = await cargarTTS(textoTTS, ttsLang);
    if (finished) { cargado.revocar?.(); return; }
    if (cargado.fallo === 'abortado' || gen !== speechGeneration) { cargado.revocar?.(); finish(); return; }
    if (!cargado.ok || !cargado.url) {
      if (cargado.fallo === 'no-disponible') {
        // Último recurso absoluto: el proveedor TTS no está configurado/disponible.
        logDebug({
          method: 'AUDIO',
          url: 'VOZ-NAVEGADOR-FALLBACK',
          ok: false,
          status: cargado.status,
          error: `${cargado.fallo} tras ${cargado.intentos ?? 1} intento(s) en ${cargado.ms ?? 0}ms: ${cargado.detalle || ''}`,
        });
        console.warn(`[Laura] /api/tts no disponible (${cargado.fallo}${cargado.status ? ` HTTP ${cargado.status}` : ''}): voz del navegador como ÚLTIMO RECURSO.`);
        fallbackSpeech(text, langCode, finish, gen);
        return;
      }
      // Fallo transitorio agotado: UNA sola voz. No se usa speechSynthesis.
      logDebug({
        method: 'AUDIO',
        url: 'tts:omitido',
        ok: false,
        status: cargado.status,
        error: `transitorio agotado tras ${cargado.intentos ?? 1} intento(s) en ${cargado.ms ?? 0}ms: ${cargado.detalle || ''}`,
      });
      console.warn(`[Laura] /api/tts falló de forma transitoria (${cargado.status ? `HTTP ${cargado.status}` : ''} ${cargado.detalle || ''}); se omite audio para mantener una sola voz.`);
      finish();
      return;
    }
    blobRevocar = cargado.revocar ?? null;
    const urlBlob = cargado.url;
    // El guard sólo cubre "la reproducción nunca termina": la descarga ya está
    // hecha y con su propio presupuesto. Antes castigaba también la descarga
    // (max(12000, len*90)) y una generación en frío de una frase larga cortaba
    // el TTS a mitad y arrancaba la voz del navegador encima.
    const maxMs = Math.min(90000, Math.max(20000, Math.ceil(textoTTS.length * 200)));
    const MAX_INTENTOS = 3;
    let intentos = 0;

    while (!finished && gen === speechGeneration && intentos < MAX_INTENTOS) {
      intentos++;
      const estado = await new Promise<EstadoRep>((resolve) => {
        const audio = new Audio();
        audio.preload = 'auto';
        audio.src = urlBlob;
        audio.muted = false;
        audio.playbackRate = VOICE_RATE;
        try {
          const vol = Number(getComputedStyle(document.documentElement).getPropertyValue('--a11y-voice-volume') || '1') || 1;
          audio.volume = Math.max(0, Math.min(1, vol));
        } catch { /* noop */ }
        let resuelto = false;
        const terminar = (e: EstadoRep) => {
          if (resuelto) return;
          resuelto = true;
          if (guard !== null) { window.clearTimeout(guard); guard = null; }
          if (resolverInterno === terminar) resolverInterno = null;
          if (currentAudio === audio) currentAudio = null;
          audio.onended = null;
          audio.onerror = null;
          resolve(e);
        };
        resolverInterno = terminar;
        currentAudio = audio;
        guard = window.setTimeout(() => {
          logDebug({ method: 'AUDIO', url: urlAudio, ok: false, error: `tts timeout ${maxMs}ms (intento ${intentos})` });
          try { audio.pause(); } catch { /* noop */ }
          terminar('error');
        }, maxMs);
        audio.onended = () => {
          logDebug({ method: 'AUDIO', url: urlAudio, status: 200, ok: true, body: text.slice(0, 120) });
          terminar('ended');
        };
        audio.onerror = () => {
          logDebug({ method: 'AUDIO', url: urlAudio, ok: false, error: `tts audio error ${audio.error?.code ?? ''} (intento ${intentos})` });
          terminar('error');
        };
        try {
          const p = audio.play();
          if (p && typeof p.then === 'function') {
            p.then(
              () => { /* reproduciendo */ },
              (e: unknown) => {
                const nombre = (e as { name?: string })?.name;
                if (nombre === 'AbortError') terminar('interrumpido');
                else if (nombre === 'NotAllowedError') terminar('autoplay');
                else terminar('error');
              },
            );
          }
        } catch (e) {
          const nombre = (e as { name?: string })?.name;
          if (nombre === 'AbortError') terminar('interrumpido');
          else if (nombre === 'NotAllowedError') terminar('autoplay');
          else terminar('error');
        }
      });

      if (finished) return;
      if (estado === 'interrumpido' || gen !== speechGeneration) return;
      if (estado === 'ended') { finish(); return; }
      if (estado === 'autoplay') {
        // Documento sin gesto del usuario: esperamos al primer toque y
        // continuamos con la MISMA voz del servidor.
        logDebug({ method: 'AUDIO', url: 'tts:autoplay', ok: false, error: `play() bloqueado (intento ${intentos})` });
        const hayGesto = await esperarGesto(25000);
        if (finished || gen !== speechGeneration) return;
        if (!hayGesto) {
          logDebug({ method: 'AUDIO', url: 'tts:autoplay', ok: false, error: 'sin gesto del usuario: audio omitido (sin voz de respaldo)' });
          console.warn('[Laura] Audio bloqueado por autoplay y sin gesto del usuario: se omite la reproducción (no se usa la voz del navegador).');
          finish();
          return;
        }
        continue;
      }
      // 'error': el WAV ya está descargado, se reintenta con otro elemento.
      if (intentos < MAX_INTENTOS) await dormir(350);
    }
    if (finished || gen !== speechGeneration) return;
    // Un reintento con re-descarga por si el blob estaba corrupto; sigue siendo
    // la misma voz del servidor. Si tampoco se puede, se omite (UNA sola voz).
    logDebug({ method: 'AUDIO', url: 'tts:reintento', ok: false, error: `reproducción falló tras ${intentos} intento(s); re-descargando` });
    try {
      if (blobRevocar) { const r = blobRevocar; blobRevocar = null; try { r(); } catch { /* noop */ } }
      const rec = await cargarTTS(textoTTS, ttsLang, { intentos: 2, timeoutMs: 22000 });
      if (!finished && gen === speechGeneration && rec.ok && rec.url) {
        blobRevocar = rec.revocar ?? null;
        const a2 = new Audio();
        a2.preload = 'auto';
        a2.src = rec.url;
        a2.playbackRate = VOICE_RATE;
        try { const vol = Number(getComputedStyle(document.documentElement).getPropertyValue('--a11y-voice-volume') || '1') || 1; a2.volume = Math.max(0, Math.min(1, vol)); } catch { /* noop */ }
        const ok2 = await new Promise<boolean>((resolve) => {
          let done = false;
          const fin = (v: boolean) => {
            if (done) return;
            done = true;
            window.clearTimeout(g2);
            if (resolverInterno === interrumpir2) resolverInterno = null;
            if (currentAudio === a2) currentAudio = null;
            a2.onended = null;
            a2.onerror = null;
            resolve(v);
          };
          const interrumpir2 = (_e?: EstadoRep) => fin(false);
          resolverInterno = interrumpir2;
          const g2 = window.setTimeout(() => { try { a2.pause(); } catch { /* noop */ } fin(false); }, maxMs);
          a2.onended = () => fin(true);
          a2.onerror = () => fin(false);
          currentAudio = a2;
          try {
            const p2 = a2.play();
            if (p2 && typeof p2.then === 'function') p2.then(() => { /* ok */ }, (e: unknown) => {
              const n = (e as { name?: string })?.name;
              if (n === 'NotAllowedError') {
                void esperarGesto(25000).then((hay) => {
                  if (hay && !finished && gen === speechGeneration) { a2.play().catch(() => fin(false)); }
                  else fin(false);
                });
              } else fin(false);
            });
          } catch { fin(false); }
        });
        if (ok2) { finish(); return; }
      } else if (rec.revocar) { try { rec.revocar(); } catch { /* noop */ } }
    } catch { /* noop */ }
    if (finished || gen !== speechGeneration) return;
    logDebug({ method: 'AUDIO', url: 'tts:omitido', ok: false, error: `reproducción TTS falló tras ${intentos} intento(s) y re-descarga` });
    console.warn(`[Laura] Reproducción TTS falló tras reintentos y re-descarga; se omite audio para mantener una sola voz.`);
    finish();
  } catch (e) {
    if (finished || gen !== speechGeneration) return;
    logDebug({ method: 'AUDIO', url: 'tts:omitido', ok: false, error: String(e) });
    console.warn(`[Laura] Excepción al preparar el TTS (${String(e)}); se omite audio para mantener una sola voz.`);
    finish();
  }
}

function normalize(s: string) {
  return s.toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '').trim();
}

function detectLangFromText(text: string, uiLang: Lang): Lang | null {
  const t = text.trim();
  if (!t) return null;
  if (/[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff]/.test(t)) return 'zh';
  if (/[\u0400-\u04FF]/.test(t)) return 'ru';
  if (/[\u0600-\u06FF]/.test(t)) return 'fa';
  const q = normalize(t);
  // Sólo marcas inequívocas: palabras como "como", "ir" o "comida" aparecen
  // en varios idiomas a la vez y hacían que una orden suelta ("entrar como
  // invitado") cambiara la interfaz entera sin que nadie pidiera el cambio.
  const score = (words: string[]) => words.filter(w => q.includes(w)).length;
  const en = score(['hello','hi','where','how','route','bus','nearby','nearest','please','thanks','i want','to go','pharmacy','drugstore','shopping','find','sign in','guest','where is','how do i']);
  const es = score(['hola','quiero','dónde','donde','ruta','eventos','cerca','por favor','gracias','autobus','autobús','invitado','registrarme','iniciar sesion','dónde está','cómo llego']);
  const pt = score(['convidado','obrigado','obrigada','quero','perto','rotas','criar conta','sessao','sessão','entrar sem conta','por favor','onde está','como chegar']);
  const zh = score(['你好','请问','怎么','路线','附近','谢谢','请','地铁','公交','酒店','医院','药店']);
  const ru = score(['привет','где','как','маршрут','автобус','поблизости','пожалуйста','спасибо','гостиница','больница','аптека']);
  const fa = score(['سلام','کجاست','چگونه','مسیر','اتوبوس','نزدیک','لطفا','ممنون','هتل','بیمارستان','داروخانه']);
  const tr = score(['merhaba','nerede','nasıl','rota','otobüs','yakında','lütfen','teşekkür','otel','hastane','eczane']);
  const scores: Record<string, number> = { en, es, pt, zh, ru, fa, tr };
  const best = Math.max(en, es, pt, zh, ru, fa, tr);
  if (best < 2) return null;
  // Empates: preferimos el idioma actual de la interfaz para no cambiar sin motivo.
  if (scores[uiLang] === best) return uiLang;
  const orden: Lang[] = ['en','es','pt','zh','ru','fa','tr'];
  for (const code of orden) {
    if (scores[code] === best) return code;
  }
  return null;
}

/** Respuesta en el idioma activo, con español e inglés como respaldo. */
function loc(lang: Lang, es: string, en: string, pt: string): string {
  return lang === 'pt' ? pt : lang === 'en' ? en : es;
}

// Igual que loc(), pero con los siete idiomas de la interfaz.
function loc7(textos: Record<Lang, string>, lang: Lang): string {
  return textos[lang] || textos.es;
}

const decimal = (valor: number, lang: Lang) => {
  if (Math.abs(valor - Math.round(valor)) < 0.05) return String(Math.round(valor));
  const txt = valor.toFixed(1);
  return lang === 'en' || lang === 'zh' ? txt : txt.replace('.', ',');
};

/** Distancias habladas: metros por debajo de 1 km y kilómetros después. */
function hablarDistancia(metros: number, lang: Lang): string {
  const m = Math.round(metros / 10) * 10;
  if (m < 1000) {
    return loc7({ es: `${m} metros`, en: `${m} meters`, pt: `${m} metros`, zh: `${m} 米`, ru: `${m} метров`, fa: `${m} متر`, tr: `${m} metre` }, lang);
  }
  const km = decimal(m / 1000, lang);
  return loc7({ es: `${km} kilómetros`, en: `${km} kilometers`, pt: `${km} quilômetros`, zh: `${km} 公里`, ru: `${km} километра`, fa: `${km} کیلومتر`, tr: `${km} kilometre` }, lang);
}

/** Duraciones habladas: minutos por debajo de una hora y horas después. */
function hablarDuracion(minutos: number, lang: Lang): string {
  if (minutos < 1) return loc7({ es: 'menos de un minuto', en: 'less than a minute', pt: 'menos de um minuto', zh: '不到一分钟', ru: 'меньше минуты', fa: 'کمتر از یک دقیقه', tr: 'bir dakikadan az' }, lang);
  if (minutos < 60) {
    const n = Math.round(minutos);
    return loc7({
      es: n === 1 ? '1 minuto' : `${n} minutos`,
      en: n === 1 ? '1 minute' : `${n} minutes`,
      pt: n === 1 ? '1 minuto' : `${n} minutos`,
      zh: `${n} 分钟`, ru: n === 1 ? '1 минута' : `${n} минут`,
      fa: `${n} دقیقه`, tr: `${n} dakika`,
    }, lang);
  }
  const horas = Math.floor(minutos / 60);
  const resto = Math.round(minutos - horas * 60);
  if (resto === 0) {
    return loc7({
      es: horas === 1 ? '1 hora' : `${horas} horas`,
      en: horas === 1 ? '1 hour' : `${horas} hours`,
      pt: horas === 1 ? '1 hora' : `${horas} horas`,
      zh: `${horas} 小时`, ru: horas === 1 ? '1 час' : `${horas} часов`,
      fa: horas === 1 ? '۱ ساعت' : `${horas} ساعت`, tr: horas === 1 ? '1 saat' : `${horas} saat`,
    }, lang);
  }
  return loc7({
    es: `${horas} hora${horas === 1 ? '' : 's'} y ${resto} minutos`,
    en: `${horas} hour${horas === 1 ? '' : 's'} ${resto} minutes`,
    pt: `${horas} hora${horas === 1 ? '' : 's'} e ${resto} minutos`,
    zh: `${horas} 小时${resto} 分钟`,
    ru: `${horas} час ${resto} минут`,
    fa: `${horas} ساعت و ${resto} دقیقه`,
    tr: `${horas} saat ${resto} dakika`,
  }, lang);
}

// "Laura" se reconoce mejor en un locale latino aunque la interfaz esté en
// chino, ruso o persa; la orden posterior sí usa el idioma de la interfaz.
function wakeLang(l: Lang): string {
  return speechLang(l);
}

/**
 * El reconocedor no siempre escribe «Laura»: a baja voz o con ruido escribe
 * «lauraa», «loura», «la ura» o se queda en un resultado parcial. Aceptamos
 * esas variantes (con un sólo error de transcripción) para no obligar a gritar
 * ni a repetir el nombre. Devuelve también dónde estaba para extraer la orden.
 */
function coincidenciaLaura(texto: string): { indice: number; longitud: number; variante: string } | undefined {
  const q = normalizeVoz(texto);
  const directa = q.match(/\bla\s*ura\b|\blaura+\b|\bloura\b|\blowera\b|\blaurita\b/);
  if (directa && directa.index !== undefined) {
    return { indice: directa.index, longitud: directa[0].length, variante: directa[0] };
  }
  let offset = 0;
  for (const token of q.split(/\s+/).filter(Boolean)) {
    const i = q.indexOf(token, offset);
    offset = i + token.length;
    if (token.length < 4 || token.length > 8) continue;
    const objetivo = 'laura';
    let errores = Math.abs(token.length - objetivo.length);
    for (let j = 0; j < Math.min(token.length, objetivo.length); j++) {
      if (token[j] !== objetivo[j]) errores++;
    }
    if (errores <= 1) return { indice: i, longitud: token.length, variante: token };
  }
  return undefined;
}

// Resumen hablado de las variantes calculadas sobre el grafo OSM local.
function hablarAlternativas(alternativas: any[] | undefined, lang: Lang): string {
  if (!alternativas || alternativas.length < 2) return '';
  const partes = alternativas.slice(0, 3).map((a, i) => {
    const numero = loc7({ es: `opción ${i + 1}`, en: `option ${i + 1}`, pt: `opção ${i + 1}`, zh: `方案${i + 1}`, ru: `вариант ${i + 1}`, fa: `گزینه ${i + 1}`, tr: `seçenek ${i + 1}` }, lang);
    return `${numero}, ${a.perfil}: ${hablarDistancia(a.distancia_m, lang)}, ${hablarDuracion(a.duracion_min, lang)}`;
  });
  return loc7({
    es: ` Tengo ${alternativas.length} rutas calculadas: ${partes.join('; ')}. Puedo marcar la que prefieras.`,
    en: ` I calculated ${alternativas.length} routes: ${partes.join('; ')}. I can draw the one you prefer.`,
    pt: ` Tenho ${alternativas.length} rotas calculadas: ${partes.join('; ')}. Posso marcar a que preferir.`,
    zh: ` 我算出 ${alternativas.length} 条路线：${partes.join('；')}。可以标记你喜欢的路线。`,
    ru: ` Рассчитано ${alternativas.length} варианта: ${partes.join('; ')}. Могу показать любой из них.`,
    fa: ` ${alternativas.length} مسیر محاسبه کردم: ${partes.join('؛ ')}. هر کدام را بخواهید نمایش میدهم.`,
    tr: ` ${alternativas.length} rota hesapladım: ${partes.join('; ')}. Tercih ettiğinizi çizebilirim.`,
  }, lang);
}

// El nombre del idioma se dice en el idioma al que se cambia: "English" en
// inglés, "español" en español, "português" en portugués.
const NOMBRES_IDIOMA: Record<Lang, { es: string; en: string; pt: string }> = {
  es: { es: 'español', en: 'Spanish', pt: 'espanhol' },
  en: { es: 'inglés', en: 'English', pt: 'inglês' },
  pt: { es: 'portugués', en: 'Portuguese', pt: 'português' },
  zh: { es: 'chino', en: 'Chinese', pt: 'chinês' },
  ru: { es: 'ruso', en: 'Russian', pt: 'russo' },
  fa: { es: 'persa', en: 'Persian', pt: 'persa' },
  tr: { es: 'turco', en: 'Turkish', pt: 'turco' },
};
function nombreIdioma(code: Lang, marco: Lang): string {
  const base = marco === 'en' ? 'en' : marco === 'pt' ? 'pt' : 'es';
  return NOMBRES_IDIOMA[code]?.[base] || code;
}

// El reconocedor de voz trabaja con el idioma activo de la interfaz. Cuando la
// UI está en portugués y el usuario dice la orden en español, Chrome la
// transcribe como portugués ("mude o idioma para espanhol"). Por eso se aceptan
// todas las formas del nombre de cada idioma, no sólo la del idioma actual.
// Sin esto la orden parecía no hacer nada: llegaba al chat pero no disparaba
// ninguna acción de idioma.
const NOMBRES_IDIOMA_REGEX: Record<Lang, RegExp> = {
  en: /\b(ingles|ingl[eê]s|english|in english|en ingles|anglais)\b/,
  es: /\b(espanol|espa[nñ]ol|spanish|castellano|espanhol|espagnol|spaniel|spain)\b/,
  pt: /\b(portugues|portugu[eê]s|portuguese|portugais)\b/,
  zh: /\b(chino|chinese|chin[eê]s|mandar[ií]n|mandarin|中文|汉语|漢語)\b|中文|汉语|漢語/,
  ru: /\b(ruso|russian|russo|русский)\b|русский/,
  fa: /(?:\b(persa|farsi|persian)\b|فارسی|پارسی|دری)/,
  tr: /\b(turco|turkish|t[uü]rk[cç]e)\b|türkçe|turkce/i,
};

// Cualquier verbo usado para pedir un cambio de idioma en los idiomas de la
// interfaz (incluidos los que transcribe el reconocedor en portugués) y
// señales en escritura nativa (persa/árabe, ruso, chino, turco) para que
// "habla en persa/farsi/فارسی" se reconozca aunque el reconocimiento venga
// mezclado o en otro idioma.
const PIDE_IDIOMA_REGEX = /(cambia|cambiar|cambie|cambiate|change|switch|idioma|idiomas|lenguaje|lenguajes|language|l[íi]ngua|lingua|linguagem|habla|hablar|fala|fale|falar|speak|traduc|traduz|traduzir|translate|mude|mudar|muda|troque|trocar|troca|alterar|poner|pon|ponlo|ponla|volver|regresar|revenir|voltar|back|return|reset|original|default|padrao|anterior|زبان|فارسی|پارسی|صحبت|تغییر|русск|по-русски|中文|汉语|türkçe|turkce)/i;

const RETORNO_IDIOMA_REGEX = /\b(volver al (idioma )?(original|anterior|por defecto|español|espanol)|idioma original|idioma anterior|idioma por defecto|original language|default language|previous language|switch back|back to original|reset language|voltar ao idioma original|idioma padrao|volver al espanol|back to spanish|return to spanish|regresar al idioma original|regresar al espanol)\b/i;

function findDestination(q: string, lang: Lang): Destination | undefined {
  const destList = Object.values(DESTINATIONS) as unknown as Destination[];
  return destList.find((d) => {
    const n = normalize(pick(d.name, lang));
    const es = normalize(d.name.es);
    return q.includes(n) || q.includes(es) || q.includes(d.id.replace('_', ' '));
  });
}

// Todos los destinos mencionados, ordenados por aparición: el primero es el
// punto de partida y el segundo el destino en "de A a B".
function findDestinations(q: string, lang: Lang): Array<{ id: string; index: number }> {
  const out: Array<{ id: string; index: number }> = [];
  for (const d of Object.values(DESTINATIONS) as unknown as Destination[]) {
    for (const clave of [normalize(pick(d.name, lang)), normalize(d.name.es), d.id.replace(/_/g, ' ')]) {
      const i = q.indexOf(clave);
      if (i >= 0) { out.push({ id: d.id, index: i }); break; }
    }
  }
  return out.sort((a, b) => a.index - b.index);
}

function distMetros(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371000;
  const toRad = (v: number) => (v * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function getDestination(id: string | null | undefined): Destination | undefined {
  if (!id) return undefined;
  return (Object.values(DESTINATIONS) as unknown as Destination[]).find((d) => d.id === id);
}

function coordsEvento(ev: any): { lat: number; lng: number } | null {
  const zona = getDestination(ev?.destId);
  const lat = Number(ev?.lat ?? zona?.lat);
  const lng = Number(ev?.lng ?? zona?.lng);
  return Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : null;
}

/** Normaliza texto de eventos para que la voz TTS lo lea natural. */
function eventoTextoParaVoz(texto: string, lang: Lang): string {
  let t = String(texto || '').replace(/·/g, ',').replace(/\s+/g, ' ').trim();
  if (lang === 'es') {
    const dias: Record<string, string> = { 'LUN': 'lunes', 'MAR': 'martes', 'MIÉ': 'miércoles', 'MIE': 'miércoles', 'JUE': 'jueves', 'VIE': 'viernes', 'SÁB': 'sábado', 'SAB': 'sábado', 'DOM': 'domingo' };
    const meses: Record<string, string> = { 'ENE': 'enero', 'FEB': 'febrero', 'MAR': 'marzo', 'ABR': 'abril', 'MAY': 'mayo', 'JUN': 'junio', 'JUL': 'julio', 'AGO': 'agosto', 'SEP': 'septiembre', 'OCT': 'octubre', 'NOV': 'noviembre', 'DIC': 'diciembre' };
    t = t.replace(/\b(LUN|MAR|MIÉ|MIE|JUE|VIE|SÁB|SAB|DOM)\b/g, (m) => dias[m] || m);
    t = t.replace(/\b(ENE|FEB|MAR|ABR|MAY|JUN|JUL|AGO|SEP|OCT|NOV|DIC)\b/g, (m) => meses[m] || m);
    t = t.replace(/\b(\d{1,2}):(\d{2})\s*PM\b/gi, (_, h, m) => {
      const hh = Number(h); const h12 = hh % 12 || 12;
      return m === '00' ? `${h12} de la ${hh >= 6 ? 'noche' : 'tarde'}` : `${h12} y ${m} de la ${hh >= 6 ? 'noche' : 'tarde'}`;
    });
    t = t.replace(/\b(\d{1,2}):(\d{2})\s*AM\b/gi, (_, h, m) => {
      const hh = Number(h); const h12 = hh % 12 || 12;
      return m === '00' ? `${h12} de la mañana` : `${h12} y ${m} de la mañana`;
    });
  } else if (lang === 'en') {
    const dias: Record<string, string> = { 'MON': 'Monday', 'TUE': 'Tuesday', 'WED': 'Wednesday', 'THU': 'Thursday', 'FRI': 'Friday', 'SAT': 'Saturday', 'SUN': 'Sunday' };
    const meses: Record<string, string> = { 'JAN': 'January', 'FEB': 'February', 'MAR': 'March', 'APR': 'April', 'MAY': 'May', 'JUN': 'June', 'JUL': 'July', 'AUG': 'August', 'SEP': 'September', 'OCT': 'October', 'NOV': 'November', 'DEC': 'December' };
    t = t.replace(/\b(MON|TUE|WED|THU|FRI|SAT|SUN)\b/g, (m) => dias[m] || m);
    t = t.replace(/\b(JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC)\b/g, (m) => meses[m] || m);
    t = t.replace(/\b(\d{1,2}):(\d{2})\s*(AM|PM)\b/gi, (_, h, m, ap) => {
      const h12 = Number(h) % 12 || 12;
      const suf = ap.toUpperCase() === 'PM' ? 'P M' : 'A M';
      return m === '00' ? `${h12} ${suf}` : `${h12} ${m} ${suf}`;
    });
  } else if (lang === 'pt') {
    const dias: Record<string, string> = { 'SEG': 'segunda', 'TER': 'terça', 'QUA': 'quarta', 'QUI': 'quinta', 'SEX': 'sexta', 'SÁB': 'sábado', 'SAB': 'sábado', 'DOM': 'domingo' };
    const meses: Record<string, string> = { 'JAN': 'janeiro', 'FEV': 'fevereiro', 'MAR': 'março', 'ABR': 'abril', 'MAI': 'maio', 'JUN': 'junho', 'JUL': 'julho', 'AGO': 'agosto', 'SET': 'setembro', 'OUT': 'outubro', 'NOV': 'novembro', 'DEZ': 'dezembro' };
    t = t.replace(/\b(SEG|TER|QUA|QUI|SEX|SÁB|SAB|DOM)\b/g, (m) => dias[m] || m);
    t = t.replace(/\b(JAN|FEV|MAR|ABR|MAI|JUN|JUL|AGO|SET|OUT|NOV|DEZ)\b/g, (m) => meses[m] || m);
  } else {
    // zh/ru/fa/tr: ya vienen legibles; solo limpiar separador
    t = t.replace(/\s*,\s*/g, ', ');
  }
  return t.replace(/\s+,/g, ',').replace(/,{2,}/g, ',').trim();
}

function resumenEventosParaVoz(lang: Lang, max = 4): string {
  const evs = (EVENTS_DATA as readonly any[]).slice(0, max);
  const partes = evs.map((ev, i) => {
    const nombre = eventoTextoParaVoz(pick(ev?.title, lang) || ev?.title?.es || 'Evento', lang);
    const fecha = eventoTextoParaVoz(pick(ev?.date, lang) || ev?.date?.es || '', lang);
    const lugar = eventoTextoParaVoz(pick(ev?.venue, lang) || ev?.venue?.es || '', lang);
    const detalle = [fecha, lugar].filter(Boolean).join(', ');
    return detalle ? `${i + 1}. ${nombre}, ${detalle}` : `${i + 1}. ${nombre}`;
  });
  return partes.join('. ');
}

function findEventByQuery(q: string, lang: Lang): any | undefined {
  const nq = normalize(q);
  let best: any | undefined;
  let bestScore = 0;
  for (const ev of EVENTS_DATA as readonly any[]) {
    const titles = [ev?.title?.es, ev?.title?.en, ev?.title?.pt, ev?.title?.zh, ev?.title?.ru, ev?.title?.fa, ev?.title?.tr, pick(ev?.title, lang)]
      .filter(Boolean).map((s: string) => normalize(s));
    const venue = normalize(pick(ev?.venue, lang) || ev?.venue?.es || '');
    const subtitle = normalize(pick(ev?.subtitle, lang) || ev?.subtitle?.es || '');
    let score = 0;
    for (const t of titles) {
      if (!t) continue;
      if (nq.includes(t) || t.includes(nq)) score = Math.max(score, 100);
      // match by meaningful tokens
      const tokens = t.split(/\s+/).filter((w: string) => w.length >= 4);
      const hits = tokens.filter((w: string) => nq.includes(w)).length;
      if (hits >= 2) score = Math.max(score, 60 + hits * 10);
      else if (hits === 1 && tokens.length <= 2) score = Math.max(score, 45);
    }
    if (venue && nq.includes(venue)) score = Math.max(score, 50);
    if (subtitle && nq.includes(subtitle)) score = Math.max(score, 40);
    if (score > bestScore) { bestScore = score; best = ev; }
  }
  return bestScore >= 45 ? best : undefined;
}

function nearestEvent(fromLat: number, fromLng: number): any | undefined {
  let best: any | undefined;
  let bestD = Infinity;
  for (const ev of EVENTS_DATA as readonly any[]) {
    const c = coordsEvento(ev);
    if (!c) continue;
    const d = distMetros(fromLat, fromLng, c.lat, c.lng);
    if (d < bestD) { bestD = d; best = { ...ev, _distM: d }; }
  }
  return best;
}

// "Llévame a UCV desde Chacao" también es válido: el orden de aparición no
// decide cuál es el origen. Capturamos lo que sigue a desde/from y lo que sigue
// a hasta/a/to, y resolvemos cada extremo por separado.
const PALABRAS_MODO = /^(pie|caminando|caminar|carro|auto|autobus|bus|metro|metrobus|taxi|yummy|ridery|uber|mototaxi|walk|driving|drive|bus|subway|here|alli|allá)$/;

function puntosRutaPorRol(texto: string, lang: Lang): { desde?: string; hasta?: string } {
  const q = normalize(texto);
  const limpiar = (s: string) => s.trim()
    .replace(/^(el|la|los|las|un|una|the)\s+/, '')
    .replace(/\s+(por favor|please)$/, '')
    .trim();
  const resolver = (crudo?: string): string | undefined => {
    if (!crudo) return undefined;
    const n = limpiar(crudo);
    if (!n || PALABRAS_MODO.test(n)) return undefined;
    if (/^(yo|aqui|mi ubicacion|here|donde estoy|donde estamos)$/.test(n)) return 'yo';
    if (/^-?\d+(\.\d+)?\s*,\s*-?\d+(\.\d+)?$/.test(n)) return n.replace(/\s/g, '');
    const d = findDestination(n, lang) || findDestination(n, 'es') || findDestination(n, 'en');
    return d ? d.id : n;
  };
  const desdeM = q.match(/(?:^|\s)(?:desde|de|from)\s+([a-z0-9ñ\s]{2,48}?)(?=\s+(?:hasta|hacia|al|a|to|en|por|con|usando|->)|$)/);
  const hastaM = q.match(/(?:^|\s)(?:hasta|hacia|al|a|to)\s+([a-z0-9ñ\s]{2,48}?)(?=\s+(?:desde|de|from|en|por|con|usando|->)|$)/);
  return { desde: resolver(desdeM?.[1]), hasta: resolver(hastaM?.[1]) };
}

/** Detecta a qué sección del tótem debe llevar la consulta. */
function detectAction(text: string, lang: Lang): { type: string; payload?: string; eventId?: string; eventDestId?: string; mode?: string; name?: string } | undefined {
  const q = normalize(text);
  if (/(cambia|cambiar|cambie|change|switch|idioma|lenguaje|language|mude|mudar|muda|troque|trocar|lingua|l[íi]ngua|fale|falar|habla|hablar|traduz|traduzir|زبان|فارسی|پارسی|تغییر|русск|中文|türkçe|turkce)/i.test(q) || /(cambia|cambiar|cambie|change|switch|idioma|lenguaje|language|mude|mudar|muda|troque|trocar|lingua|l[íi]ngua|fale|falar|habla|hablar|traduz|traduzir)/.test(q)) {
    for (const code of ['en','es','pt','zh','ru','fa','tr'] as Lang[]) {
      if (NOMBRES_IDIOMA_REGEX[code].test(q) || NOMBRES_IDIOMA_REGEX[code].test(text)) return { type: 'lang', payload: code };
    }
    const porScript: Lang | undefined = /[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff]/.test(text) ? 'zh'
      : /[\u0400-\u04FF]/.test(text) ? 'ru'
      : /[\u0600-\u06FF]/.test(text) ? 'fa'
      : undefined;
    const porTexto = detectLangFromText(text, lang);
    const inferido = porScript || (porTexto && porTexto !== lang ? porTexto : undefined);
    return { type: 'lang', payload: inferido || (lang === 'en' ? 'es' : 'en') };
  }
  {
    const mencionaEvento = /(evento|eventos|events|activity|actividades|concierto|feria|teatro|ballet|sinfonic|gastronom)/.test(q);
    const pideCercano = /(mas cercan|más cercan|mas cerca|más cerca|closest|nearest|cerca de mi|cerca de m[ií]|near me|pr[oó]ximo evento|evento.*cerca|cerca.*evento)/.test(q);
    const pideRuta = /(como lleg|c[oó]mo lleg|ruta|ir a|llegar|llevar|ll[eé]vame|vamos|voy|go to|how.*get|directions|camino|dirigirme)/.test(q);
    let evMatch: any = findEventByQuery(text, lang);
    if (!evMatch && pideCercano && /(evento|events|activity|actividades)/.test(q)) {
      const origen = getDestination('plaza_venezuela');
      if (origen?.lat && origen?.lng) evMatch = nearestEvent(Number(origen.lat), Number(origen.lng));
    }
    if (evMatch && (pideRuta || pideCercano || mencionaEvento)) return { type: 'event-route', payload: evMatch.id, eventId: evMatch.id, eventDestId: evMatch.destId, mode: (pideRuta || pideCercano) ? 'bus' : undefined, name: pick(evMatch.title, lang) || evMatch.title?.es };
    if (/(evento|eventos|events)/.test(q)) return { type: 'events' };
  }
  if (/(promocion|promoción|promo|promos|oferta|ofertas|descuento|anuncio|anuncios|publicidad)/.test(q)) return { type: 'ads' };
  if (/(cine|pelicula|película|cartelera)/.test(q)) return { type: 'destination', payload: 'chacao' };
  if (/(comida|restaurante|restaurantes|comer|hambre|cafeteria|cafetería|cafe|café)/.test(q)) return { type: 'destination', payload: 'las_mercedes' };
  if (/(centro comercial|centros comerciales|mall|malls|shopping|tienda|tiendas|compras)/.test(q) && !MARCAS_LUGAR.some(([patron]) => patron.test(q))) return { type: 'destination', payload: 'chacao' };
  if (/(metro\b)/.test(q) && !q.includes('metrobus')) return { type: 'transport', payload: 'metro' };
  if (/(metrobus|metrobús)/.test(q)) return { type: 'transport', payload: 'metrobus' };
  if (/(bus|autobus|autobús)/.test(q)) return { type: 'transport', payload: 'bus' };
  const d = findDestination(q, lang);
  if (d && /(ir|ruta|llevar|go|route|como llego|cómo llego|cuantas rutas|cuántas rutas|transbordo|trasbordo)/.test(q)) {
    return { type: 'destination', payload: d.id };
  }
  return undefined;
}

// Una frase puede traer varias instrucciones ("de Chacao a UCV a pie y en
// yummy", "marca el Farmatodo y llévame al inicio"). Se reconocen todas de una
// vez y se ejecutan en orden, en lugar de quedarse con la primera coincidencia.
type AccionVoz = {
  type: string;
  payload?: string;
  mode?: string;
  desde?: string;
  lat?: number;
  lng?: number;
  name?: string;
  kind?: string;
  address?: string;
  zona?: string;
  zonaNoVerificada?: string;
  selector?: string;
  image?: string;
  maps_url?: string;
  link?: string;
  topic?: string;
  soloEstos?: boolean;
  topN?: number;
  noModal?: boolean;
  // Extremos de una ruta entre dos puntos cualquiera (pueden ser del
  // directorio PBF, no sólo las 9 zonas predefinidas).
  desdeRef?: string;
  hastaRef?: string;
  eventId?: string;
  eventDestId?: string;
  destId?: string;
  desdeNombre?: string;
  destinoNombre?: string;
  // Resultados múltiples de búsqueda de lugares.
  lugares?: any[];
  limit?: number;
  // Posición de la intención dentro de la frase, para ejecutar compuestas en orden.
  index?: number;
  // Acciones del catálogo de la interfaz: id para responder y target real del DOM.
  id?: string;
  target?: string;
  click?: boolean;
  hablarLang?: Lang;
  // "Busca X y dime cómo llegar": tras marcar el lugar se traza la ruta.
  conRuta?: boolean;
  // Lugar verificado ya resuelto, para reutilizarlo en la ruta y en réplicas.
  lugar?: any;
};

// Zonas no incluidas en DESTINATIONS que aparecen con frecuencia en las
// preguntas. Coordenadas tomadas del mismo PBF/OSM que el grafo local.
type Zona = { nombre: string; lat: number; lng: number };
const ZONAS_EXTRA: Record<string, Zona> = {
  altamira: { nombre: 'Altamira', lat: 10.4904, lng: -66.8490 },
  'los palos grandes': { nombre: 'Los Palos Grandes', lat: 10.4923, lng: -66.8486 },
  baruta: { nombre: 'Baruta', lat: 10.4613, lng: -66.9028 },
  'san diego': { nombre: 'San Diego', lat: 10.5050, lng: -66.8500 },
};

function zonaMencionada(q: string, lang: Lang): Zona | undefined {
  for (const d of Object.values(DESTINATIONS) as unknown as Destination[]) {
    const claves = [normalize(pick(d.name, lang)), normalize(d.name.es), d.id.replace(/_/g, ' ')];
    if (claves.some((c) => c && q.includes(c))) {
      return { nombre: pick(d.name, lang) || d.name.es, lat: d.lat, lng: d.lng };
    }
  }
  for (const [clave, zona] of Object.entries(ZONAS_EXTRA)) {
    if (q.includes(clave)) return zona;
  }
  return undefined;
}

// Marcas concretas del directorio verificado: cuando se mencionan, se envían
// como filtro al backend. Los términos genéricos ("farmacia", "mall") NO se
// filtran por nombre, para que no descarten resultados como «Farmatodo».
const MARCAS_LUGAR: Array<[RegExp, string]> = [
  [/(san ignacio)/, 'san ignacio'],
  [/(ccct|ciudad tamanaco|tamanaco)/, 'tamanaco'],
  [/(centro plaza)/, 'centro plaza'],
  [/(chacaito)/, 'chacaito'],
  [/(merpoeste)/, 'merpoeste'],
  [/(sambil)/, 'sambil'],
  [/(pasticho)/, 'pasticho'],
  [/(farmatodo)/, 'farmatodo'],
  [/(farmatuya)/, 'farmatuya'],
  [/(farmarket)/, 'farmarket'],
  [/(kent)/, 'kent'],
  [/(sanatrix)/, 'sanatrix'],
  [/(clinica el avila|cl[ií]nica el [aá]vila)/, 'clinica el avila'],
  [/(clinica ccct|cl[ií]nica ccct)/, 'clinica ccct'],
  [/(centro medico beta|centro m[eé]dico beta)/, 'centro medico beta'],
  [/(grupo medico 708|grupo m[eé]dico 708)/, 'grupo medico 708'],
  [/(cinex)/, 'cinex'],
  [/(miniso)/, 'miniso'],
  [/(cachito)/, 'cachito'],
];

// Un solo mapa de sinónimos → kind real del directorio OSM. El orden importa:
// "centro médico" se resuelve antes que "centro comercial" y "restaurante"
// antes que el comodín "todo".
const TIPOS_LUGAR: Array<[RegExp, string]> = [
  [/(centro\s*medic|centro medico|medical center|medico|cl[ií]nica|hospital|doctor|emergencia)/, 'hospital'],
  [/(farmacia|farmatodo|farmatuya|droguer|medicamento|medicina|pharmacy|drugstore|chemist|specialty|especializada)/, 'pharmacy'],
  [/(banco|ban[cç]o|cajero|atm|bank)/, 'bank'],
  [/(supermercado|mercado|super|supermarket)/, 'supermarket'],
  [/(centro comercial|centros comerciales|mall|malls|compras|shopping)/, 'mall'],
  [/(restaurante|restaurantes|comer|comida|hambre|food|restaurant|arepera|pizza|burger)/, 'restaurant'],
  [/(panaderia|bakery)/, 'bakery'],
  [/(cafe|cafeteria|coffee)/, 'cafe'],
  [/(iglesia|parroquia|church)/, 'church'],
  [/(plaza|square)/, 'plaza'],
  [/(cine|cinema|pelicula|cartelera)/, 'cinema'],
  [/(tienda|tiendas|shop|miniso|daka)/, 'shop'],
  [/(parada|bus stop|autobus|metrobus|\bbus\b)/, 'bus_stop'],
  [/(metro|subway|estacion|station)/, 'subway_entrance'],
  [/(lugar(es)?|places|resto de lugares|todos los lugares|todo lo que hay|todo|todos|all)/, 'all'],
];

function tipoLugar(q: string): { kind: string; termino: string } | null {
  for (const [re, kind] of TIPOS_LUGAR) {
    if (!re.test(q)) continue;
    const marca = MARCAS_LUGAR.find(([patron]) => patron.test(q))?.[1] || '';
    return { kind, termino: marca };
  }
  return null;
}

// Zona citada pero no verificada en el directorio ("en Baruta", "en Maracay"):
// Laura no debe inventar datos de allí, sólo avisar y ofrecer los puntos reales.
function zonaNoVerificada(texto: string, q: string, lang: Lang): string | undefined {
  if (zonaMencionada(q, lang)) return undefined;
  const m = texto.match(/\b(?:en|de|cerca de|near|in|at)\s+([A-ZÁÉÍÓÚÑ][a-záéíóúñ]*(?:\s+[A-ZÁÉÍÓÚÑ][a-záéíóúñ]*){0,2})/i);
  if (!m) return undefined;
  const candidato = m[1].trim();
  const nc = normalize(candidato);
  if (nc.length < 4 || /^(laura|los|las|el|la|un|una|the|near|cerca)/.test(nc)) return undefined;
  if (MARCAS_LUGAR.some(([patron]) => patron.test(nc))) return undefined;
  if (/\b(farmacia|farmatodo|clinica|hospital|banco|cafe|restaurante|mall|centro|plaza|iglesia|todo|lugares)\b/.test(nc)) return undefined;
  return candidato;
}

// El catálogo puede reconocer la frase en otro idioma sin cambiar la interfaz;
// en ese caso la respuesta se marca para hablarse en ese idioma.
function respuestaDelCatalogo(accion: AccionVoz, lang: Lang): string {
  const texto = respuestaUiCatalog(accion.id, accion.hablarLang || lang);
  return accion.hablarLang && accion.hablarLang !== lang ? `[LANG:${accion.hablarLang}]${texto}` : texto;
}

function detectarAcciones(texto: string, lang: Lang): AccionVoz[] {
  const q = normalize(texto);
  const acciones: AccionVoz[] = [];
  const push = (a: AccionVoz) => acciones.push(a);

  // Idioma (se ejecuta antes de hablar la respuesta). Se aceptan las palabras
  // en todos los idiomas de la interfaz: el reconocedor escribe "espanhol"
  // cuando la UI está en portugués, aunque el usuario diga "español".
  const pideIdioma = PIDE_IDIOMA_REGEX.test(q) || PIDE_IDIOMA_REGEX.test(texto) || RETORNO_IDIOMA_REGEX.test(q) || RETORNO_IDIOMA_REGEX.test(texto);
  let elegido: Lang | undefined;
  const idiomaPorScript = (t: string): Lang | undefined => {
    if (/[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff]/.test(t)) return 'zh';
    if (/[\u0400-\u04FF]/.test(t)) return 'ru';
    if (/[\u0600-\u06FF]/.test(t)) return 'fa';
    return undefined;
  };
  if (RETORNO_IDIOMA_REGEX.test(q) || RETORNO_IDIOMA_REGEX.test(texto)) {
    elegido = 'es';
    push({ type: 'lang', payload: elegido });
  } else if (pideIdioma) {
    for (const code of ['en', 'es', 'pt', 'zh', 'ru', 'fa', 'tr'] as Lang[]) {
      if (NOMBRES_IDIOMA_REGEX[code].test(q) || NOMBRES_IDIOMA_REGEX[code].test(texto)) { elegido = code; break; }
    }
    // Si pidió cambio de idioma pero no nombró uno reconocible, NO alternar a
    // ciegas es<->en: eso hacía que "habla en persa" (mal transcrito) saltara
    // a español. Primero inferimos por escritura nativa o por el idioma del
    // texto; sólo si no hay señal, usamos el toggle es<->en como último recurso.
    if (!elegido) {
      const porScript = idiomaPorScript(texto);
      const porTexto = detectLangFromText(texto, lang);
      const inferido = porScript || (porTexto && porTexto !== lang ? porTexto : undefined);
      if (inferido) elegido = inferido;
    }
    if (!elegido && /(cambia|cambiar|cambie|cambiate|change|switch|mude|mudar|muda|troque|trocar|alterar|تغییر)/.test(q)) {
      elegido = lang === 'en' ? 'es' : 'en';
    }
    if (elegido) push({ type: 'lang', payload: elegido });
  }
  // También vale una orden directa del tipo "para espanhol", "a español",
  // "em espanhol" o "in English" cuando no hay verbo de cambio explícito.
  if (!elegido && /(?:^|\s)(?:a|al|para|to|in|en|em)\s+(?:los?\s+)?(?:espa[nñ]ol|espanhol|spanish|ingles|ingl[eê]s|english|portugu[eê]s|portuguese|chino|chinese|ruso|russian|persa|farsi|persian|turco|turkish)/i.test(q)) {
    for (const code of ['en', 'es', 'pt', 'zh', 'ru', 'fa', 'tr'] as Lang[]) {
      if (NOMBRES_IDIOMA_REGEX[code].test(q) || NOMBRES_IDIOMA_REGEX[code].test(texto)) { elegido = code; break; }
    }
    if (elegido) push({ type: 'lang', payload: elegido });
  }
  // El reconocedor a veces devuelve sólo el nombre del idioma ("Laura,
  // espanhol", "فارسی"). Si no hay otra intención, eso también es cambio.
  if (!elegido && q.length <= 40 && acciones.length === 0) {
    for (const code of ['en', 'es', 'pt', 'zh', 'ru', 'fa', 'tr'] as Lang[]) {
      if (NOMBRES_IDIOMA_REGEX[code].test(q) || NOMBRES_IDIOMA_REGEX[code].test(texto)) { elegido = code; break; }
    }
    if (!elegido) {
      const porScript = idiomaPorScript(texto);
      if (porScript && porScript !== lang) elegido = porScript;
    }
    if (elegido) push({ type: 'lang', payload: elegido });
  }

  // Volver a la pantalla principal: prioridad y ejecución real en App.
  if (/(volver al inicio|volver a la pantalla principal|pantalla principal|menu principal|pantalla de inicio|ir al inicio|ir a la pantalla|regresar al inicio|regresa al inicio|regresar a la pantalla|vuelve al inicio|vuelve a la pantalla|devuelveme|devuelveme al inicio|llevame al inicio|sacame de aqui|go home|back to (the )?home|home screen|main screen)/.test(q)) {
    push({ type: 'home' });
  }

  // Cerrar lo que esté abierto.
  if (/(cierra el modal|cerrar modal|cierra la ventana|cerrar anuncio|cierra el anuncio|close modal|close ad)/.test(q)) push({ type: 'close-modal' });

  // Acciones de la pantalla de acceso (se ejecutan solo si está bloqueada).
  // Se entienden también las órdenes en portugués que muestra la propia UI.
  if (/(entrar como invitado|modo invitado|entrar sin cuenta|entrar como convidado|modo convidado|entrar sem conta|guest|convidado)/.test(q)) push({ type: 'lock', payload: 'guest' });
  else if (/(crear cuenta|registrarme|crear mi cuenta|sign up|register|criar conta|criar minha conta|registrar)/.test(q)) push({ type: 'lock', payload: 'register' });
  else if (/(iniciar sesion|iniciar sesión|login|sign in|entrar con rostro|entrar con codigo|entrar con código|fazer login|iniciar sessao|entrar com rosto|entrar com codigo)/.test(q)) push({ type: 'lock', payload: 'login' });

  // Elementos/tutoriales específicos: "resalta accesibilidad", "tutorial de transporte", "donde esta seguridad", etc.
  const pideMarcarUi = /(resalta|resaltar|remarca|remarcar|señala|señalar|destaca|destacar|donde esta|dónde está|donde encuentro|explicame|explícame|ensename|enséñame|como funciona|cómo funciona|highlight|point out|explain|guide me to)/.test(q);
  const pideTutorialEspecifico = /(tutorial|tour|guia|guía|recorrido|walkthrough)/.test(q);
  if (pideMarcarUi || pideTutorialEspecifico) {
    const temaUi = [
      [/(accesib|contraste|subtitulo|subt[ií]tulo|texto grande|letra grande|señas|senas|discapacidad)/, 'accesibilidad'],
      [/(seguridad|rostro|face id|verificacion|verificación|2fa|dos pasos|cerrar sesion|cerrar sesión|logout)/, 'seguridad'],
      [/(idioma|language|lenguaje|lengua|traduc)/, 'idioma'],
      [/(tema|modo noche|modo dia|modo día|oscuro|claro|dark mode|night mode)/, 'tema'],
      [/(destin|zona disponible|zonas disponibles|a donde puedo ir|d[oó]nde puedo ir)/, 'destinos'],
      [/(transporte|metrobus|metro\b|autobus|autobús|\bbus\b)/, 'transporte'],
      [/(evento|events|actividad)/, 'eventos'],
      [/(promo|promoci[oó]n|anuncio|publicidad|oferta|ads)/, 'promociones'],
      [/(laura|asistente|chat de voz|microfono|micr[oó]fono)/, 'laura'],
      [/(herramienta|toolbar|menu rapido|men[uú] r[aá]pido|botones rapidos)/, 'herramientas'],
      [/(mapa|map)/, 'mapa'],
    ] as Array<[RegExp, string]>;
    const tema = temaUi.find(([re]) => re.test(q))?.[1];
    if (tema) {
      // Evitar pisar consultas de lugares/rutas reales ("donde queda el CCCT").
      const esLugarReal = !!tipoLugar(q) && !/(accesib|seguridad|idioma|tema|herramienta|toolbar|laura)/.test(tema);
      if (!esLugarReal || pideTutorialEspecifico) {
        push({ type: 'tutorial', topic: tema, payload: tema });
      }
    } else if (pideTutorialEspecifico) {
      // Usuario pidió tutorial sin tema específico (no es lugar real).
      push({ type: 'tutorial' });
    }
  }

  // Lugares cercanos: se marcan en el mapa aunque no se pida una ruta.
  // En inglés, "nearest pharmacy" y "specialty pharmacy near me" también deben
  // mostrar el punto, así que se aceptan "near/nearest/find/where".
  const lugar = tipoLugar(q);
  const pideLugar = /(cerca|cercano|cercana|mas cercan|alrededor|near|nearby|nearest|donde hay|donde queda|donde estan|donde esta|donde se encuentra|ubicado|ubicada|ubicacion|direcci[oó]n|address|located|hay|busca|buscar|busque|encuentra|muestrame|muéstrame|show me|find|marca|marcame|pon en el mapa|en el mapa|where is|por aqui|por aca|around here|todo|todos|all|lugares|places|resto|otra vez|de nuevo|again|parada|iglesia|plaza|cine|centro medico|clinica)/.test(q)
    || !!lugar && /(cafe|cafeteria|restaurante|panaderia|farmacia|banco|mall|centro comercial|tienda|shop|hospital|clinica|iglesia|plaza|cine)/.test(q);
  if (lugar && pideLugar) {
    const modo = /(pie|caminando|caminar|walking|walk)/.test(q) ? 'walk'
      : /(carro|auto|vehiculo|conduc|drive|driving|taxi|yummy|uber)/.test(q) ? 'drive' : undefined;
    const zona = zonaMencionada(q, lang);
    const noVerificada = zonaNoVerificada(texto, q, lang);
    // «Busca un café y dime cómo llegar»: además de marcarlo, se traza la ruta.
    // Se aceptan las formas naturales en los 7 idiomas, no sólo «ruta».
    const quiereLlegar = /(como llego|como llegar|como se llega|como voy|como ir|cuanto tardo|cuanto tarda|cuanto tardaria|cuanto me tomaria|cuanto tomaria|cuanto demora|cuanto se tarda|tiempo .*llegar|distancia|lejos|dime como|decirme como|indicame como|gu[ií]ame|llevame|directions|how do i get|how to get|how can i get|how long|how far|como chegar|como se chega|como vou|como ir|quanto demora|quanto tempo|nasil gidilir|nasil giderim|как добраться|как дойти|сколько времени|چگونه برسیم|چطور برسم|چقدر طول|怎么去|怎么走|如何到达|多久能到|多远|ne kadar sürer|nasıl giderim)/.test(q);
    const soloEstos = /(solo|s[oó]lo|solamente|[uú]nicamente|unicamente|nada m[aá]s|only|apenas|somente)/.test(q) && /(esos|esas|estos|estas|ellos|los|las|those|these|them|bancos|farmacias|lugares|resultados|marcadores)/.test(q);
    const topMatch = q.match(/\btop\s*(\d{1,2})\b/) || q.match(/\b(\d{1,2})\s*(mejores|primeros|principales|mas cercan|más cercan|closest|nearest)\b/);
    const topN = topMatch ? Math.max(1, Math.min(10, parseInt(topMatch[1] || topMatch[2] || '5', 10))) : (soloEstos ? 5 : undefined);
    push({
      type: 'place', payload: lugar.termino, kind: lugar.kind, ...(modo ? { mode: modo } : {}),
      ...(zona ? { zona: zona.nombre, lat: zona.lat, lng: zona.lng } : {}),
      ...(noVerificada ? { zonaNoVerificada: noVerificada } : {}),
      ...(quiereLlegar ? { conRuta: true } : {}),
      ...(soloEstos ? { soloEstos: true, noModal: true } : {}),
      ...(topN ? { topN } : {}),
    });
  }

  // Rutas, con origen y destino y medio de transporte en la misma frase.
  // El origen se reconoce por "desde/de/from", no por el orden de aparición.
  const porRol = puntosRutaPorRol(texto, lang);
  const puntos = findDestinations(q, lang);
  const quiereRuta = /(ruta|\bir\b|voy|vas|llevar|llevame|como llego|como llegar|como se llega|como voy|cuanto tardo|cuanto tarda|cuanto tardaria|cuanto me tomaria|cuanto tomaria|cuanto demora|cuanto se tarda|cuanto falta|tiempo .*llegar|distancia .*llegar|necesito ir|quiero ir|de [a-z0-9]+ a [a-z0-9]+|desde .* hasta|traza|trazame|mostrar.*ruta|ver.*ruta|how long|how far|how do i get|how to get|quanto tempo|quanto demora|como chegar|quanto falta|как добраться|сколько времени|چقدر طول|چگونه برسیم|怎么去|多久能到|多远|ne kadar sürer|nasıl giderim)/.test(q);
  // "dónde hay una farmacia" no es una ruta aunque contenga "hay" o un nombre
  // de zona; exigir una palabra de ruta evita falsos extremos tipo "hay una…".
  const rutaExplicita = /(desde|hasta|from|\bto\b|ruta|traza|como llego|como llegar|como se llega|como voy|cuanto tardo|cuanto tarda|cuanto tardaria|cuanto me tomaria|cuanto tomaria|cuanto demora|cuanto se tarda|tiempo .*llegar|necesito ir|quiero ir|llevame|llévame|voy a|llegar a|how long|how far|how do i get|how to get|quanto tempo|quanto demora|como chegar|как добраться|چقدر طول|چگونه برسیم|怎么去|多久能到|ne kadar sürer|nasıl giderim)/.test(q);
  if ((porRol.desde || porRol.hasta || puntos.length) && quiereRuta && (rutaExplicita || !lugar)) {
    const desdeRef = porRol.desde || (puntos.length >= 2 ? puntos[0].id : undefined);
    let hastaRef: string | undefined = porRol.hasta || (puntos.length >= 2 ? puntos[1].id : puntos[0]?.id);
    if (hastaRef === desdeRef) hastaRef = undefined;
    const modo = /(pie|caminando|caminar|walking|walk|a pata)/.test(q) ? 'walk'
      : /(carro|auto|vehiculo|coche|conduc|manejar|drive|driving|\bcar\b|taxi|yummy|uber|ridery|mototaxi)/.test(q) ? 'drive'
      : /(bus|autobus|metrobus|metro)/.test(q) ? 'bus' : 'bus';
    if (hastaRef) push({ type: 'route', payload: hastaRef, desdeRef, hastaRef, mode: modo });
  }

  // Información de transporte (solo cuando no es una ruta).
  if (!quiereRuta && /(abrir|muestra|ver|info|informacion|horarios|que es|como funciona|detalles|transporte)/.test(q)) {
    if (/(metrobus|metrobús)/.test(q)) push({ type: 'transport', payload: 'metrobus' });
    else if (/(metro)/.test(q)) push({ type: 'transport', payload: 'metro' });
    else if (/(autobus|autobús|\bbus\b)/.test(q)) push({ type: 'transport', payload: 'bus' });
  }
  if (/(red de totems|red de t[oó]tems|totems cercanos|t[oó]tems cercanos|network)/.test(q)) push({ type: 'network' });

  // Eventos: "cómo llego al evento X / evento más cercano" => ruta al mapa.
  const mencionaEvento = /(evento|eventos|events|activity|actividades|concierto|feria|teatro|ballet|sinfonic|sinf[oó]nica|gastronom)/.test(q);
  const pideCercanoEvento = /(mas cercan|más cercan|mas cerca|más cerca|closest|nearest|cerca de mi|cerca de m[ií]|near me|pr[oó]ximo evento|evento.*(cerca|pr[oó]xim)|cerca.*(evento|concierto|feria|teatro|ballet)|m[aá]s pr[oó]xim)/.test(q);
  const pideRutaEvento = /(como lleg|c[oó]mo lleg|ruta|ir a|llegar|llevar|ll[eé]vame|vamos|voy|go to|how.*(get|go)|directions|camino|dirigirme|traza.*(ruta|mapa)|mostrar.*ruta)/.test(q);
  const evMatchPorNombre = findEventByQuery(texto, lang);
  const evPorNombre = !!evMatchPorNombre;
  const quiereEventoRuta = pideCercanoEvento || (pideRutaEvento && (mencionaEvento || evPorNombre));
  if (quiereEventoRuta) {
    const desdeRefEv = puntosRutaPorRol(texto, lang).desde;
    const modeEv = /(pie|caminando|caminar|walking|walk|a pata)/.test(q) ? 'walk'
      : /(carro|auto|vehiculo|coche|conduc|manejar|drive|driving|\bcar\b|taxi|yummy|uber|ridery|mototaxi)/.test(q) ? 'drive'
      : 'bus';
    let evMatch: any = evMatchPorNombre;
    if (!evMatch && pideCercanoEvento) {
      const origen = getDestination(desdeRefEv && desdeRefEv !== 'yo' ? desdeRefEv : 'plaza_venezuela');
      if (origen?.lat && origen?.lng) evMatch = nearestEvent(Number(origen.lat), Number(origen.lng));
    }
    if (evMatch) {
      push({ type: 'event-route', payload: evMatch.id, eventId: evMatch.id, eventDestId: evMatch.destId, desde: desdeRefEv || 'yo', desdeRef: desdeRefEv || 'yo', mode: modeEv, name: pick(evMatch.title, lang) || evMatch.title?.es || evMatch.id });
    } else if (mencionaEvento) {
      push({ type: 'events' });
    }
  } else if (/(eventos|actividades|events)/.test(q) && !pideRutaEvento) {
    push({ type: 'events' });
  }
  if (/(promociones|anuncios|ofertas|ads|promos)/.test(q) && !/(ruta|ir a)/.test(q)) push({ type: 'ads' });
  if (/(panel de debug|abrir debug|ver logs|debug panel)/.test(q)) push({ type: 'debug' });

  // Controles de la interfaz a los que Laura puede "tocar".
  if (/(modo oscuro|modo noche|dark mode|night mode)/.test(q)) push({ type: 'theme', payload: 'night' });
  else if (/(modo claro|modo dia|modo d[ií]a|light mode|day mode)/.test(q)) push({ type: 'theme', payload: 'day' });
  // Primero abrimos el panel, después aplicamos cada ajuste: así una frase
  // compuesta ("ajusta accesibilidad y pon el texto grande") ejecuta la
  // secuencia completa en el orden correcto.
  if (/(accesibil|discapacidad|panel de ajustes|open accessibility|accessibility settings)/.test(q)) push({ type: 'click', selector: '[data-tut="a11y"]' });
  if (/(alto contraste|high contrast|contraste alto)/.test(q)) push({ type: 'a11y', payload: 'altoContraste' });
  if (/(texto grande|letra grande|fuente grande|agranda (el )?texto|agrandar (el )?texto|texto mas grande|large text|bigger text|bigger font|increase text|make text bigger)/.test(q)) push({ type: 'a11y', payload: 'textoGrande' });
  if (/(texto normal|letra normal|quita (el )?texto grande|restaurar texto|normal text|restore text)/.test(q)) push({ type: 'a11y', payload: 'textoNormal' });
  if (/(menos movimiento|reduce motion|reducir movimiento|sin animaciones)/.test(q)) push({ type: 'a11y', payload: 'menosMovimiento' });
  if (/(subtitulos|subt[ií]tulos|lengua de senas|lengua de señas|captions)/.test(q)) push({ type: 'a11y', payload: 'subtitulos' });
  if (/(narracion|narración|lectura en voz alta|screen reader|narration)/.test(q)) push({ type: 'a11y', payload: 'narracion' });
  if (/(modo simplificado|simplified mode|interfaz simple)/.test(q)) push({ type: 'a11y', payload: 'modoSimplificado' });
  if (/(silencia|silenciar|mutear|sin sonido|turn off sound|mute)/.test(q)) push({ type: 'a11y', payload: 'silencio' });
  else if (/(activa (el )?sonido|encender sonido|turn on sound|unmute)/.test(q)) push({ type: 'a11y', payload: 'sonido' });

  if (/(seguridad|configurar seguridad|security settings|totp|verificacion en dos pasos|two.step|face id|reconocimiento facial|rostro)/.test(q)) push({ type: 'security', payload: 'panel' });
  if (/(cierra sesion|cerrar sesión|salir de la cuenta|logout|sign out|log out)/.test(q)) push({ type: 'security', payload: 'logout' });
  if (/(abrir men[uú]|abre men[uú]|panel de herramientas|herramientas rapidas|herramientas r[aá]pidas|quick tools|open menu|open tools|abrir herramientas|abre herramientas|mostrar herramientas)/.test(q)) push({ type: 'menu' });
  if (/(cerrar men[uú]|cierra men[uú]|cerrar herramientas|cierra herramientas|close menu|close tools|fechar menu|fechar ferramentas)/.test(q) && !acciones.some((a) => a.type === 'menu')) push({ type: 'menu' });
  const pideZoomOut = /(aleja el mapa|alejar el mapa|zoom out|menos zoom|alejar zoom|haz pequeno el mapa|haz pequeño el mapa|achica el mapa|achicar el mapa|reduce el mapa|reducir el mapa|make the map smaller|zoom out the map|diminuir o mapa|afastar o mapa|menos zoom|缩小地图|уменьшить карту|отдали карту|کوچک کردن نقشه|haritayı küçült|haritayi kucult|uzaklaştır)/.test(q);
  const pideZoomIn = !pideZoomOut && /(acerca el mapa|acercar el mapa|zoom in|mas zoom|haz zoom|hacer zoom|zoom al mapa|zoom en el mapa|agranda el mapa|agrandar el mapa|amplia el mapa|ampliar el mapa|ensancha el mapa|make the map bigger|enlarge the map|zoom the map|zoom on the map|aumentar o mapa|aproximar o mapa|ampliar o mapa|zoom no mapa|da zoom no mapa|dar zoom no mapa|放大地图|地图放大|увеличить карту|приблизь карту|зум на карте|بزرگ کردن نقشه|زوم روی نقشه|نقشه را زوم کن|haritayı büyüt|haritayi buyut|haritayı yakınlaştır|haritaya zoom yap)/.test(q);
  if (pideZoomIn) push({ type: 'click', selector: '[aria-label="Acercar"]' });
  if (pideZoomOut) push({ type: 'click', selector: '[aria-label="Alejar"]' });
  if (/(restablece el mapa|restaurar el mapa|reset (the )?map|centrar el mapa|centra el mapa|mapa original|volver mapa|redefinir o mapa|重置地图|сбросить карту|بازنشانی نقشه|haritayı sıfırla|haritayi sifirla)/.test(q)) push({ type: 'click', selector: '[aria-label="Restablecer"]' });
  if (!pideZoomIn && !pideZoomOut && /(muestrame el mapa|muéstrame el mapa|mostrar (el )?mapa|ver (el )?mapa|abrir (el )?mapa|abre (el )?mapa|ensename el mapa|enséñame el mapa|show( me)?( the)? map|open( the)? map|view( the)? map|donde estoy( en el mapa)?|where am i)/.test(q)) push({ type: 'show-map' });
  if (/(volver arriba|subir arriba|ir arriba|al principio de la pagina|volver al principio|inicio de la pagina|scroll (to )?top|back to top|top of (the )?page|voltar ao topo|topo da pagina|回到顶部|наверх|в начало страницы|بالای صفحه|ابتدای صفحه|sayfanın başına|en üste)/.test(q)) push({ type: 'scroll', payload: 'top' });
  else if (/(scroll down|bajar la pagina|baja la pagina|desplazar abajo|ir hacia abajo|mas abajo|page down|rolar para baixo|descer a pagina|向下滚动|прокрутить вниз|پایین برو|aşağı kaydır|sayfa aşağı)/.test(q)) push({ type: 'scroll', payload: 'down' });
  if (/(cierra laura|cerrar laura|oculta laura|esconde laura)/.test(q)) push({ type: 'laura-control', payload: 'close' });
  else if (/(abre laura|abrir laura|muestra laura| muestra el asistente)/.test(q)) push({ type: 'laura-control', payload: 'open' });

  // Si ninguna regla reconoció la frase, se intenta el catálogo de la interfaz:
  // palabras de elementos visibles no previstas ("haz grande el mapa", "baja la
  // luz", "lee la ficha amarilla"). El catálogo sólo devuelve acciones reales
  // que existen en el DOM; nunca deja que el modelo invente un control.
  if (!acciones.length) acciones.push(...matchUiCatalog(texto, lang));

  // La frase puede pedir varias cosas en orden ("ruta a UCV y luego farmacia"):
  // las ejecutamos por posición, no por el orden en que las reconoció el código.
  const anclas: Record<string, RegExp> = {
    lang: /(cambia|cambiar|cambie|change|switch|idioma|lenguaje|language)/,
    home: /(inicio|principal|home)/,
    'close-modal': /(cierra|cerrar|close)/,
    lock: /(entrar|registr|login|sign in|sign up|guest|convid|criar conta|sessao)/,
    place: /(cerca|farmacia|restaurante|panader|banco|mall|compras|supermercad|food|bank|bakery|pharmacy)/,
    route: /(ruta|ir|voy|llevar|desde|hasta|from|from|to|traza)/,
    transport: /(metro|metrobus|autobus|bus|transporte)/,
    events: /(evento|eventos|events|actividades)/,
    ads: /(promocion|promociones|anuncio|anuncios|ofertas|ads)/,
    network: /(red de totem|network)/,
    theme: /(modo|mode)/,
    a11y: /(accesibil|contraste|texto|letra|movimiento|subtitul|narraci|sonido|mute)/,
    security: /(seguridad|security|logout|sign out|cerrar sesion)/,
    menu: /(menu|herramientas)/,
    click: /(accesibil|zoom|acercar|alejar|herramientas)/,
    'ui-action': /(mapa|map|ficha|pin|punto|luz|brillo|zoom|amarillo|rosa|detalles)/,
    'scroll': /(arriba|abajo|scroll|principio|top|bottom)/,
    'laura-control': /(laura|asistente)/,
    debug: /(debug|logs)/,
    tutorial: /(tutorial|tour|recorrido)/,
  };
  for (const a of acciones) {
    const i = q.search(anclas[a.type] || /$/);
    a.index = i < 0 ? Number.MAX_SAFE_INTEGER : i;
  }
  // Si la intención es ruta a evento, no mezclar con home/genérico/ruta duplicada que confunda.
  const tieneEventRoute = acciones.some((a) => a.type === 'event-route');
  const filtradas = tieneEventRoute
    ? acciones.filter((a) => a.type !== 'home' && a.type !== 'events' && a.type !== 'route')
    : acciones;
  filtradas.sort((a, b) => (a.index ?? 0) - (b.index ?? 0));

  return filtradas;
}

function localAnswer(text: string, lang: Lang, firstName = ''): { answer: string; action?: { type: string; payload?: string } } | null {
  const q = normalize(text);
  const findDest = () => findDestination(q, lang);

  if (/six\s*seven/.test(q) || ((/\b6\s*7\b|\b67\b/.test(q)) && /(di|decir|say|dilo|repite|repeat|six|seven)/.test(q))) {
    return { answer: loc7({
      es: '¡Six seven!',
      en: 'Six seven!',
      pt: 'Six seven!',
      zh: 'Six seven!',
      ru: 'Six seven!',
      fa: 'Six seven!',
      tr: 'Six seven!',
    }, lang) };
  }

  if (/(quienes somos|quien(es)? son|who are (you|we)|quienes son ustedes)/.test(q)) {
    return { answer: loc7({
      es: 'Soy Laura, la asistente virtual de RoutApp Parada Inteligente en Caracas. Puedo ayudarte con rutas, paradas, eventos y accesibilidad.',
      en: 'I am Laura, the virtual assistant of RoutApp Smart Stop in Caracas. I can help you with routes, stops, events and accessibility.',
      pt: 'Sou a Laura, a assistente virtual do RoutApp Parada Inteligente em Caracas. Posso ajudar com rotas, paradas, eventos e acessibilidade.',
      zh: '我是 Laura，RoutApp 智能车站的虚拟助手。我可以帮助您查询路线、车站、活动和无障碍设置。',
      ru: 'Я Лаура, виртуальный помощник RoutApp Умная Остановка в Каракасе. Могу помочь с маршрутами, остановками, событиями и доступностью.',
      fa: 'من لورا هستم، دستیار مجازی RoutApp ایستگاه هوشمند در کاراکاس. میتوانم در مسیرها، ایستگاهها، رویدادها و دسترسپذیری کمکتان کنم.',
      tr: 'Ben Laura, Caracas\'taki RoutApp Akıllı Durağın sanal asistanıyım. Rotalar, duraklar, etkinlikler ve erişilebilirlik konusunda yardımcı olabilirim.',
    }, lang) };
  }

  if (q.split(/\s+/).filter(Boolean).length <= 5 && /\b(hola|buenas|hello|hi|merhaba|olá|ola|привет)\b/i.test(q)) return { answer: loc7({
    es: `Hola${firstName ? `, ${firstName}` : ''}, soy Laura. Puedo ayudarte con rutas, eventos, promociones, cine, restaurantes, cafeterías, lugares cercanos y conectividad temporal.`,
    en: `Hi${firstName ? `, ${firstName}` : ''}, I am Laura. I can help with routes, events, promotions, nearby places and temporary connectivity.`,
    pt: `Olá${firstName ? `, ${firstName}` : ''}, sou a Laura. Posso ajudar com rotas, eventos, promoções, lugares próximos e conectividade temporária.`,
    zh: `你好${firstName ? `，${firstName}` : ''}，我是 Laura。可以帮你查路线、活动、促销、附近地点和临时网络。`,
    ru: `Привет${firstName ? `, ${firstName}` : ''}, я Лаура. Помогу с маршрутами, событиями, акциями, местами рядом и временной связью.`,
    fa: `سلام${firstName ? `، ${firstName}` : ''}، من لورا هستم. میتوانم مسیر، رویداد، تخفیف، مکان نزدیک و اینترنت موقت پیدا کنم.`,
    tr: `Merhaba${firstName ? `, ${firstName}` : ''}, ben Laura. Rotalar, etkinlikler, promosyonlar, yakındaki yerler ve geçici bağlantı konusunda yardım ederim.`,
  }, lang) };
  if (/^(ir al |volver al |go |back )?(inicio|home|volver|pantalla principal)$/i.test(q)) return { answer: loc7({
    es: 'Volviendo al inicio.', en: 'Going home.', pt: 'Voltando ao início.',
    zh: '正在返回首页。', ru: 'Возвращаюсь на главную.', fa: 'در حال بازگشت به خانه.', tr: 'Ana sayfaya dönüyorum.',
  }, lang), action: { type: 'home' } };
  if (/(evento|events)/.test(q)) {
    const pideCercanoEv = /(mas cercan|más cercan|mas cerca|más cerca|closest|nearest|cerca de mi|cerca de m[ií]|near me|pr[oó]ximo evento)/.test(q);
    const pideRutaEv = /(como lleg|c[oó]mo lleg|ruta|ir a|llegar|llevar|ll[eé]vame|vamos|voy|go to|how.*get|directions|camino|dirigirme)/.test(q);
    const evMatch = findEventByQuery(text, lang);
    if (pideCercanoEv || (pideRutaEv && evMatch)) return null; // deja que detectarAcciones/procesar trace ruta al evento
    const listaEventos = resumenEventosParaVoz(lang);
    return {
      answer: loc7({
        es: `Estos son los eventos disponibles: ${listaEventos}. Los marqué en el mapa con puntos rosas; toca uno para ver su foto y detalles.`,
        en: `Here are the available events: ${listaEventos}. I marked them on the map with pink pins; tap one to see its photo and details.`,
        pt: `Estes são os eventos disponíveis: ${listaEventos}. Marquei no mapa com pontos rosa; toque em um para ver a foto e os detalhes.`,
        zh: `以下是可参加的活动：${listaEventos}。我已在地图上用粉色标记标出，点击可查看照片和详情。`,
        ru: `Вот доступные события: ${listaEventos}. Я отметила их на карте розовыми метками; нажмите, чтобы увидеть фото и подробности.`,
        fa: `این رویدادهای موجود هستند: ${listaEventos}. آنها را با نشانگرهای صورتی روی نقشه مشخص کردم؛ برای دیدن عکس و جزئیات روی یکی بزنید.`,
        tr: `İşte mevcut etkinlikler: ${listaEventos}. Haritada pembe işaretlerle gösterdim; fotoğraf ve ayrıntılar için birine dokunun.`,
      }, lang),
      action: { type: 'events' }
    };
  }
  if (/(anuncio|publicidad|ads|promo)/.test(q)) {
    const names = ADVERTISEMENTS.slice(0, 3).map((a) => pick(a.title, lang)).join(', ');
    return { answer: loc7({
      es: `Anuncios del tótem: ${names}.`, en: `Totem ads: ${names}.`, pt: `Anúncios do totem: ${names}.`,
      zh: `服务亭广告：${names}。`, ru: `Объявления терминала: ${names}.`, fa: `آگهیهای کیوسک: ${names}.`, tr: `Totem reklamları: ${names}.`,
    }, lang), action: { type: 'ads' } };
  }

  if (/(comida|restaurante|food|comer)/.test(q)) {
    const food = ADVERTISEMENTS.filter((a) => a.kind === 'food').map((a) => pick(a.title, lang)).join(', ');
    return { answer: loc7({
      es: `Opciones de comida cerca: ${food}.`, en: `Nearby food options: ${food}.`, pt: `Opções de comida perto: ${food}.`,
      zh: `附近餐饮选择：${food}。`, ru: `Варианты еды рядом: ${food}.`, fa: `گزینههای غذا نزدیک: ${food}.`, tr: `Yakındaki yemek seçenekleri: ${food}.`,
    }, lang), action: { type: 'destination', payload: 'las_mercedes' } };
  }
  if (/(centro comercial|centros comerciales|mall|malls|shopping|tienda|tiendas|compras)/.test(q)) {
    const marcaEspecifica = MARCAS_LUGAR.find(([patron]) => patron.test(q));
    if (marcaEspecifica) return null; // deja que la búsqueda de lugares la resuelva con datos reales
    const malls = ADVERTISEMENTS.filter((a) => a.kind === 'mall').map((a) => pick(a.title, lang)).join(', ');
    return { answer: loc7({
      es: `Cerca del tótem tienes ${malls}. Si quieres, dime cuál te interesa y te lo marco en el mapa.`,
      en: `Near the totem you have ${malls}. Tell me which one you want and I can mark it on the map.`,
      pt: `Perto do totem você tem ${malls}. Se quiser, me diga qual te interessa e eu marco no mapa.`,
      zh: `服务亭附近有${malls}。想去哪个的话告诉我，我可以在地图上标出来。`,
      ru: `Рядом с терминалом есть ${malls}. Скажите, какой вас интересует, и я отмечу его на карте.`,
      fa: `نزدیک کیوسک ${malls} هست. بگویید کدام را میخواهید تا روی نقشه نشانش دهم.`,
      tr: `Totem yakınında ${malls} var. Hangisini istediğini söylersen haritada işaretleyebilirim.`,
    }, lang), action: { type: 'destination', payload: 'chacao' } };
  }
  if (/(metro\b)/.test(q) && !q.includes('metrobus')) return { answer: loc7({
    es: 'Abriendo información de Metro.', en: 'Opening Metro info.', pt: 'Abrindo informações do Metrô.',
    zh: '正在打开地铁信息。', ru: 'Открываю информацию о метро.', fa: 'در حال باز کردن اطلاعات مترو.', tr: 'Metro bilgileri açılıyor.',
  }, lang), action: { type: 'transport', payload: 'metro' } };
  if (/(metrobus|metrobús)/.test(q)) return { answer: loc7({
    es: 'Abriendo información de MetroBus.', en: 'Opening MetroBus info.', pt: 'Abrindo informações do MetroBus.',
    zh: '正在打开 MetroBus 信息。', ru: 'Открываю информацию о MetroBus.', fa: 'در حال باز کردن اطلاعات MetroBus.', tr: 'MetroBus bilgileri açılıyor.',
  }, lang), action: { type: 'transport', payload: 'metrobus' } };
  if (/(bus|autobus|autobús)/.test(q)) return { answer: loc7({
    es: 'Abriendo información de Bus.', en: 'Opening Bus info.', pt: 'Abrindo informações de Ônibus.',
    zh: '正在打开公交信息。', ru: 'Открываю информацию об автобусе.', fa: 'در حال باز کردن اطلاعات اتوبوس.', tr: 'Otobüs bilgileri açılıyor.',
  }, lang), action: { type: 'transport', payload: 'bus' } };
  if (/(wifi|whatsapp|llamada|llamar|internet|datos|conectividad|hotspot|punto de acceso|saldo|recarga)/.test(q)) {
    return { answer: loc7({
      es: 'Puedo darte conectividad temporal: llamada de 1 minuto o hasta 300 MB de navegación para WhatsApp u otras necesidades. Acércate al módulo de conectividad del tótem para activarla.',
      en: 'I can provide temporary connectivity: a 1-minute call or up to 300 MB of browsing for WhatsApp or other needs. Approach the totem connectivity module to activate it.',
      pt: 'Posso fornecer conectividade temporária: chamada de 1 minuto ou até 300 MB de navegação para WhatsApp ou outras necessidades. Aproxime-se do módulo de conectividade do totem para ativá-la.',
      zh: '我可以提供临时网络连接：1 分钟通话或最多 300 MB 流量，用于 WhatsApp 或其他需求。请靠近服务亭的网络模块以激活。',
      ru: 'Я могу предоставить временное подключение: 1-минутный звонок или до 300 МБ для WhatsApp и других нужд. Подойдите к модулю связи терминала для активации.',
      fa: 'میتوانم اتصال موقت ارائه دهم: تماس ۱ دقیقهای یا حداکثر ۳۰۰ مگابایت برای واتساپ یا نیازهای دیگر. برای فعالسازی به ماژول اتصال کیوسک نزدیک شوید.',
      tr: 'Geçici bağlantı sağlayabilirim: 1 dakikalık arama veya WhatsApp ve diğer ihtiyaçlar için en fazla 300 MB. Etkinleştirmek için totemin bağlantı modülüne yaklaşın.',
    }, lang) };
  }
  if (/(cine|pelicula|película|cartelera)/.test(q)) {
    return { answer: loc7({
      es: 'Cerca de Chacao puedes considerar el cine del Centro Comercial Sambil o el Trasnocho Cultural. Abro la ruta a Chacao para que veas cómo llegar.',
      en: 'Near Chacao you can check Sambil cinema or Trasnocho Cultural. Opening the route to Chacao so you can see how to get there.',
      pt: 'Perto de Chacao você pode considerar o cinema do Shopping Sambil ou o Trasnocho Cultural. Abrindo a rota para Chacao para você ver como chegar.',
      zh: '在 Chacao 附近，您可以考虑 Sambil 购物中心或 Trasnocho Cultural 的影院。正在打开前往 Chacao 的路线。',
      ru: 'Рядом с Chacao можно посмотреть кино в ТЦ Sambil или Trasnocho Cultural. Открываю маршрут до Chacao.',
      fa: 'نزدیک Chacao میتوانید سینمای مرکز خرید Sambil یا Trasnocho Cultural را در نظر بگیرید. مسیر Chacao را باز میکنم.',
      tr: 'Chacao yakınında Sambil AVM veya Trasnocho Cultural sinemasını düşünebilirsiniz. Chacao rotasını açıyorum.',
    }, lang), action: { type: 'destination', payload: 'chacao' } };
  }
  if (/(cafe|cafeteria|cafetería)/.test(q)) {
    return { answer: loc7({
      es: 'Cerca hay opciones de cafeterías y comida rápida en Altamira/Chacao y en los centros comerciales cercanos. Te muestro la zona gastronómica de Las Mercedes.',
      en: 'There are nearby cafés and fast food options around Altamira/Chacao and nearby malls. Showing the Las Mercedes dining area.',
      pt: 'Há opções de cafeterias e comida rápida perto em Altamira/Chacao e shoppings próximos. Mostrando a área gastronômica de Las Mercedes.',
      zh: 'Altamira/Chacao 及附近商场有咖啡馆和快餐选择。正在显示 Las Mercedes 美食区。',
      ru: 'Рядом есть кафе и фастфуд в Altamira/Chacao и близлежащих ТЦ. Показываю гастрономический район Las Mercedes.',
      fa: 'نزدیک کافهها و فستفود در Altamira/Chacao و مراکز خرید نزدیک وجود دارد. منطقه غذایی Las Mercedes را نشان میدهم.',
      tr: 'Altamira/Chacao ve yakındaki AVMlerde kafeler ve fast food seçenekleri var. Las Mercedes yemek bölgesini gösteriyorum.',
    }, lang), action: { type: 'destination', payload: 'las_mercedes' } };
  }
  if (/(restaurante|comida|comer|hambre)/.test(q)) {
    const food = ADVERTISEMENTS.filter((a) => a.kind === 'food').map((a) => pick(a.title, lang)).join(', ');
    return { answer: loc7({
      es: `Opciones de comida cerca: ${food || 'restaurantes y cafés en Chacao y centros comerciales cercanos'}.`,
      en: `Nearby food options: ${food || 'restaurants and cafés in Chacao and nearby malls'}.`,
      pt: `Opções de comida perto: ${food || 'restaurantes e cafés em Chacao e shoppings próximos'}.`,
      zh: `附近餐饮选择：${food || 'Chacao 及附近商场的餐厅和咖啡馆'}。`,
      ru: `Варианты еды рядом: ${food || 'рестораны и кафе в Chacao и близлежащих ТЦ'}.`,
      fa: `گزینههای غذا نزدیک: ${food || 'رستورانها و کافههای Chacao و مراکز خرید نزدیک'}.`,
      tr: `Yakındaki yemek seçenekleri: ${food || 'Chacao ve yakındaki AVMlerdeki restoranlar ve kafeler'}.`,
    }, lang), action: { type: 'destination', payload: 'las_mercedes' } };
  }
  if (/(promocion|promoción|recomienda|recomendacion|recomendación|que hay cerca|qué hay cerca|cerca de aqui|cerca de aquí)/.test(q)) {
    const promo = ADVERTISEMENTS.map((a) => pick(a.title, lang)).slice(0, 4).join(', ');
    return { answer: loc7({
      es: `Cerca del tótem te recomiendo: ${promo}. También puedo decirte rutas, eventos y opciones de comida o cine.`,
      en: `Near the totem I recommend: ${promo}. I can also tell you routes, events and food or cinema options.`,
      pt: `Perto do totem recomendo: ${promo}. Também posso dizer rotas, eventos e opções de comida ou cinema.`,
      zh: `在附近，我推荐：${promo}。我还可以告诉您路线、活动和餐饮或影院选项。`,
      ru: `Рядом с терминалом рекомендую: ${promo}. Также могу подсказать маршруты, события и варианты еды или кино.`,
      fa: `نزدیک کیوسک پیشنهاد میکنم: ${promo}. همچنین میتوانم مسیرها، رویدادها و گزینههای غذا یا سینما را بگویم.`,
      tr: `Totem yakınında öneriyorum: ${promo}. Ayrıca rotalar, etkinlikler ve yemek veya sinema seçeneklerini söyleyebilirim.`,
    }, lang), action: { type: 'ads' } };
  }
  if (/(cuantas rutas|cuántas rutas|transbordo|trasbordo|cuantos buses|cuántos buses|como llego|cómo llego|ruta|ir a|quiero ir|vamos a|llevame|llévame)/.test(q)) {
    const d = findDest();
    if (d) return { answer: loc7({
      es: `Puedo armarte la ruta a ${pick(d.name, lang)}. ¿Vas en carro o a pie? También puedo incluir opciones de taxi, mototaxi y Yummy.`,
      en: `I can build the route to ${pick(d.name, lang)}. Are you going by car or on foot? I can also include taxi, mototaxi and Yummy options.`,
      pt: `Posso montar a rota para ${pick(d.name, lang)}. Você quer ir de carro ou a pé? Também posso incluir táxi, mototáxi e Yummy.`,
      zh: `我可以帮你规划到${pick(d.name, lang)}的路线。你想坐车还是步行？也可以加出租车、摩托车出租和 Yummy。`,
      ru: `Могу построить маршрут до ${pick(d.name, lang)}. На машине или пешком? Также могу добавить такси, мототакси и Yummy.`,
      fa: `میتوانم مسیر تا ${pick(d.name, lang)} را بسازم. با ماشین یا پیاده؟ تاکسی، موتوتاکسی و Yummy هم هست.`,
      tr: `${pick(d.name, lang)} için rota hazırlayabilirim. Araba ile mi yoksa yürüyerek mi? Taksi, mototaksi ve Yummy seçenekleri de var.`,
    }, lang), action: { type: 'route_ask', payload: d.id } };
  }
  if (/(farmacia|farmatodo|medicina|medicamento|droguer|pharmacy|drugstore|chemist|specialty|especializada)/.test(q)) {
    const d = findDest() || getDestination('chacao');
    // Sin distancias de la ficha estática: las distancias reales salen del PBF.
    const ph = (d?.pharmacies || []).map(p => `${pick(p.name, lang)}${p.hours ? ` (${p.hours})` : ''}`).join(', ');
    const where = d ? pick(d.name, lang) : (lang === 'en' ? 'this area' : 'esta zona');
    const matiz = /(specialty|especializada)/.test(q) ? loc7({
      es: ' No tengo dato verificado de una farmacia especializada, pero puedo mostrarte las farmacias cercanas.',
      en: ' I do not have verified data for a specialty pharmacy, but I can show the nearest pharmacies.',
      pt: ' Não tenho dado verificado de uma farmácia especializada, mas posso mostrar as farmácias próximas.',
      zh: ' 我没有关于专科药房的核实数据，但可以显示附近的药房。',
      ru: ' У меня нет проверенных данных об аптеке специального назначения, но я покажу ближайшие аптеки.',
      fa: ' درباره داروخانه تخصصی داده تأییدشده\u200bای ندارم، اما می\u200bتوانم داروخانه\u200bهای نزدیک را نشان دهم.',
      tr: ' Özel eczane için doğrulanmış verim yok, ama yakındaki eczaneleri gösterebilirim.',
    }, lang) : '';
    return {
      answer: loc7({
        es: `Farmacias cercanas a ${where}: ${ph || 'Farmatodo, cerca del tótem'}.${matiz} Puedo marcar la más cercana en el mapa.`,
        en: `Nearby pharmacies around ${where}: ${ph || 'Farmatodo, close to the totem'}.${matiz} I can mark the nearest one on the map.`,
        pt: `Farmácias próximas de ${where}: ${ph || 'Farmatodo, perto do tótemo'}.${matiz} Posso marcar a mais próxima no mapa.`,
        zh: `${where}附近的药房：${ph || 'Farmatodo，离服务亭很近'}。${matiz}我可以标出最近的一家。`,
        ru: `Аптеки рядом с ${where}: ${ph || 'Farmatodo, рядом с терминалом'}.${matiz} Я могу отметить ближайшую на карте.`,
        fa: `داروخانه\u200bهای نزدیک ${where}: ${ph || 'Farmatodo، نزدیک کیوسک'}.${matiz} می\u200bتوانم نزدیک\u200bترین را روی نقشه علامت بزنم.`,
        tr: `${where} yakınındaki eczaneler: ${ph || 'Farmatodo, toteme yakın'}.${matiz} En yakını haritada işaretleyebilirim.`,
      }, lang),
      action: d ? { type: 'destination', payload: d.id } : undefined
    };
  }
  if (/(accesibil|discapacidad|ciego|baja vision|baja visión|sordo|mudo|señas|senas|subtitulo|subtítulo|contraste|letra grande|texto grande)/.test(q)) {
    return { answer: loc7({
      es: 'Puedo ajustar la accesibilidad. Puedo activar contraste alto, texto grande, menos movimiento, alertas visuales o modo de señas/subtítulos. Dime qué necesitas y lo configuro.',
      en: 'I can adjust accessibility settings like high contrast, larger text, reduced motion, visual alerts, or sign/captions mode. Tell me what you need and I will configure it.',
      pt: 'Posso ajustar a acessibilidade. Posso ativar alto contraste, texto grande, menos movimento, alertas visuais ou modo de sinais/legendas. Diga o que precisa e eu configuro.',
      zh: '我可以调整无障碍设置，例如高对比度、较大文字、减少动态效果、视觉提醒或手语/字幕模式。请告诉我您的需求，我会进行设置。',
      ru: 'Я могу настроить доступность: высокий контраст, крупный текст, уменьшение движения, визуальные оповещения или режим жестов/субтитров. Скажите, что нужно, и я настрою.',
      fa: 'میتوانم دسترسپذیری را تنظیم کنم: کنتراست بالا، متن بزرگ، کاهش حرکت، هشدارهای بصری یا حالت اشاره/زیرنویس. بگویید چه میخواهید تا تنظیم کنم.',
      tr: 'Erişilebilirlik ayarlarını yapabilirim: yüksek kontrast, büyük metin, azaltılmış hareket, görsel uyarılar veya işaret/altyazı modu. Ne istediğinizi söyleyin, ayarlayayım.',
    }, lang) };
  }
  if (/(ayuda|que puedes hacer|what can you do|ajuda|o que voce faz)/.test(q)) return { answer: loc7({
    es: 'Soy Laura. Puedo darte un tour por la app, decirte rutas, eventos, promociones, lugares cercanos y ajustar accesibilidad. Di "dame un tutorial" y te guío.',
    en: 'I am Laura. I can give you an app tour, help with routes, events, promotions, nearby places, and accessibility. Say "give me a tutorial" and I will guide you.',
    pt: 'Eu sou a Laura. Posso te guiar pelo app, mostrar rotas, eventos, promoções, lugares próximos e ajustar a acessibilidade. Diga "me dê um tutorial" e eu te guio.',
    zh: '我是 Laura。我可以带您浏览应用、查询路线、活动、促销、附近地点，并调整无障碍设置。说"给我教程"，我会引导您。',
    ru: 'Я Лаура. Могу провести тур по приложению, помочь с маршрутами, событиями, акциями, местами рядом и доступностью. Скажите «дай мне урок», и я проведу.',
    fa: 'من لورا هستم. میتوانم تور برنامه، مسیرها، رویدادها، تخفیفها، مکانهای نزدیک و دسترسپذیری را نشان دهم. بگویید «به من آموزش بده» تا راهنمایی کنم.',
    tr: 'Ben Laura. Uygulama turu, rotalar, etkinlikler, promosyonlar, yakındaki yerler ve erişilebilirlik konusunda yardımcı olabilirim. "Bana tur ver" deyin, yönlendireyim.',
  }, lang) };
  if (/(tutorial|tour|recorrido|guia|guíame|guiame|recorre|ensename la app|enséñame la app|show me around|walkthrough)/.test(q)) {
    return { answer: loc7({
      es: 'Claro, te doy un tour rápido por el tótem.', en: 'Sure, I will give you a quick tour of the totem.',
      pt: 'Claro, vou te dar um tour rápido pelo totem.', zh: '当然，我会带您快速浏览服务亭。',
      ru: 'Конечно, я проведу быстрый тур по терминалу.', fa: 'البته، تور سریعی از کیوسک به شما میدهم.',
      tr: 'Tabii, totemi hızlıca gezdireceğim.',
    }, lang), action: { type: 'tutorial' } };
  }

  const d = findDest();
  if (d && /(ir|ruta|llevar|go|route|como llego|cómo llego|llevame|llévame|mostrar|muestrame|muéstrame|ver|abre|abrir|quiero ir|vamos|vamos a)/.test(q)) {
    return { answer: loc7({
      es: `Puedo armarte la ruta a ${pick(d.name, lang)}. ¿Vas en carro o a pie? También puedo incluir opciones de taxi, mototaxi y Yummy.`,
      en: `I can build the route to ${pick(d.name, lang)}. Are you going by car or on foot? I can also include taxi, mototaxi and Yummy options.`,
      pt: `Posso montar a rota para ${pick(d.name, lang)}. Você quer ir de carro ou a pé? Também posso incluir táxi, mototáxi e Yummy.`,
      zh: `我可以帮你规划到${pick(d.name, lang)}的路线。你想坐车还是步行？也可以加出租车和 Yummy。`,
      ru: `Могу построить маршрут до ${pick(d.name, lang)}. На машине или пешком? Также могу добавить такси и Yummy.`,
      fa: `میتوانم مسیر تا ${pick(d.name, lang)} را بسازم. با ماشین یا پیاده؟ تاکسی و Yummy هم هست.`,
      tr: `${pick(d.name, lang)} için rota hazırlayabilirim. Araba ile mi yoksa yürüyerek mi? Taksi ve Yummy seçenekleri de var.`,
    }, lang), action: { type: 'route_ask', payload: d.id } };
  }
  if (d) {
    const porRolLocal = puntosRutaPorRol(text, lang);
    const tieneRutaExplicita = !!(porRolLocal.desde && porRolLocal.hasta) || /(desde|from|hasta|hacia|\bto\b).*(desde|from|hasta|hacia|\bto\b)|\bde\b.+\ba\b/.test(q);
    const tieneModo = /(pie|caminando|caminar|walking|walk|a pata|carro|auto|vehiculo|vehículo|coche|conduc|manejar|drive|driving|taxi|yummy|uber|ridery|mototaxi|bus|autobus|autobús|metrobus|metro|步行|开车|公交|пешком|машин|автобус|پیاده|ماشین|اتوبوس|yürüyerek|arabayla|otobüs)/.test(q);
    const pideTiempo = /(cuanto|cuánto|tiempo|tarda|tardo|demora|distancia|lejos|cerca|how long|how far|quanto|tempo|demora|多远|多久|сколько|как далеко|چقدر|فاصله|ne kadar|uzak)/.test(q);
    // Si ya dio origen+destino, modo, o pide tiempo/distancia con destino claro,
    // dejar que detectarAcciones/ejecutarRuta responda con datos reales.
    if (tieneRutaExplicita || tieneModo || pideTiempo) return null;
    return { answer: loc7({
      es: `Puedo llevarte a ${pick(d.name, lang)}. ¿Vas en carro o a pie?`,
      en: `I can take you to ${pick(d.name, lang)}. Are you going by car or on foot?`,
      pt: `Posso te levar para ${pick(d.name, lang)}. Você vai de carro ou a pé?`,
      zh: `我可以带您去${pick(d.name, lang)}。您开车还是步行？`,
      ru: `Я могу отвезти вас в ${pick(d.name, lang)}. На машине или пешком?`,
      fa: `میتوانم شما را به ${pick(d.name, lang)} ببرم. با ماشین یا پیاده؟`,
      tr: `Sizi ${pick(d.name, lang)} konumuna götürebilirim. Arabayla mı yoksa yürüyerek mi?`,
    }, lang), action: { type: 'route_ask', payload: d.id } };
  }
  if (/(comercio|comercios|tienda|tiendas|centro comercial|mall|farmacia|farmatodo|restaurante|cafeteria|café|cafe|donde comprar|dónde comprar)/.test(q)) {
    const near = getDestination('chacao');
    const comm = (near?.commerce || []).slice(0,4).map(c => pick(c.name, lang)).join(', ');
    const ph = (near?.pharmacies || []).slice(0,2).map(c => pick(c.name, lang)).join(', ');
    return { answer: loc7({
      es: `Comercios cercanos en Chacao: ${comm}. Farmacias: ${ph}. Pídeme un lugar específico y te armo la ruta.`,
      en: `Nearby commerce around Chacao: ${comm}. Pharmacies: ${ph}. Ask me for a specific place and I can route you there.`,
      pt: `Comércio próximo em Chacao: ${comm}. Farmácias: ${ph}. Peça um local específico e eu monto a rota.`,
      zh: `Chacao 附近的商业：${comm}。药房：${ph}。告诉我具体地点，我可以为您规划路线。`,
      ru: `Коммерция рядом с Chacao: ${comm}. Аптеки: ${ph}. Скажите конкретное место, и я построю маршрут.`,
      fa: `کسبوکارهای نزدیک Chacao: ${comm}. داروخانهها: ${ph}. مکان خاصی بگویید تا مسیر را بسازم.`,
      tr: `Chacao çevresindeki ticaret: ${comm}. Eczaneler: ${ph}. Belirli bir yer söyleyin, rota çizeyim.`,
    }, lang), action: { type: 'destination', payload: 'chacao' } };
  }
  return null;
}

// Último recurso: útil y en contexto. Nunca dice "no pude responder".
function respuestaAuxiliar(texto: string, lang: Lang, isLocked: boolean): string {
  const q = normalize(texto);
  if (isLocked) return loc7({
    es: 'Puedo ayudarte aquí. Di "crear cuenta", "iniciar sesión" o "entrar como invitado".',
    en: 'I can help you here. Say "create account", "sign in", or "enter as guest".',
    pt: 'Posso ajudar aqui. Diga "criar conta", "iniciar sessão" ou "entrar como convidado".',
    zh: '我可以在这里帮助您。说"创建账户"、"登录"或"以访客身份进入"。',
    ru: 'Я могу помочь здесь. Скажите «создать аккаунт», «войти» или «войти как гость».',
    fa: 'میتوانم اینجا کمک کنم. بگویید «ایجاد حساب»، «ورود» یا «ورود به عنوان مهمان».',
    tr: 'Burada yardımcı olabilirim. "Hesap oluştur", "giriş yap" veya "misafir olarak gir" deyin.',
  }, lang);
  if (/(ruta|ir|llegar|distancia|cuanto tardo|go|route)/.test(q)) return loc7({
    es: 'Puedo trazar una ruta real sobre el mapa. Dime el destino y si vas en carro, bus o a pie.',
    en: 'I can trace a real OSM route. Tell me the destination and whether you are going by car, bus or on foot.',
    pt: 'Posso traçar uma rota real no mapa. Diga o destino e se vai de carro, ônibus ou a pé.',
    zh: '我可以在地图上规划真实路线。告诉我目的地，以及坐车、公交还是步行。',
    ru: 'Я могу построить реальный маршрут на карте. Назовите место и способ: машина, автобус или пешком.',
    fa: 'میتوانم مسیر واقعی را روی نقشه ترسیم کنم. مقصد و شیوه رفتن را بگویید: ماشین، اتوبوس یا پیاده.',
    tr: 'Gerçek bir rotayı haritada çizebilirim. Hedefi ve ulaşım türünü söyleyin: araba, otobüs veya yürüyüş.',
  }, lang);
  if (/(lugar|farmacia|mall|comida|donde|near|place|pharmacy)/.test(q)) return loc7({
    es: 'Puedo marcar lugares verificados de OpenStreetMap en el mapa. Pídeme la farmacia más cercana, un centro médico, cafés, paradas o todo lo que hay cerca.',
    en: 'I can mark verified OpenStreetMap places on the map. Ask me for the nearest pharmacy, a medical centre, cafés, bus stops, or everything nearby.',
    pt: 'Posso marcar lugares verificados do OpenStreetMap no mapa. Peça a farmácia mais próxima, um centro médico, cafés, paradas ou tudo o que há por perto.',
    zh: '我可以在地图上标出 OpenStreetMap 核实的地点。你可以问最近的药店、医疗中心、咖啡馆、车站或附近所有地点。',
    ru: 'Я могу отметить на карте проверенные места OpenStreetMap. Спросите о ближайшей аптеке, медцентре, кафе, остановке или обо всех местах рядом.',
    fa: ' می\u200bتوانم مکان\u200bهای تأییدشده OpenStreetMap را روی نقشه علامت بزنم. نزدیک\u200bترین داروخانه، مرکز پزشکی، کافه، ایستگاه یا همه مکان\u200bهای نزدیک را بپرسید.',
    tr: 'OpenStreetMap ile doğrulanmış yerleri haritada işaretleyebilirim. En yakın eczaneyi, tıp merkezini, kafeleri, durakları veya yakındaki her şeyi sorabilirsin.',
  }, lang);
  return loc7({
    es: 'Estoy aquí y puedo ayudarte con rutas, lugares, eventos, promociones, transporte y accesibilidad. Dime qué necesitas.',
    en: 'I am here and can help with routes, places, events, promotions, transport and accessibility. Tell me what you need.',
    pt: 'Estou aqui e posso ajudar com rotas, lugares, eventos, promoções, transporte e acessibilidade. Diga o que precisa.',
    zh: '我在这里，可以帮你查路线、地点、活动、促销、交通和无障碍设置。告诉我你需要什么。',
    ru: 'Я здесь и помогу с маршрутами, местами, событиями, акциями, транспортом и доступностью. Что вам нужно?',
    fa: 'من اینجا هستم و میتوانم در مسیرها، مکانها، رویدادها، تخفیفها، حملونقل و دسترسپذیری کمک کنم. بگویید چه نیاز دارید.',
    tr: 'Buradayım; rotalar, yerler, etkinlikler, promosyonlar, ulaşım ve erişilebilirlik konusunda yardım ederim. Ne gerekiyor?',
  }, lang);
}

// Signos de interrogación de todos los idiomas de la interfaz. El chino y el
// persa usan marcas propias (？ y ؟): sin ellas, sus preguntas no se detectaban.
const SIGNOS_PREGUNTA = /[?¿？؟⁇⁈⁉]/;

/** Minúsculas y sin puntuación, conservando tildes/diacríticos para distinguir
 * «qué/cómo/cuál» de las conjunciones «que/como/cual». */
function textoParaPregunta(texto: string): string {
  return texto
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Patrones de pregunta/orden de respuesta que no dependen del signo «?».
 * Se aplican a la última frase: así «No sé qué hacer. La ruta ya está lista.»
 * no se confunde con una pregunta, pero «La ruta está lista. ¿La marco?» sí.
 */
const PATRONES_RESPUESTA: RegExp[] = [
  // Español: interrogativos inequívocos, construcciones con verbo en segunda
  // persona y órdenes claras de responder.
  /^(?:(?:y|pero|entonces|ahora|oye|oiga|disculpa|disculpe|por favor)[\s,]+)*(?:cuál|cuáles|quién|quiénes|dónde|cuándo|cuánto|cuánta|cuántos|cuántas|adónde|por qué|para qué|de dónde)(?=$|\s)/u,
  /^(?:(?:y|pero|entonces|ahora|oye|oiga|disculpa|disculpe|por favor)[\s,]+)*qu(?:e|é)[\s]+(?:quieres|quiere|deseas|desea|prefieres|prefiere|necesitas|necesita|vas|va|vamos|hacemos|hago|pasa|paso|tal|opinas|te\s+parece|me\s+dices|me\s+recomiendas|me\s+confirmas|me\s+ayudas|hay|es|son|ruta|opción|opcion|horario|precio|costo|distancia|tiempo|día|dia)(?=$|\s)/u,
  /^(?:(?:y|pero|entonces|ahora|oye|oiga|disculpa|disculpe|por favor)[\s,]+)*c[oó]mo[\s]+(?:llego|llega|llegar|se\s+llega|puedo|puedes|hago|haces|es|está|estan|están|va|van|funciona|funcionan|te\s+va|te\s+parece)(?=$|\s)/u,
  /^(?:(?:y|pero|entonces|ahora|oye|oiga|disculpa|disculpe|por favor)[\s,]+)*(?:quieres|quiere|deseas|desea|prefieres|prefiere|necesitas|necesita|puedes|podrías|podria|sabes|tienes|vas\s+a|vamos\s+a|te\s+gustaría|te\s+gustaria|me\s+confirmas|me\s+dices|me\s+ayudas|hace\s+falta)(?=$|\s)/u,
  /^(?:(?:por favor|entonces|ahora|y)[\s,]+)*(?:dime|diga|dígame|digame|decime|dame|pídeme|pideme|pide|cuéntame|cuentame|indícame|indicame|elige|escoge|selecciona|confirma|responde|contesta|repite|prueba|di|avísame|avisame)(?=$|\s)/u,
  // Inglés: wh- words, auxiliares con sujeto y órdenes de responder.
  /^(?:(?:and|but|so|now|okay|ok|please|hey)[\s,]+)*(?:what|which|who|whom|whose|where|when|why|how)(?=$|\s)/u,
  /^(?:(?:and|but|so|now|okay|ok|please|hey)[\s,]+)*(?:do|does|did|can|could|would|will|should|shall|may|are|is|was|were|have|has|am)[\s]+(?:you|i|we|they|he|she|it|there|this|that|these|those|your|my|our|the)(?=$|\s)/u,
  /^(?:(?:please)[\s,]+)*(?:tell\s+me|tell\s+us|say|choose|pick|answer|confirm|repeat|let\s+me\s+know|ask\s+me)(?=$|\s)/u,
  // Portugués: «o que/qual/onde…», verbos de preferencia y órdenes de respuesta.
  /^(?:(?:e|mas|então|entao|agora|olá|ola|por favor)[\s,]+)*(?:o\s+que|qual|quais|quem|onde|quando|quanto|quanta|quantos|quantas|por\s+que|de\s+onde|cadê|cade)(?=$|\s)/u,
  /^(?:(?:e|mas|então|entao|agora|olá|ola|por favor)[\s,]+)*como[\s]+(?:chego|chega|chegar|se\s+chega|posso|pode|faço|faco|faz|é|e|está|esta|vai|funciona|consigo)(?=$|\s)/u,
  /^(?:(?:e|mas|então|entao|agora|olá|ola|por favor)[\s,]+)*(?:você\s+quer|voce\s+quer|quer|queres|gostaria|deseja|prefere|consegue|pode[\s]+(?:me|você|voce|ajudar|confirmar|escolher|dizer|repetir|abrir|mostrar))(?=$|\s)/u,
  /^(?:(?:por favor|então|entao|agora|e)[\s,]+)*(?:diga|diga-me|diz|diz-me|me\s+diga|fale|fala|me\s+fale|peça|peca|escolha|escolhe|seleciona|confirme|responda|repita|tente)(?=$|\s)/u,
  // Chino: partículas y palabras interrogativas (no hay espacios entre palabras).
  /(?:吗|呢|是不是|要不要|能不能|可不可以|好不好|对不对|是否|请问|請問)/u,
  /^(?:那|那么|那末|然后|然後)?(?:什么|什麼|哪|哪里|哪裡|谁|誰|怎么|怎麼|如何|为什么|為什麼|多少|几|幾)/u,
  /^(?:请|請)?(?:告诉我|告訴我|说一下|說一下|选择|選擇|确认|確認|回复我|回答我)/u,
  // Ruso: interrogativos al inicio, partícula «ли» y órdenes de responder.
  /^(?:(?:и|но|так|теперь|сейчас|пожалуйста)[\s,]+)*(?:что|кто|где|когда|как|почему|зачем|какой|какая|какое|какие|каких|сколько|куда|откуда|чей|чья|чьё|чьи)(?=$|\s)/u,
  /^(?:(?:и|но|так|теперь|сейчас|пожалуйста)[\s,]+)*(?:хотите|хочешь|можете|можешь|будете|будешь|можно\s+ли|есть\s+ли|нужно\s+ли)(?=$|\s)/u,
  /(?:^|\s)ли(?=$|\s)/u,
  /^(?:(?:пожалуйста|теперь|сейчас)[\s,]+)*(?:скажи|скажите|ответь|ответьте|выбери|выберите|расскажи|расскажите|подтверди|подтвердите|напиши|напишите)(?=$|\s)/u,
  // Persa: «آیا», interrogativos claros y órdenes de responder.
  /(?:^|\s)(?:آیا|ایا)(?=$|\s)/u,
  /(?:^|\s)(?:چی|کجا|چطور|چگونه|چرا|کدام|چند)(?=$|\s)/u,
  /(?:^|\s)(?:بگو|بگویید|بفرمایید|بفرما|انتخاب\s+کن|پاسخ\s+بده|جواب\s+بده|تایید\s+کن|تأیید\s+کن|تکرار\s+کن)(?=$|\s)/u,
  // Turco: interrogativos, partícula «mi/mı/mu/mü» y órdenes de responder.
  /^(?:(?:ve|ama|şimdi|simdi|peki|lütfen|lutfen)[\s,]+)*(?:nasıl|nasil|neden|niçin|nicin|nerede|nereye|nereden|ne\s+zaman|hangi|kaç|kac|kim)(?=$|\s)/u,
  /(?:^|\s)(?:mi|mı|mu|mü|misin|misiniz|mıyım|miyim)(?=$|\s)/u,
  /^(?:(?:lütfen|lutfen|şimdi|simdi)[\s,]+)*(?:söyle|soyle|söyleyin|soyleyin|seç|sec|seçin|secin|cevapla|onayla|tekrarla|dene)(?=$|\s)/u,
];

/**
 * Regla única de escucha tras una respuesta de Laura: si el texto contiene un
 * signo de interrogación (en cualquiera de los siete idiomas) o su última frase
 * es una pregunta/orden de respuesta clara, Laura debe quedar escuchando.
 *
 * No abre el micro por respuestas normales y evita falsos positivos como
 * «No sé qué hacer» o «Como puedes ver»: sólo mira la última frase y exige
 * interrogativos o verbos de respuesta reconocibles.
 */
function esperaRespuestaTexto(texto: string): boolean {
  const raw = String(texto || '').trim();
  if (!raw) return false;
  if (SIGNOS_PREGUNTA.test(raw)) return true;
  const clausulas = raw
    .split(/[.!;。！；]+/)
    .map(textoParaPregunta)
    .filter(Boolean);
  const ultima = clausulas[clausulas.length - 1];
  if (!ultima) return false;
  return PATRONES_RESPUESTA.some((patron) => patron.test(ultima));
}

/** Decisión centralizada: el contexto conversacional (ruta, registro,
 * tutorial) o una pregunta real del texto obligan a escuchar. */
function debeEscucharTrasRespuesta(texto: string, contexto = false): boolean {
  return contexto || esperaRespuestaTexto(texto);
}

const TEXTO_ERROR = 'No pude conectar con Laura. Intenta de nuevo.';

// Fallback de texto del overlay: escribe a Laura y muestra la respuesta de POST /api/chat.
function TextoLaura({ lang, historial, ocupado, onEnviar }: { lang: Lang; historial: ChatMessage[]; ocupado: boolean; onEnviar: (texto: string) => Promise<void> | void }) {
  const [texto, setTexto] = useState('');
  const [enviandoLocal, setEnviandoLocal] = useState(false);

  async function enviarTexto(e: { preventDefault: () => void }) {
    e.preventDefault();
    const contenido = texto.trim();
    if (!contenido || enviandoLocal || ocupado) return;
    setTexto('');
    setEnviandoLocal(true);
    try {
      await onEnviar(contenido);
    } finally {
      setEnviandoLocal(false);
    }
  }

  const etiqueta = loc(lang, 'Escribe a Laura', 'Write to Laura', 'Escreva à Laura');
  const enCurso = enviandoLocal || ocupado;
  return (
    <div className="laura-text-chat" style={{ width: 'min(520px, 100%)', display: 'flex', flexDirection: 'column', gap: 8 }}>
      {historial.length > 0 ? (
        <div aria-live="polite" style={{ maxHeight: 160, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 6 }}>
          {historial.slice(-6).map((m, i) => (
            <p key={i} data-role={m.role} style={{ margin: 0, padding: '8px 12px', borderRadius: 12, color: '#fff', fontSize: 14, alignSelf: m.role === 'user' ? 'flex-end' : 'flex-start', background: m.role === 'user' ? 'rgba(0,115,255,.85)' : 'rgba(2,8,23,.75)' }}>{m.content}</p>
          ))}
        </div>
      ) : null}
      <form onSubmit={(e) => void enviarTexto(e)} style={{ display: 'flex', gap: 8 }}>
        <input type="text" value={texto} onChange={(e) => setTexto(e.target.value)} disabled={enCurso} placeholder={etiqueta} aria-label={etiqueta} maxLength={500} style={{ flex: 1, minHeight: 44, padding: '0 14px', borderRadius: 999, border: '1px solid rgba(255,255,255,.3)', background: 'rgba(2,8,23,.8)', color: '#fff' }} />
        <button type="submit" disabled={enCurso || !texto.trim()} style={{ minHeight: 44, padding: '0 18px', borderRadius: 999, border: 'none', background: '#0073FF', color: '#fff', fontWeight: 600, cursor: 'pointer' }}>{enCurso ? '…' : loc(lang, 'Enviar', 'Send', 'Enviar')}</button>
      </form>
    </div>
  );
}
export function LauraChat({ lang, userName, autenticado = false, a11y, onA11yChange, onLangChange, ocultaPorAnuncio = false, sobreAnuncio = false }: { lang: Lang; userName?: string; autenticado?: boolean; a11y?: { lenguaSenas?: boolean; altoContraste?: boolean; narracion?: boolean; alertasVisuales?: boolean }; onA11yChange?: (patch: any) => void; onLangChange?: (l: Lang) => void; ocultaPorAnuncio?: boolean; sobreAnuncio?: boolean }) {
  const [open, setOpen] = useState(true);
  const autenticadoRef = useRef(autenticado);
  autenticadoRef.current = autenticado;
  const langRef = useRef(lang);
  const [historial, setHistorial] = useState<ChatMessage[]>([]);
  const [ocupado, setOcupado] = useState(false);
  const [escuchando, setEscuchando] = useState(false);
  // Verdadero mientras el micro se abrió porque Laura espera una respuesta.
  const [esperandoRespuesta, setEsperandoRespuesta] = useState(false);
  const [hablando, setHablando] = useState(false);
  const [caption, setCaption] = useState('');
  // El tutorial visual lo muestra Tutorial.tsx; Laura solo lo narra desde el dock.
  const [tutorialActivo, setTutorialActivo] = useState(false);
  const tutorialActivoRef = useRef(false);
  const tutorialStepRef = useRef(-1);
  const suprimidaRef = useRef(false);
  // Si Laura está oculta por un anuncio (y no fue llamada), no debe abrir el
  // micro: el usuario no la está viendo y el anuncio puede estar sonando.
  const ocultaPorAnuncioRef = useRef(ocultaPorAnuncio);
  // Token de escucha: cualquier interrupción, cierre, logout o nueva
  // conversación invalida las reaperturas de micro que ya estaban programadas.
  const escuchaTokenRef = useRef(0);
  const recRef = useRef<any>(null);
  const wakeRef = useRef<any>(null);
  const startWakeRef = useRef<() => void>(() => {});
  const listenTimerRef = useRef<number | null>(null);
  const silenceTimerRef = useRef<number | null>(null);
  const wakeCooldownRef = useRef(0);
  const ultimoResultadoWakeRef = useRef(Date.now());
  const startingListenRef = useRef(false);
  const regFlowRef = useRef<{ active: boolean; step: 'idle'|'nombre'|'apellido'|'cedula'|'rostro'; nombre: string; apellido: string; cedula: string }>({ active: false, step: 'idle', nombre: '', apellido: '', cedula: '' });
  // La ruta pendiente puede ser una zona conocida o un punto verificado del
  // directorio OSM (lat,lng) resuelto desde una búsqueda de lugares.
  const routeFlowRef = useRef<{ active: boolean; destId?: string; desdeId?: string; hastaRef?: string; hastaNombre?: string; desdeRef?: string; lugar?: any }>({ active: false });
  // Último lugar verificado y últimos resultados: permiten responder preguntas
  // de sentido común como «¿y cómo llego?» o «¿cuál está más cerca?».
  const ultimoLugarRef = useRef<{ lat: number; lng: number; nombre: string; kind?: string; address?: string } | null>(null);
  const ultimosLugaresRef = useRef<any[]>([]);
  // Mientras Laura espera "a pie" o "en carro" mostramos respuestas rápidas y
  // un botón para que vuelva a escuchar; antes sólo hablaba y se minimizaba.
  const [preguntaModo, setPreguntaModo] = useState(false);
  const preguntaModoTextoRef = useRef('');
  const preguntarModo = useCallback((texto: string) => {
    preguntaModoTextoRef.current = texto;
    setPreguntaModo(true);
    return texto;
  }, []);
  // La bienvenida al usuario nuevo espera un "sí"/"no" para el tutorial.
  const esperandoTutorialRef = useRef(false);
  const iniciarTutorialTrasRespuestaRef = useRef<string | true | false>(false);
  const mostrarMapaRef = useRef(false);
  const [esperandoTutorialUi, setEsperandoTutorialUi] = useState(false);
  const [blobColors, setBlobColors] = useState({ c1: '#0073FF', c2: '#3b9eff' });
  useEffect(() => {
    const read = () => {
      const cs = getComputedStyle(document.documentElement);
      const cyan = cs.getPropertyValue('--accent-cyan').trim();
      const accentBlue = cs.getPropertyValue('--accent-emerald').trim();
      const isHex = (v: string) => /^#[0-9a-fA-F]{6}$/.test(v);
      setBlobColors({ c1: isHex(cyan) ? cyan : '#0073FF', c2: isHex(accentBlue) ? accentBlue : '#3b9eff' });
    };
    read();
    const obs = new MutationObserver(read);
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['class', 'style', 'data-theme'] });
    obs.observe(document.body, { attributes: true, attributeFilter: ['class', 'style', 'data-theme'] });
    return () => obs.disconnect();
  }, []);
  const transcriptRef = useRef('');
  const recLangRef = useRef<string>('');
  const restartingLangRef = useRef<boolean>(false);
  const toggleVoiceRef = useRef<(() => void) | null>(null);
  const historialRef = useRef<ChatMessage[]>([]);
  const captionRef = useRef('');
  const openRef = useRef(open);
  const escuchandoRef = useRef(escuchando);
  const ocupadoRef = useRef(ocupado);
  const hablandoRef = useRef(hablando);
  const s = STRINGS[lang] ?? STRINGS.es;
  const firstName = (userName || '').trim().split(/\s+/)[0] || '';

  useEffect(() => { openRef.current = open; }, [open]);
  useEffect(() => { langRef.current = lang; }, [lang]);
  useEffect(() => { ocultaPorAnuncioRef.current = ocultaPorAnuncio; }, [ocultaPorAnuncio]);
  useEffect(() => { escuchandoRef.current = escuchando; }, [escuchando]);
  useEffect(() => { ocupadoRef.current = ocupado; }, [ocupado]);
  useEffect(() => { hablandoRef.current = hablando; }, [hablando]);
  useEffect(() => { historialRef.current = historial; }, [historial]);
  useEffect(() => { captionRef.current = caption; }, [caption]);
  useEffect(() => {
    const active = !!(escuchando || hablando || ocupado || tutorialActivo);
    document.dispatchEvent(new CustomEvent('totem:laura:active', { detail: { active } }));
  }, [escuchando, hablando, ocupado, tutorialActivo]);

  // Pedir permiso de micrófono al primer gesto/arranque para detectarlo y
  // que el navegador muestre etiquetas de dispositivos.
  useEffect(() => {
    let done = false;
    const pedir = async () => {
      if (done) return;
      try {
        if (!navigator.mediaDevices?.getUserMedia) return;
        const st = await navigator.mediaDevices.getUserMedia({ audio: true });
        st.getTracks().forEach((t) => t.stop());
        done = true;
      } catch { /* sin permiso/dispositivo: se reintentará con gesto/uso */ }
    };
    // Intento temprano (puede funcionar en kiosco/PWA con permisos previos)
    void pedir();
    // Respaldo con gesto de usuario, requerido por navegadores.
    const onGesture = () => { void pedir(); };
    document.addEventListener('pointerdown', onGesture, { passive: true });
    document.addEventListener('keydown', onGesture, { passive: true });
    return () => {
      document.removeEventListener('pointerdown', onGesture);
      document.removeEventListener('keydown', onGesture);
    };
  }, []);

  useEffect(() => {
    toggleVoiceRef.current = toggleVoice;
  });

  useEffect(() => {
    if (escuchando && recRef.current && recLangRef.current && recLangRef.current !== speechLang(lang)) {
      restartingLangRef.current = true;
      try { recRef.current.stop(); } catch { /* noop */ }
    }
  }, [lang, escuchando]);

  // Barge-in: el usuario puede cortar la respuesta en cualquier momento.
  function interrumpir(motivo: string) {
    conversacionGeneration++;
    escuchaTokenRef.current++;
    setEsperandoRespuesta(false);
    // Hablar durante el tutorial lo cancela: no queremos que Laura siga
    // explicando encima de la instrucción del usuario.
    if (tutorialActivoRef.current) {
      document.dispatchEvent(new CustomEvent('totem:tutorial:cancel'));
      tutorialActivoRef.current = false;
      tutorialStepRef.current = -1;
      setTutorialActivo(false);
    }
    detenerAudio(motivo);
    hablandoRef.current = false;
    ocupadoRef.current = false;
    setHablando(false);
    setOcupado(false);
    setCaption(lang === 'en' ? 'Yes, go ahead…' : 'Sí, dime…');
    logDebug({ method: 'VOZ', url: 'interrupcion', body: motivo });
  }

  useEffect(() => () => {
    try { recRef.current?.abort?.(); } catch { /* noop */ }
    try { wakeRef.current?.stop?.(); } catch { /* noop */ }
    if (listenTimerRef.current) window.clearTimeout(listenTimerRef.current);
    if (silenceTimerRef.current) window.clearTimeout(silenceTimerRef.current);
    detenerAudio('desmontaje');
  }, []);

  // Wake word: cualquier frase que contenga "laura" activa la escucha, incluso
  // mientras Laura está hablando (interrupción por voz).
  useEffect(() => {
    const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SR) return;
    let cancelled = false;
    // El reconocedor de Chrome puede morir sin avisar (error de servicio, micro
    // ocupado por el audio de la bienvenida, onend que no llega). Estos dos
    // estado+schedule permiten que el wake se autorrepare en vez de quedarse
    // mudo hasta que se recargue la página.
    let wakeVivo = false;
    let wakeRetry: number | null = null;
    const reprogramar = (ms: number) => {
      if (wakeRetry !== null) window.clearTimeout(wakeRetry);
      wakeRetry = window.setTimeout(() => { wakeRetry = null; startWake(); }, ms);
    };

    const startWake = () => {
      if (wakeRetry !== null) { window.clearTimeout(wakeRetry); wakeRetry = null; }
      // Durante la captura facial (o cualquier momento sensible) Laura calla.
      if (cancelled || suprimidaRef.current || escuchandoRef.current || startingListenRef.current) { wakeVivo = false; return; }
      if (Date.now() - wakeCooldownRef.current < 2500) { reprogramar(500); return; }
      try { wakeRef.current?.stop?.(); } catch { /* noop */ }
      const rec = new SR();
      (rec as any).totemRol = 'wake';
      rec.lang = wakeLang(lang);
      rec.continuous = true;
      rec.interimResults = true;
      let wakeFired = false;
      let wakeErr = '';
      rec.onresult = (e: any) => {
        ultimoResultadoWakeRef.current = Date.now();
        if (wakeFired || suprimidaRef.current) return;
        // Revisar cada resultado (también los parciales) y la frase completa:
        // con continuous=true el nombre puede estar en un resultado anterior a
        // e.resultIndex o a medio transcribir si el usuario habla bajito.
        const resultados: string[] = [];
        for (let i = 0; i < (e.results?.length || 0); i++) resultados.push(String(e.results[i]?.[0]?.transcript || ''));
        let txt = resultados.join(' ').trim();
        let coincide = coincidenciaLaura(txt);
        if (!coincide) {
          for (const parcial of resultados.slice().reverse()) {
            const c = coincidenciaLaura(parcial);
            if (c) { coincide = c; txt = parcial.trim(); break; }
          }
        }
        if (!coincide) return;
        if (Date.now() - wakeCooldownRef.current < 2500) return;
        const resto = txt.slice(coincide.indice + coincide.longitud).replace(/^[\s,.:;¡!]+/, '').trim();
        const interrumpiendo = hablandoRef.current || ocupadoRef.current;
        // La propia voz de Laura contiene "Soy Laura": sin esta comparación el
        // altavoz se oía como wake word y cortaba la respuesta a mitad. Se
        // quita la puntuación porque el caption lleva "¡", "." y "?" que el
        // reconocedor no transcribe.
        const oido = normalizeVoz(txt);
        const captionActual = normalizeVoz(captionRef.current || '');
        const palabrasOidas = oido.split(' ').filter(Boolean);
        // Un "Laura" suelto coincide siempre con el caption ("Soy Laura..."),
        // así que exigir al menos 3 palabras evita descartar la activación.
        const coincideVoz = palabrasOidas.length >= 3
          && palabrasOidas.filter(p => captionActual.includes(p)).length / palabrasOidas.length >= 0.6;
        // El saludo hablado incluye «Soy Laura»: si lo oído es sólo ese eco,
        // no se activa aunque la variante fuzzy encaje. Una orden sí manda.
        const esEcoCorto = palabrasOidas.length <= 3 && !!captionActual && captionActual.includes(oido);
        const esOrden = detectarAcciones(resto, lang).length > 0
          || /^(hola|hello|s[ií]|sim|yes|no|n[aã]o|cancelar|detener|stop|espera|wait|ayuda|help|gracias|thanks)/i.test(resto)
          || /\b(dime|tell|say|what|where|when|how|who|why|please|quiero|necesito|ayuda|help|abre|open|busca|encuentra|marca|ir a|irme|menu|men\u00fa|inicio|home|cerrar|close|salir|vuelve|volver|tour|recorrido|farmacia|farmatodo|farmatuya|banco|parque|centro|mercado|hospital|clinica|idioma|idiomas|lenguaje|language|l[íi]ngua|lingua|mude|mudar|troque|trocar|traduz|traduzir|espanhol|espa[nñ]ol|spanish|ingles|ingl[eê]s|english|portugu[eê]s|portuguese)\b/i.test(normalize(resto));
        // Con Laura hablando, una orden clara SIEMPRE manda: durante el tutorial
        // la narración habla de "idioma", "inglés", etc., y comparar palabras
        // sueltas hacía que "Laura, cambia el idioma a inglés" se descartara
        // como si fuera eco. Fuera del tutorial se mantiene el filtro anti-eco.
        if (interrumpiendo && !tutorialActivoRef.current) {
          if (coincideVoz && !esOrden) return;
          if (esEcoCorto && !esOrden) return;
          if (!esOrden && Date.now() - ultimoAudioEnMs < 1200) return;
        }
        if (interrumpiendo && tutorialActivoRef.current && (coincideVoz || esEcoCorto) && !esOrden) return;
        // Durante el tutorial, un "Laura" suelto también vale para tomar el
        // control. Fuera del tutorial se bloquea solo el eco inmediato (la
        // propia voz diciendo "Laura" al empezar a hablar), no la orden del
        // usuario después de un TTS colgado que dejó ocupado=true.
        const ecoReciente = Date.now() - ultimoAudioEnMs < 1200;
        if (interrumpiendo && !tutorialActivoRef.current && !esOrden && ecoReciente) return;
        wakeFired = true;
        wakeCooldownRef.current = Date.now();
        // El usuario llamó a Laura: si hay un anuncio, debe aparecer encima.
        document.dispatchEvent(new CustomEvent('totem:laura:summoned'));
        logDebug({ method: 'VOZ', url: 'wake:laura', body: `oído="${txt}" variante="${coincide.variante}" resto="${resto}"${interrumpiendo ? ' [interrumpe]' : ''}${tutorialActivoRef.current ? ' [tutorial]' : ''}` });
        try { rec.stop(); } catch { /* noop */ }
        try { wakeRef.current = null; } catch { /* noop */ }
        if (interrumpiendo) interrumpir('wake word durante respuesta');
        unlockAudio();
        setOpen(true);
        setMinimized(false);
        const ack = loc(lang, 'Sí, te escucho...', 'Yes, I am listening...', 'Sim, estou a ouvir...');
        setCaption(ack);
        window.setTimeout(() => {
          if (suprimidaRef.current) return;
          if (escuchandoRef.current || startingListenRef.current) return;
          // "Laura, entrar como invitado" en una sola frase: aprovechar el
          // resto en lugar de perderlo al reiniciar el micrófono.
          if (resto.length >= 3 && !/^(laura|hola|hello|sí|si|yes)$/i.test(resto)) {
            void enviar(resto, true);
            return;
          }
          // Un "Laura" suelto debe OÍRSE, no sólo cambiar el caption. Hablamos
          // el aviso y sólo después abrimos el micro para no oír nuestro eco.
          void speakWithCaption(ack, () => {
            window.setTimeout(() => {
              if (suprimidaRef.current) return;
              if (escuchandoRef.current || startingListenRef.current) return;
              void toggleVoice();
            }, 180);
          });
        }, 350);
      };
      rec.onerror = (e: any) => {
        wakeErr = String(e?.error || 'unknown');
        if (wakeErr === 'language-not-supported' && rec.lang !== 'es-VE') {
          rec.lang = 'es-VE';
          try { rec.start(); return; } catch { /* noop */ }
        }
        logDebug({ method: 'VOZ', url: 'wake:error', ok: false, error: wakeErr });
      };
      rec.onend = () => {
        wakeVivo = false;
        if (suprimidaRef.current || cancelled) return;
        if (wakeFired) { reprogramar(2500); return; }
        // Un error de permiso/servicio puede ser transitorio (el microfono
        // estaba ocupado mientras sonaba la bienvenida). Parar para siempre
        // dejaba a Laura muda el resto de la sesion: siempre se reintenta,
        // con mas espera cuanto mas grave, y se deja constancia en debug.
        const fatal = wakeErr === 'not-allowed' || wakeErr === 'service-not-allowed';
        if (fatal) logDebug({ method: 'VOZ', url: 'wake:reintento', ok: false, error: wakeErr });
        const espera = fatal ? 6000 : wakeErr ? 3000 : 900;
        wakeErr = '';
        reprogramar(espera);
      };
      wakeRef.current = rec;
      try { rec.start(); wakeVivo = true; }
      catch { reprogramar(1500); }
    };

    startWakeRef.current = startWake;
    if (!escuchando) startWake();
    else { try { wakeRef.current?.stop?.(); } catch { /* noop */ } }

    // Watchdog: si el recognizer murio sin onend o el reintento se perdio,
    // volver a arrancarlo en vez de esperar a que el usuario recargue.
    const watchdog = window.setInterval(() => {
      if (cancelled || suprimidaRef.current || escuchandoRef.current || startingListenRef.current) return;
      // Mientras Laura habla, piensa o hay tutorial activo no iniciamos un recognizer nuevo:
      // el micrófono puede estar ocupado y además estorbaría la respuesta en curso.
      if (hablandoRef.current || ocupadoRef.current || tutorialActivoRef.current) return;
      if (!wakeVivo && wakeRetry === null) {
        logDebug({ method: 'VOZ', url: 'wake:watchdog', body: 'recognizer caido, reiniciando' });
        startWake();
      } else if (wakeVivo && Date.now() - ultimoResultadoWakeRef.current > 25000) {
        // Chrome Windows deja a veces el recognizer «vivo» pero mudo: no llega
        // onend y el watchdog anterior no lo veía. Se reinicia para que no
        // haya que gritar ni repetir el nombre many times.
        logDebug({ method: 'VOZ', url: 'wake:watchdog', body: 'recognizer mudo, reiniciando' });
        ultimoResultadoWakeRef.current = Date.now();
        try { wakeRef.current?.stop?.(); } catch { /* noop */ }
        reprogramar(600);
      }
    }, 4000);

    return () => {
      cancelled = true;
      startWakeRef.current = () => {};
      window.clearInterval(watchdog);
      if (wakeRetry !== null) window.clearTimeout(wakeRetry);
      try { wakeRef.current?.stop?.(); } catch { /* noop */ }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [escuchando, lang]);

  // Saludo al cargar la app. Cada carga con la pantalla de acceso bloqueada
  // pregunta qué quiere hacer el usuario; si ya hay token guardado, App.tsx
  // decide con /api/auth/me si es usuario nuevo o habitual.
  const greetedRef = useRef(false);

  function mensajeAcceso() {
    return loc7({
      es: '¡Hola! Bienvenido a la Parada Inteligente. Soy Laura. ¿Quieres iniciar sesión, crear una cuenta o entrar como invitado? Toca una opción grande o dímelo.',
      en: "Hi! Welcome to the Smart Stop. I'm Laura. Do you want to sign in, create an account, or enter as a guest? Touch a large option or tell me.",
      pt: 'Olá! Bem-vindo à Parada Inteligente. Eu sou a Laura. Quer iniciar sessão, criar uma conta ou entrar como convidado? Toque numa opção grande ou diga-me.',
      zh: '你好！欢迎来到智能车站。我是 Laura。你想登录、创建账户还是以访客身份进入？点击大按钮或告诉我。',
      ru: 'Привет! Добро пожаловать на Умную Остановку. Я Лаура. Хотите войти, создать аккаунт или зайти как гость? Нажмите большую кнопку или скажите мне.',
      fa: 'سلام! به ایستگاه هوشمند خوش آمدید. من لورا هستم. میخواهید وارد شوید، حساب بسازید یا به عنوان مهمان وارد شوید؟ یک گزینه بزرگ را بزنید یا به من بگویید.',
      tr: 'Merhaba! Akıllı Durağa hoş geldiniz. Ben Laura. Giriş yapmak, hesap oluşturmak ya da misafir olarak girmek ister misiniz? Büyük bir seçeneğe dokunun ya da bana söyleyin.',
    }, lang);
  }

  function hablarSaludoAcceso() {
    if (suprimidaRef.current) return;
    unlockAudio();
    setOpen(true);
    // En la pantalla de acceso Laura habla desde el widget: no debe tapar los
    // botones grandes ni el texto de ayuda para lectores de pantalla.
    setMinimized(true);
    const msg = mensajeAcceso();
    setCaption(msg);
    setHistorial([{ role: 'assistant', content: msg }]);
    void speakWithCaption(msg, () => reactivarEscucha(true, 600), true);
  }

  useEffect(() => {
    if (greetedRef.current) return;
    let conToken = false;
    try { conToken = !!localStorage.getItem('totem.token'); } catch {}
    if (conToken || autenticadoRef.current) return;
    greetedRef.current = true;
    const t = window.setTimeout(() => hablarSaludoAcceso(), 1400);
    return () => window.clearTimeout(t);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const onWelcome = (e: Event) => {
      const detail = (e as CustomEvent).detail as { name?: string; isNew?: boolean; tutorial?: boolean } | undefined;
      const curLang = langRef.current;
      let nm = (detail?.name || firstName || '').trim().split(/\s+/)[0] || '';
      // El backend guarda el invitado como "Invitado" en todos los idiomas.
      if (nm === 'Invitado' && curLang === 'pt') nm = 'Convidado';
      else if (nm === 'Invitado' && curLang === 'en') nm = 'Guest';
      const isNew = detail?.isNew ?? detail?.tutorial ?? false;
      setOpen(true);
      setMinimized(false);
      let msg: string;
      if (isNew) {
        let offer = true;
        try {
          offer = localStorage.getItem('totem.tutorial.offered') !== '1';
          localStorage.setItem('totem.tutorial.offered', '1');
        } catch {}
        esperandoTutorialRef.current = offer;
        setEsperandoTutorialUi(offer);
        msg = loc7({
          es: `¡Hola${nm ? `, ${nm}` : ''}! Bienvenido a la Parada Inteligente. Soy Laura. ¿Quieres ver el tutorial rápido? Di "sí" para empezar o "no" para continuar.`,
          en: `Hi${nm ? `, ${nm}` : ''}! Welcome to the Smart Stop. I am Laura. Would you like to see the quick tutorial? Say "yes" to start or "no" to continue.`,
          pt: `Olá${nm ? `, ${nm}` : ''}! Bem-vindo à Parada Inteligente. Eu sou a Laura. Quer ver o tutorial rápido? Diga "sim" para começar ou "não" para continuar.`,
          zh: `你好${nm ? `，${nm}` : ''}！欢迎来到智能车站。我是 Laura。想看快速教程吗？说"是"开始或"不"继续。`,
          ru: `Привет${nm ? `, ${nm}` : ''}! Добро пожаловать на Умную Остановку. Я Лаура. Хотите посмотреть быстрый урок? Скажите «да», чтобы начать, или «нет», чтобы продолжить.`,
          fa: `سلام${nm ? `، ${nm}` : ''}! به ایستگاه هوشمند خوش آمدید. من لورا هستم. میخواهید آموزش سریع ببینید؟ بگویید «بله» برای شروع یا «نه» برای ادامه.`,
          tr: `Merhaba${nm ? `, ${nm}` : ''}! Akıllı Durağa hoş geldiniz. Ben Laura. Hızlı turu görmek ister misiniz? Başlamak için "evet", devam için "hayır" deyin.`,
        }, curLang);
      } else {
        esperandoTutorialRef.current = false;
        setEsperandoTutorialUi(false);
        msg = loc7({
          es: `¡Hola${nm ? `, ${nm}` : ''}! Bienvenido de nuevo a la Parada Inteligente. Soy Laura, lista para ayudarte.`,
          en: `Hi${nm ? `, ${nm}` : ''}! Welcome back to the Smart Stop. I am Laura, ready to help you.`,
          pt: `Olá${nm ? `, ${nm}` : ''}! Bem-vindo de volta à Parada Inteligente. Eu sou a Laura, pronta para ajudar.`,
          zh: `你好${nm ? `，${nm}` : ''}！欢迎回到智能车站。我是 Laura，准备帮助你。`,
          ru: `Привет${nm ? `, ${nm}` : ''}! С возвращением на Умную Остановку. Я Лаура, готова помочь.`,
          fa: `سلام${nm ? `، ${nm}` : ''}! دوباره به ایستگاه هوشمند خوش آمدید. من لورا هستم، آماده کمک.`,
          tr: `Merhaba${nm ? `, ${nm}` : ''}! Tekrar Akıllı Durağa hoş geldiniz. Ben Laura, yardıma hazırım.`,
        }, curLang);
      }
      setCaption(msg);
      setHistorial((h) => [...h, { role: 'assistant', content: msg }]);
      // Saludo fijo: misma voz de siempre (aai-dalia), sin nombre de la persona
      // y sin pregunta hablada. El caption mantiene el texto completo para los
      // e2e y para quien lee la pantalla; el audio es sólo "bienvenido".
      const vozBienvenida = loc7({
        es: 'Hola, bienvenido a la Parada Inteligente. Soy Laura.',
        en: 'Hello, welcome to the Smart Stop. I am Laura.',
        pt: 'Olá, bem-vindo à Parada Inteligente. Eu sou a Laura.',
        zh: '你好，欢迎来到智能车站。我是 Laura。',
        ru: 'Здравствуйте, добро пожаловать на умную остановку. Я Лаура.',
        fa: 'سلام، به ایستگاه هوشمند خوش آمدید. من لورا هستم.',
        tr: 'Merhaba, Akıllı Durağa hoş geldiniz. Ben Laura.',
      }, curLang);
      // El micro de acceso suele seguir abierto cuando llega la bienvenida:
      // cerrarlo aquí evita que se trague el "Laura" del usuario.
      cerrarEscuchaActiva('bienvenida');
      void speakWithCaption(msg, () => {
        // Abrir el micro de conversación justo al terminar el saludo. Así el
        // usuario puede decir "Laura" (o la orden directa) sin depender de un
        // recognizer que Chrome Windows deja mudo tras el TTS.
        reactivarEscucha(true, 250);
      }, false, vozBienvenida);
    };
    const onPromptLogin = () => { if (!autenticadoRef.current) hablarSaludoAcceso(); };
    document.addEventListener('totem:laura:welcome', onWelcome as EventListener);
    document.addEventListener('totem:laura:prompt-login', onPromptLogin as EventListener);
    return () => {
      document.removeEventListener('totem:laura:welcome', onWelcome as EventListener);
      document.removeEventListener('totem:laura:prompt-login', onPromptLogin as EventListener);
    };
  }, [firstName]);

  // Al cerrar sesión Laura vuelve al widget mínimo: si la bienvenida dejó la
  // ventana centrada y el micro abierto, tapaba los botones de la pantalla de
  // acceso y el usuario no podía volver a entrar.
  useEffect(() => {
    const alSalir = () => {
      detenerAudio('logout');
      cerrarEscuchaActiva('logout');
      routeFlowRef.current = { active: false };
      regFlowRef.current = { active: false, step: 'idle', nombre: '', apellido: '', cedula: '' };
      esperandoTutorialRef.current = false;
      setEsperandoTutorialUi(false);
      setPreguntaModo(false);
      setMinimized(true);
      setOpen(true);
    };
    document.addEventListener('totem:logout', alSalir);
    return () => document.removeEventListener('totem:logout', alSalir);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // La pantalla de registro avisa cuando la cámara está en uso: Laura no debe
  // hablar ni quedar escuchando encima de la foto.
  useEffect(() => {
    const onSuppress = (e: Event) => {
      const activo = !!(e as CustomEvent).detail?.active;
      suprimidaRef.current = activo;
      if (activo) {
        detenerAudio('captura facial');
        escuchaTokenRef.current++;
        hablandoRef.current = false;
        setHablando(false);
        try { recRef.current?.stop?.(); } catch { /* noop */ }
        try { wakeRef.current?.stop?.(); } catch { /* noop */ }
        escuchandoRef.current = false;
        setEscuchando(false);
        setEsperandoRespuesta(false);
        setOpen(false);
        logDebug({ method: 'VOZ', url: 'laura:suppress', body: 'captura facial' });
      } else {
        setOpen(true);
        setMinimized(true);
        // La captura terminó: volver a oír "listo"/"confirmar" sin dejar el
        // micro abierto permanentemente.
        window.setTimeout(() => {
          if (!suprimidaRef.current && !escuchandoRef.current) startWakeRef.current();
        }, 300);
      }
    };
    document.addEventListener('totem:laura:suppress', onSuppress as EventListener);
    return () => document.removeEventListener('totem:laura:suppress', onSuppress as EventListener);
  }, []);

  // Tutorial único: Tutorial.tsx muestra el resaltado y Laura narra el mismo
  // texto desde el widget mínimo (abajo a la derecha). El ritmo lo marca su
  // voz: cuando termina de hablar avisamos al tutorial para que avance solo.
  useEffect(() => {
    const onStep = (e: Event) => {
      if (suprimidaRef.current) return;
      const detail = (e as CustomEvent).detail as { index?: number; text?: string } | undefined;
      const texto = String(detail?.text || '').trim();
      const idx = Number(detail?.index ?? 0);
      tutorialStepRef.current = idx;
      tutorialActivoRef.current = true;
      setTutorialActivo(true);
      setOpen(true);
      setMinimized(true);
      if (!texto) {
        document.dispatchEvent(new CustomEvent('totem:tutorial:step-done', { detail: { index: idx } }));
        return;
      }
      setCaption(texto);
      setHablando(true);
      hablandoRef.current = true;
      void speak(texto, () => {
        if (!tutorialActivoRef.current || tutorialStepRef.current !== idx) return;
        setHablando(false);
        hablandoRef.current = false;
        document.dispatchEvent(new CustomEvent('totem:tutorial:step-done', { detail: { index: idx } }));
      }, speechLang(lang));
    };
    const onEnd = () => {
      tutorialStepRef.current = -1;
      tutorialActivoRef.current = false;
      setTutorialActivo(false);
      setEsperandoRespuesta(false);
      setHablando(false);
      hablandoRef.current = false;
      detenerAudio('tutorial cerrado');
      setMinimized(true);
    };
    document.addEventListener('totem:tutorial:step', onStep as EventListener);
    document.addEventListener('totem:tutorial:end', onEnd as EventListener);
    return () => {
      document.removeEventListener('totem:tutorial:step', onStep as EventListener);
      document.removeEventListener('totem:tutorial:end', onEnd as EventListener);
    };
  }, [lang]);

  // Reescucha sólo cuando Laura espera una respuesta (pregunta real o flujo de
  // registro/ruta/tutorial). Una declaración normal no abre el micro.
  function reactivarEscucha(contexto: boolean, ms = 350) {
    if (!contexto || suprimidaRef.current || tutorialActivoRef.current || ocultaPorAnuncioRef.current) return;
    // Si Laura estaba minimizada, la ventana debe estar disponible para que se
    // vea el estado «Escuchando»; el acceso sigue en widget mínimo porque ahí
    // sólo cambiamos `open`, no `minimized`.
    if (!openRef.current) { openRef.current = true; setOpen(true); }
    const token = escuchaTokenRef.current;
    window.setTimeout(() => {
      // Otra conversación, una interrupción, logout o captura facial ya
      // invalidaron esta reapertura: no reabrir el micro encima de lo nuevo.
      if (token !== escuchaTokenRef.current) return;
      if (suprimidaRef.current || tutorialActivoRef.current || ocultaPorAnuncioRef.current) return;
      if (openRef.current && !ocupadoRef.current && !hablandoRef.current) {
        // Si el micro ya estaba abierto por otra reactivación, conservamos el
        // estado de espera: cerrarlo aquí dejaría la pregunta sin respuesta.
        setEsperandoRespuesta(true);
        if (!escuchandoRef.current && !startingListenRef.current) void toggleVoice();
      } else {
        setEsperandoRespuesta(false);
      }
    }, ms);
  }

  // Cierra el micro que pudo quedar abierto en la pantalla de acceso antes de
  // sonar la bienvenida. Si se deja vivo, traga el "Laura" del usuario y el
  // wake word nunca lo ve. Como mínimo se limpia el transcript para no reenviar
  // la orden de acceso dos veces al disparar onend.
  function cerrarEscuchaActiva(razon: string) {
    escuchaTokenRef.current++;
    if (silenceTimerRef.current) { window.clearTimeout(silenceTimerRef.current); silenceTimerRef.current = null; }
    if (listenTimerRef.current) { window.clearTimeout(listenTimerRef.current); listenTimerRef.current = null; }
    transcriptRef.current = '';
    try { recRef.current?.stop?.(); recRef.current = null; } catch { /* noop */ }
    startingListenRef.current = false;
    escuchandoRef.current = false;
    setEscuchando(false);
    setEsperandoRespuesta(false);
    logDebug({ method: 'VOZ', url: 'laura:cerrar-escucha', body: razon });
  }

  function dispatchAction(action?: AccionVoz) {
    if (!action) return;
    const mapActions = new Set(['event-route', 'events', 'show-map', 'place', 'destination', 'route', 'network']);
    if (mapActions.has(action.type)) mostrarMapaRef.current = true;
    document.dispatchEvent(new CustomEvent('totem:voice', { detail: action }));
    // No minimizar aquí: esa fuerza cerraba la ventana central justo cuando
    // el usuario volvía a decir "Laura" después de una ruta. El ciclo de
    // habla decide cuándo volver al widget mínimo.
  }

  function aplicarA11YDesdeRespuesta(text: string): string {
    const m = text.match(/\[A11Y:(\{[\s\S]*?\})\]/);
    if (!m) return text;
    try {
      const patch = JSON.parse(m[1]);
      const allowed = new Set(['altoContraste','menosMovimiento','menosBrillo','narracion','navegacionPorVoz','fuenteLegible','modoSimplificado','alertasVisuales','pulsacionSostenida','tiempoExtendido','sonido','lenguaSenas','escalaTexto','tamanoObjetivos','permanenciaMs']);
      const clean: any = {};
      for (const [k, v] of Object.entries(patch || {})) {
        if (!allowed.has(k)) continue;
        if (typeof v === 'boolean') clean[k] = v;
        if (typeof v === 'number' && Number.isFinite(v)) clean[k] = v;
      }
      if (Object.keys(clean).length) onA11yChange?.(clean);
    } catch { /* noop */ }
    return text.replace(m[0], '').trim();
  }

  function parseRegistro(text: string) {
    const raw = text.trim();
    const nombre = raw.match(/(?:mi nombre es|nombre es|me llamo|soy)\s+([a-zA-ZáéíóúñÁÉÍÓÚÑ]+(?:\s+[a-zA-ZáéíóúñÁÉÍÓÚÑ]+){0,2})/i)?.[1]?.trim();
    const apellido = raw.match(/(?:mi apellido es|apellido es|apellidos son)\s+([a-zA-ZáéíóúñÁÉÍÓÚÑ]+(?:\s+[a-zA-ZáéíóúñÁÉÍÓÚÑ]+){0,2})/i)?.[1]?.trim();
    const cedula = raw.match(/(?:mi cedula es|cedula es|c[eé]dula)\s*([veVE-]?\s*\d[\d.\s-]{4,})/i)?.[1]?.replace(/[^0-9VEve]/g,'') || raw.match(/\d{6,9}/)?.[0];
    if (!nombre && !apellido && !cedula) return null;
    // Si dijo "me llamo Juan Perez" y no dio apellido explícito, divide
    let nom = nombre || '';
    let ape = apellido || '';
    if (nom && !ape) {
      const parts = nom.split(/\s+/).filter(Boolean);
      if (parts.length >= 2) { nom = parts.slice(0, -1).join(' '); ape = parts.slice(-1).join(' '); }
    }
    return { nombre: nom, apellido: ape, cedula: cedula || '' };
  }

  // Resuelve un lugar contra el directorio verificado del PBF (o Overpass).
  // El término solo filtra por marca cuando el usuario dijo un nombre concreto;
  // "farmacia"/"mall" se resuelven por tipo para no perder Farmatodo/CCCT.
  async function resolverLugar(accion: AccionVoz) {
    // Si el usuario citó otra zona, la distancia se mide desde allí; si no,
    // desde el tótem. Nunca medir "Farmatodo en Las Mercedes" desde Chacao.
    const base = getDestination('chacao');
    const lat = accion.lat ?? base?.lat ?? 10.493031;
    const lng = accion.lng ?? base?.lng ?? -66.854536;
    const termino = normalize(accion.payload || '');
    const datos = await fetchPlaces(accion.kind || 'cafe', lat, lng, termino, accion.limit || 12);
    let lugares = datos.places;
    if (accion.kind && !['all', 'place'].includes(accion.kind)) {
      const delTipo = lugares.filter((p) => normalize(p.kind) === normalize(accion.kind || ''));
      if (delTipo.length) lugares = delTipo;
    }
    if (termino) {
      const porNombre = lugares.filter((p) => normalize(`${p.name} ${p.address || ''}`).includes(termino));
      if (porNombre.length) lugares = porNombre;
    }
    return { lugar: lugares[0] as (typeof lugares)[number] | undefined, lugares, source: datos.source };
  }

  // Resuelve cada extremo de una ruta: zona conocida, coordenadas o lugar real
  // del directorio PBF. Así "de San Ignacio a Farmatodo Chacao" no se convierte
  // en "desde donde estás hasta otra zona".
  async function resolverExtremo(ref: string, lang: Lang): Promise<{ ref: string; nombre: string; lugar?: any }> {
    const n = normalize(ref);
    if (!n || n === 'yo' || n === 'aqui' || n === 'here' || n === 'donde estoy') {
      return { ref: 'yo', nombre: lang === 'en' ? 'here, at the totem' : 'donde estás, en el tótem' };
    }
    const d = getDestination(ref) || getDestination(n.replace(/\s+/g, '_')) || findDestination(ref, lang) || findDestination(ref, 'es') || findDestination(ref, 'en');
    if (d) return { ref: d.id, nombre: pick(d.name, lang) };
    if (/^-?\d+(\.\d+)?,\s*-?\d+(\.\d+)?$/.test(ref)) {
      return { ref: ref.replace(/\s/g, ''), nombre: lang === 'en' ? 'indicated location' : 'ubicación indicada' };
    }
    const base = getDestination('chacao');
    const datos = await fetchPlaces('place', base?.lat, base?.lng, ref, 5);
    const p = datos.places[0];
    if (p) return { ref: `${p.lat},${p.lng}`, nombre: p.name, lugar: p };
    return { ref, nombre: ref };
  }

  async function procesar(content: string) {
    // Un cambio de idioma pedido explícitamente manda sobre la detección
    // automática del idioma del texto.
    const previas = detectarAcciones(content, lang);
    const explicito = previas.find((a) => a.type === 'lang')?.payload as Lang | undefined;
    // Una orden de acceso se ejecuta en el idioma que esté puesto: no debe
    // cambiar la interfaz porque contenga palabras compartidas ("como", "ir").
    const ordenAcceso = /(invitad|convidad|guest|registr|criar conta|sign up|sign in|login|iniciar sesion)/.test(normalize(content));
    const detected = explicito || ordenAcceso ? null : detectLangFromText(content, lang);
    if (detected && detected !== lang) onLangChange?.(detected);
    const useLang = explicito || detected || lang;

    const isLock = !!document.querySelector('.lock-screen');
    const nreg = normalize(content);

    // Respuesta a la pregunta de la bienvenida: "¿quieres ver el tutorial?"
    // Solo se escucha en este momento, no dejamos el micro abierto siempre.
    if (esperandoTutorialRef.current && !isLock) {
      const si = /(^|\s)(s[ií]|sim|yes|ya|claro|de acuerdo|vale|ok(ay)?|acepto|empezar|comenzar|ver el tutorial|ver o tutorial|hazlo|dale)(\s|$|[.,!])/i.test(nreg);
      const no = /(^|\s)(no|n[aã]o|nope|ahora no|m[aá]s tarde|despu[eé]s|luego|cancelar|no gracias)(\s|$|[.,!])/i.test(nreg);
      if (si || no) {
        esperandoTutorialRef.current = false;
        try { localStorage.setItem('totem.tutorial.offered', '1'); } catch {}
      }
      if (si) {
        iniciarTutorialTrasRespuestaRef.current = true;
        setEsperandoTutorialUi(false);
        return loc(useLang, 'Perfecto, empezamos el tutorial guiado.', 'Great, let’s start the guided tour.', 'Perfeito, vamos começar o tutorial guiado.');
      }
      if (no) {
        return loc(useLang,
          'Perfecto, lo dejamos para después. Aquí estoy cuando me necesites.',
          'No problem. I am here whenever you need me.',
          'Sem problema. Deixamos para depois; estou aqui quando precisar.');
      }
      // El usuario pidió otra cosa: no insistimos y seguimos con su orden.
      esperandoTutorialRef.current = false;
      setEsperandoTutorialUi(false);
    }

    // Flujo guiado de registro por voz
    if (isLock && regFlowRef.current.active) {
      const rf = regFlowRef.current;
      const cancel = /(cancelar|salir|no quiero|detener|stop)/.test(nreg);
      if (cancel) {
        const revisionAbierta = !!document.querySelector('.lock-modal');
        regFlowRef.current = { active: false, step: 'idle', nombre: '', apellido: '', cedula: '' };
        // Si la revisión con la foto está abierta, "cancelar" debe cerrar esa
        // revisión (no sólo salir del flujo): los chips del dock y la voz
        // comparten exactamente esta misma ruta.
        if (revisionAbierta) {
          document.dispatchEvent(new CustomEvent('totem:lock-action', { detail: { action: 'cancel-create' } }));
          return useLang === 'en' ? 'Okay, I cancelled the confirmation.' : 'Listo, cancelé la confirmación.';
        }
        return useLang === 'en' ? 'Okay, I cancelled the registration.' : 'Listo, cancelé el registro.';
      }

      if (rf.step === 'nombre') {
        const cleaned = content.trim().replace(/^(mi nombre es|nombre es|me llamo|soy|es)\s+/i, '').trim();
        rf.nombre = cleaned.split(/\s+/).slice(0, 3).map(w => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()).join(' ');
        rf.step = 'apellido';
        document.dispatchEvent(new CustomEvent('totem:lock-fill', { detail: { nombre: rf.nombre } }));
        return useLang === 'en' ? `Got it, ${rf.nombre}. What is your last name?` : `Perfecto, ${rf.nombre}. ¿Cuál es tu apellido?`;
      }
      if (rf.step === 'apellido') {
        const cleaned = content.trim().replace(/^(mi apellido es|apellido es|apellidos son|es)\s+/i, '').trim();
        rf.apellido = cleaned.split(/\s+/).slice(0, 3).map(w => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()).join(' ');
        rf.step = 'cedula';
        document.dispatchEvent(new CustomEvent('totem:lock-fill', { detail: { nombre: rf.nombre, apellido: rf.apellido } }));
        return useLang === 'en' ? `Thanks. Now tell me your ID number, digits only.` : `Gracias. Ahora dime tu número de cédula, solo los números.`;
      }
      if (rf.step === 'cedula') {
        const digits = content.replace(/[^0-9]/g, '');
        if (digits.length < 6) return useLang === 'en' ? 'I need a valid ID number. Please say the digits again.' : 'Necesito una cédula válida. Dime los números otra vez, por favor.';
        rf.cedula = digits;
        rf.step = 'rostro';
        document.dispatchEvent(new CustomEvent('totem:lock-fill', { detail: { nombre: rf.nombre, apellido: rf.apellido, cedula: rf.cedula } }));
        document.dispatchEvent(new CustomEvent('totem:lock-action', { detail: { action: 'capture-face' } }));
        return useLang === 'en'
          ? `All set, ${rf.nombre} ${rf.apellido}, ID ${rf.cedula}. I'm starting the camera now. Please look at the camera to register your face. When you're ready, tell me "I'm ready" and I'll press Create account.`
          : `Listo, ${rf.nombre} ${rf.apellido}, cédula ${rf.cedula}. Ya estoy iniciando la cámara. Colócate frente a la cámara para registrar tu rostro. Cuando estés listo, dime "estoy listo" y yo le doy a Crear cuenta.`;
      }
      if (rf.step === 'rostro') {
        const listo = /(listo|ya estoy listo|ya estoy lista|estoy listo|estoy lista|lista|done|ready)/.test(nreg);
        const confirma = /(confirmar|confirma|confirm|crea la cuenta|crear cuenta|dale|hazlo|create account)/.test(nreg);
        const revisionAbierta = !!document.querySelector('.lock-modal');
        if (listo || (confirma && !revisionAbierta)) {
          // "Estoy listo" abre la revisión con la foto; NO crea la cuenta.
          // El flujo se mantiene activo en 'rostro' para que "confirmar" y
          // "cancelar" (voz o chips del dock) sigan cayendo en esta misma
          // rama; los botones táctiles de la revisión lo cierran por evento.
          document.dispatchEvent(new CustomEvent('totem:lock-action', { detail: { action: 'show-confirm' } }));
          regFlowRef.current = { active: true, step: 'rostro', nombre: rf.nombre, apellido: rf.apellido, cedula: rf.cedula };
          return useLang === 'en'
            ? 'Great. I opened the confirmation window with your photo. Say "confirm" or press Confirm to create your account.'
            : 'Perfecto, abrí la ventana de confirmación con tu foto. Di "confirmar" o pulsa Confirmar para crear tu cuenta.';
        }
        if (confirma && revisionAbierta) {
          document.dispatchEvent(new CustomEvent('totem:lock-action', { detail: { action: 'confirm-create' } }));
          regFlowRef.current = { active: false, step: 'idle', nombre: '', apellido: '', cedula: '' };
          return useLang === 'en' ? 'Confirming account creation now.' : 'Confirmando la creación de tu cuenta ahora.';
        }
        if (/(cancelar|cancel)/.test(nreg)) {
          document.dispatchEvent(new CustomEvent('totem:lock-action', { detail: { action: 'cancel-create' } }));
          regFlowRef.current = { active: false, step: 'idle', nombre: '', apellido: '', cedula: '' };
          return useLang === 'en' ? 'Okay, I cancelled the confirmation.' : 'Listo, cancelé la confirmación.';
        }
        return useLang === 'en' ? 'The camera is showing your face. When you are ready, say "ready" and I will open the confirmation.' : 'Ya puedes verte en la cámara. Cuando estés listo, dime "listo" y abro la confirmación.';
      }
    }

    // Confirmación táctil/manual: la revisión puede estar abierta sin flujo de voz activo.
    if (isLock && document.querySelector('.lock-modal')) {
      const confirma = /(confirmar|confirma|confirm|crea la cuenta|crear cuenta|dale|hazlo|create account)/.test(nreg);
      const cancela = /(cancelar|cancel)/.test(nreg);
      if (confirma) {
        document.dispatchEvent(new CustomEvent('totem:lock-action', { detail: { action: 'confirm-create' } }));
        return useLang === 'en' ? 'Confirming account creation now.' : 'Confirmando la creación de tu cuenta ahora.';
      }
      if (cancela) {
        document.dispatchEvent(new CustomEvent('totem:lock-action', { detail: { action: 'cancel-create' } }));
        return useLang === 'en' ? 'Okay, I cancelled the confirmation.' : 'Listo, cancelé la confirmación.';
      }
    }

    // Iniciar flujo guiado si pide crear cuenta en lock
    if (isLock && /(crear cuenta|registrarme|registrar|quiero registrarme|crear mi cuenta|sign up|register|abrir cuenta|una cuenta|cuenta nueva|ayudame con.*cuenta|ayúdame con.*cuenta)/.test(nreg)) {
      document.dispatchEvent(new CustomEvent('totem:lock-action', { detail: { action: 'register' } }));
      regFlowRef.current = { active: true, step: 'nombre', nombre: '', apellido: '', cedula: '' };
      return useLang === 'en'
        ? "Sure, let's create your account. What is your first name?"
        : 'Claro, vamos a crear tu cuenta. ¿Cuál es tu nombre?';
    }

    const reg = parseRegistro(content);
    if (reg && (reg.nombre || reg.apellido || reg.cedula)) {
      document.dispatchEvent(new CustomEvent('totem:lock-fill', { detail: reg }));
      const parts = [] as string[];
      if (reg.nombre) parts.push(`nombre ${reg.nombre}`);
      if (reg.apellido) parts.push(`apellido ${reg.apellido}`);
      if (reg.cedula) parts.push(`cédula ${reg.cedula}`);
      const missing = [];
      if (!reg.nombre) missing.push(useLang === 'en' ? 'first name' : 'nombre');
      if (!reg.apellido) missing.push(useLang === 'en' ? 'last name' : 'apellido');
      if (!reg.cedula) missing.push(useLang === 'en' ? 'ID number' : 'cédula');
      if (missing.length === 0) {
        regFlowRef.current = { active: true, step: 'rostro', nombre: reg.nombre, apellido: reg.apellido, cedula: reg.cedula };
        return useLang === 'en'
          ? `I got your ${parts.join(', ')}. I filled the form. Now please stand in front of the camera to register your face.`
          : `Listo, tomé ${parts.join(', ')}. Ya lo coloqué en el formulario. Ahora colócate frente a la cámara para registrar tu rostro.`;
      }
      return useLang === 'en'
        ? `I got your ${parts.join(', ')}. I still need your ${missing.join(', ')}.`
        : `Listo, tomé ${parts.join(', ')}. Me falta tu ${missing.join(', ')}.`;
    }
    // Los cambios de idioma se ejecutan en detectarAcciones para poder
    // combinarlos con otras instrucciones en la misma frase.
    const nlang = normalize(content);
    if (/^(que idiomas|qu[eé] idiomas|what languages)$/.test(nlang)) {
      return useLang === 'en'
        ? 'Available languages: Spanish, English, Portuguese, Chinese, Russian, Farsi and Turkish. Tell me which one you want.'
        : 'Idiomas disponibles: español, inglés, portugués, chino, ruso, persa y turco. Dime cuál quieres.';
    }

    const isLocked = !!document.querySelector('.lock-screen');

    // Traza una ruta a una zona conocida o a un punto verificado del directorio
    // OSM. Lo usan «dime cómo llegar» y las respuestas de sentido común
    // («¿y a pie?», «¿cuánto tarda?»). Mantiene los textos que validan los e2e.
    const ejecutarRuta = async (accion: AccionVoz, contenido: string): Promise<string> => {
      routeFlowRef.current = { active: false };
      setPreguntaModo(false);
      const modo = (accion.mode === 'walk' || accion.mode === 'drive') ? accion.mode : 'bus';
      const hasta = await resolverExtremo(accion.hastaRef || accion.payload!, useLang);
      if (accion.destinoNombre) hasta.nombre = accion.destinoNombre;
      const desde = accion.desdeRef
        ? await resolverExtremo(accion.desdeRef, useLang)
        : { ref: 'yo', nombre: useLang === 'en' ? 'here, at the totem' : 'donde estás, en el tótem' };
      let ruta = await fetchRoute(hasta.ref, modo, desde.ref, true);
      let destinoRef = hasta.ref;
      // El backend llama "Ubicación indicada" a un par de coordenadas;
      // si resolvimos el nombre desde el directorio PBF, prevalece él.
      const nombreHasta = !/ubicaci[oó]n indicada|indicated location/i.test(hasta.nombre) ? hasta.nombre : undefined;
      let hastaTxt = nombreHasta || ruta?.hasta_nombre || hasta.nombre;
      // Si el punto exacto del directorio no tiene camino vial, enrutamos
      // hasta la zona verificada más cercana y dejamos el lugar marcado.
      if (!ruta && /^-?\d+(\.\d+)?,/.test(hasta.ref)) {
        const [lat, lng] = hasta.ref.split(',').map(Number);
        const zona = closestDestination(lat, lng);
        if (zona) {
          destinoRef = zona.id;
          ruta = await fetchRoute(zona.id, modo, desde.ref);
          hastaTxt = `${hasta.nombre} (${pick(zona.name, useLang)})`;
        }
      }
      // La vista de destino sólo conoce zonas verificadas: aunque el cálculo
      // use coordenadas exactas, mostramos la zona verificada más cercana.
      let vistaRef = destinoRef;
      if (/^-?\d+(\.\d+)?,/.test(hasta.ref)) {
        const [lat, lng] = hasta.ref.split(',').map(Number);
        vistaRef = closestDestination(lat, lng)?.id || destinoRef;
      }
      dispatchAction({ type: 'destination', payload: vistaRef, mode: modo, desde: desde.ref });
      // El punto real del directorio queda marcado aunque la ruta vial se
      // trace hasta la zona verificada más cercana. No abrimos el modal:
      // el usuario pidió ver la ruta, no una ventana que la tape.
      const lugarMarcar = hasta.lugar || accion.lugar;
      if (lugarMarcar && /^-?\d+(\.\d+)?,/.test(hasta.ref)) {
        const [plat, plng] = hasta.ref.split(',').map(Number);
        dispatchAction({
          type: 'place', payload: hasta.nombre, name: hasta.nombre, kind: lugarMarcar.kind,
          address: lugarMarcar.address, lat: plat, lng: plng, image: lugarMarcar.image,
          maps_url: lugarMarcar.maps_url, link: lugarMarcar.link, mode: modo,
          desde: desde.ref, noModal: true,
        });
      }
      const nombreDesde = !/ubicaci[oó]n indicada|indicated location/i.test(desde.nombre) ? desde.nombre : undefined;
      const desdeTxt = nombreDesde || ruta?.desde_nombre || desde.nombre;
      const med = ruta ? `${hablarDistancia(ruta.distancia_m, useLang)}, ${hablarDuracion(ruta.duracion_min, useLang)}` : '';
      const vias = ruta?.calles?.length ? loc7({
        es: ` Pasa por ${ruta.calles.slice(0, 2).join(' y ')}.`,
        en: ` It goes along ${ruta.calles.slice(0, 2).join(' and ')}.`,
        pt: ` Passa por ${ruta.calles.slice(0, 2).join(' e ')}.`,
        zh: ` 途经${ruta.calles.slice(0, 2).join('、')}。`, ru: ` Проходит по ${ruta.calles.slice(0, 2).join(', ')}.`,
        fa: ` از ${ruta.calles.slice(0, 2).join(' و ')} میگذرد.`, tr: `${ruta.calles.slice(0, 2).join(' ve ')} üzerinden geçer.`,
      }, useLang) : '';
      const opciones = hablarAlternativas(ruta?.alternativas, useLang);
      const como = modo === 'walk' ? (useLang === 'en' ? 'on foot' : 'a pie') : modo === 'drive' ? (useLang === 'en' ? 'by car' : 'en carro') : (useLang === 'en' ? 'by bus' : 'en bus');
      const extra = /(yummy|ridery|uber|taxi|mototaxi)/.test(normalize(contenido))
        ? (useLang === 'en' ? ' Yummy/Ridery shows the fare in the app; agree the price with taxis and mototaxis first.' : ' En Yummy/Ridery el precio sale en la app; con taxi o mototaxi acuerda la tarifa antes.')
        : '';
      const respRuta = ruta
        ? (useLang === 'en'
          ? `Route from ${desdeTxt} to ${hastaTxt} ${como}: ${med}. I marked origin and destination on the map.${vias}${opciones}${extra}`
          : `Ruta desde ${desdeTxt} hasta ${hastaTxt} ${como}: ${med}. Marqué el origen y el destino en el mapa.${vias}${opciones}${extra}`)
        : (useLang === 'en'
          ? `I marked ${hastaTxt}, but there is no verified road route from ${desdeTxt}.`
          : `Marqué ${hastaTxt}, pero no hay una ruta vial verificada desde ${desdeTxt}.`);
      window.setTimeout(() => setMinimized(true), 350);
      return respRuta;
    };

    // Intenciones compuestas: ejecutar TODAS las instrucciones reconocidas en
    // la frase (ruta + medio + lugares + controles de la interfaz + inicio).
    const acciones = detectarAcciones(content, useLang);
    let bloqueoYaEjecutado = false; // evita entrar dos veces si la frase ya disparó la acción
    if (acciones.length) {
      logDebug({ method: 'CHAT', url: 'chat:intenciones', ok: true, body: `"${content}" => ${acciones.map(a => `${a.type}:${a.payload || ''}`).join(' | ')}` });
      const respuestas: string[] = [];
      for (const accion of acciones) {
        switch (accion.type) {
          case 'lang': {
            const code = accion.payload as Lang;
            onLangChange?.(code);
            const nombre = nombreIdioma(code, code);
            respuestas.push(`[LANG:${code}]` + loc(code,
              `Listo, cambiando a ${nombre}.`,
              `Okay, switching to ${nombre}.`,
              `Certo, mudando para ${nombre}.`));
            break;
          }
          case 'home': {
            if (isLocked) respuestas.push(useLang === 'en' ? 'First enter the totem: say enter as guest or sign in.' : 'Primero entra al tótem: di entrar como invitado o inicia sesión.');
            else { dispatchAction({ type: 'home' }); respuestas.push(useLang === 'en' ? 'Going back to the main screen.' : 'Listo, te devuelvo a la pantalla principal.'); }
            break;
          }
          case 'place': {
            const mas = /(mas|más|todo|todos|all|more|muchos)/.test(normalize(content));
            const soloEstos = !!accion.soloEstos || (!!accion.topN);
            const topN = Math.max(1, Math.min(10, Number(accion.topN) || (soloEstos ? 5 : 0)));
            accion.limit = topN ? Math.max(topN, 8) : (mas ? 24 : 12);
            const { lugar, lugares } = await resolverLugar(accion);
            ultimosLugaresRef.current = lugares;
            if (lugar) ultimoLugarRef.current = { lat: lugar.lat, lng: lugar.lng, nombre: lugar.name, kind: lugar.kind, address: lugar.address };
            if (!lugar) {
              const d = getDestination('chacao');
              dispatchAction({ type: 'destination', payload: d?.id || 'chacao' });
              respuestas.push(useLang === 'en'
                ? 'I could not confirm an exact nearby point, so I opened the verified Chacao area on the map.'
                : 'No pude confirmar un punto exacto, así que abrí el área verificada de Chacao en el mapa.');
              break;
            }
            const lugaresMostrar = (topN ? lugares.slice(0, topN) : lugares.slice(0, accion.limit)) as any[];
            dispatchAction({
              type: 'place', payload: lugar.name, name: lugar.name, kind: lugar.kind,
              address: lugar.address, lat: lugar.lat, lng: lugar.lng,
              image: lugar.image, maps_url: lugar.maps_url, link: lugar.link,
              mode: accion.mode, lugares: lugaresMostrar, limit: lugaresMostrar.length,
              soloEstos, noModal: accion.noModal || soloEstos,
            });
            const dist = lugar.distance_m ? ` a ${Math.round(lugar.distance_m)} m` : '';
            const direccion = lugar.address ? `, ${lugar.address}` : '';
            const nombres = lugaresMostrar.slice(0, Math.min(5, lugaresMostrar.length)).map((p: any, i: number) => topN ? `${i + 1}. ${p.name}` : p.name).join(', ');
            const restantes = Math.max(0, lugares.length - lugaresMostrar.length);
            const otros = !topN && restantes > 0 ? loc7({
              es: restantes === 1 ? ' y 1 lugar verificado más' : ` y ${restantes} lugares verificados más`,
              en: restantes === 1 ? ' and 1 more verified place' : ` and ${restantes} more verified places`,
              pt: restantes === 1 ? ' e 1 lugar verificado a mais' : ` e ${restantes} lugares verificados a mais`,
              zh: ` 以及另外${restantes}个核实的地点`,
              ru: restantes === 1 ? ' и ещё 1 проверенное место' : ` и ещё ${restantes} проверенных мест`,
              fa: ` و ${restantes} مکان تأییدشدهٔ دیگر`,
              tr: ` ve ${restantes} doğrulanmış yer daha`,
            }, useLang) : '';
            const enZona = accion.zona ? (useLang === 'en' ? ` in ${accion.zona}` : ` en ${accion.zona}`) : '';
            const avisoZona = accion.zonaNoVerificada ? loc7({
              es: ` No tengo datos verificados en ${accion.zonaNoVerificada}; estos son los puntos reales más cercanos al tótem.`,
              en: ` I have no verified data in ${accion.zonaNoVerificada}; these are the closest real points to the totem.`,
              pt: ` Não tenho dados verificados em ${accion.zonaNoVerificada}; estes são os pontos reais mais próximos do tótemo.`,
              zh: ` 我在${accion.zonaNoVerificada}没有核实的数据；这些是离服务亭最近的真实地点。`,
              ru: ` У меня нет проверенных данных о ${accion.zonaNoVerificada}; это ближайшие реальные точки к терминалу.`,
              fa: ` در ${accion.zonaNoVerificada} داده تأییدشده\u200bای ندارم؛ این نزدیک\u200bترین نقاط واقعی به کیوسک است.`,
              tr: ` ${accion.zonaNoVerificada} için doğrulanmış verim yok; bunlar toteme en yakın gerçek noktalar.`,
            }, useLang) : '';
            // Los textos es/en/pt se mantienen idénticos: los e2e los buscan.
            if (topN) {
              respuestas.push(loc7({
                es: `Top ${lugaresMostrar.length}${enZona}: ${nombres}. Marqué solo esos en el mapa para que no se amontonen.${avisoZona}`,
                en: `Top ${lugaresMostrar.length}${enZona}: ${nombres}. I marked only those on the map to avoid clutter.${avisoZona}`,
                pt: `Top ${lugaresMostrar.length}${enZona}: ${nombres}. Marquei só esses no mapa para não amontoar.${avisoZona}`,
                zh: `前${lugaresMostrar.length}个${enZona}：${nombres}。我只在地图上标出这些，避免拥挤。${avisoZona}`,
                ru: `Топ ${lugaresMostrar.length}${enZona}: ${nombres}. Отметила только их на карте, чтобы не перегружать.${avisoZona}`,
                fa: `${lugaresMostrar.length} مورد برتر${enZona}: ${nombres}. فقط همین‌ها را روی نقشه نشان دادم تا شلوغ نشود.${avisoZona}`,
                tr: `İlk ${lugaresMostrar.length}${enZona}: ${nombres}. Kalabalık olmasın diye haritada sadece bunları işaretledim.${avisoZona}`,
              }, useLang));
            } else {
              respuestas.push(loc7({
                es: `Encontré ${lugar.name}${direccion}${dist}${enZona}: ${nombres}${otros}. Marqué todos en el mapa; toca un punto amarillo para ver su foto y los detalles.${avisoZona}`,
                en: `I found ${lugar.name}${direccion}${dist}${enZona}: ${nombres}${otros}. I marked them all on the map; tap a yellow pin to see its photo and details.${avisoZona}`,
                pt: `Encontrei ${lugar.name}${direccion}${dist}${enZona}: ${nombres}${otros}. Marquei todos no mapa; toque um ponto amarelo para ver a foto e os detalhes.${avisoZona}`,
                zh: `找到${lugar.name}${direccion}${dist}${enZona}：${nombres}${otros}。我已在地图上标出全部；点黄色标记可看照片和详情。${avisoZona}`,
                ru: `Нашла ${lugar.name}${direccion}${dist}${enZona}: ${nombres}${otros}. Я отметила все на карте; нажмите жёлтую метку, чтобы увидеть фото и детали.${avisoZona}`,
                fa: `پیدا کردم ${lugar.name}${direccion}${dist}${enZona}: ${nombres}${otros}. همه را روی نقشه علامت زدم؛ برای عکس و جزئیات روی علامت زرد بزنید.${avisoZona}`,
                tr: `${lugar.name}${direccion}${dist}${enZona} bulundu: ${nombres}${otros}. Tümünü haritada işaretledim; fotoğraf ve ayrıntılar için sarı işarete dokunun.${avisoZona}`,
              }, useLang));
            }
            // «Búscalo y dime cómo llegar»: marcamos el lugar y trazamos la ruta
            // en el mismo turno. Si no dio medio, hacemos la de bus (por defecto)
            // y preguntamos si prefiere carro, a pie o bus con botones rápidos.
            if (accion.conRuta) {
              const ref = `${lugar.lat},${lugar.lng}`;
              respuestas.push(await ejecutarRuta({
                type: 'route', payload: lugar.name, hastaRef: ref, destinoNombre: lugar.name,
                desdeRef: accion.desdeRef, mode: accion.mode, lugar,
              }, content));
              if (!accion.mode) {
                routeFlowRef.current = { active: true, hastaRef: ref, hastaNombre: lugar.name, desdeRef: accion.desdeRef, lugar };
                respuestas.push(preguntarModo(loc7({
                  es: ' ¿Quieres ir en carro o a pie? También puedo darte la ruta en bus o metro. Di «en carro», «a pie» o «en bus», o toca una opción.',
                  en: ' Do you want to go by car or on foot? I can also give you the bus or metro route. Say "by car", "on foot" or "by bus", or tap an option.',
                  pt: ' Quer ir de carro ou a pé? Também posso dar a rota de ônibus ou metrô. Diga «de carro», «a pé» ou «de ônibus», ou toque uma opção.',
                  zh: ' 你想开车还是步行？我也可以给你公交或地铁路线。说「开车」「步行」或「公交」，或点选项。',
                  ru: ' Хотите на машине или пешком? Могу также дать маршрут на автобусе или метро. Скажите «на машине», «пешком» или «на автобусе».',
                  fa: ' میخواهید با ماشین یا پیاده بروید؟ مسیر اتوبوس یا مترو هم هست. بگویید «با ماشین»، «پیاده» یا «با اتوبوس».',
                  tr: ' Arabayla mı yoksa yürüyerek mi gitmek istersiniz? Otobüs veya metro rotasını da verebilirim. «Arabayla», «yürüyerek» veya «otobüsle» deyin.',
                }, useLang)));
              }
            }
            break;
          }
          case 'route':
            respuestas.push(await ejecutarRuta(accion, content));
            break;
          case 'transport':
            dispatchAction({ type: 'transport', payload: accion.payload });
            respuestas.push(useLang === 'en' ? `Opening ${accion.payload} information.` : `Abriendo información de ${accion.payload}.`);
            break;
          case 'event-route': {
            const evId = accion.eventId || accion.payload;
            const ev = (EVENTS_DATA as readonly any[]).find((e) => e.id === evId);
            const evName = eventoTextoParaVoz(accion.name || (ev ? (pick(ev.title, useLang) || ev.title?.es) : 'evento'), useLang);
            const evVenue = ev ? eventoTextoParaVoz(pick(ev.venue, useLang) || ev.venue?.es || '', useLang) : '';
            const evDate = ev ? eventoTextoParaVoz(pick(ev.date, useLang) || ev.date?.es || '', useLang) : '';
            const evDest = accion.eventDestId || ev?.destId || accion.payload;
            const modeEv = (accion.mode as any) || 'bus';
            const desdeEv = accion.desde || accion.desdeRef || 'yo';
            dispatchAction({ type: 'event-route', payload: evId, eventId: evId, eventDestId: evDest, mode: modeEv, desde: desdeEv, name: evName });
            const origenEv = getDestination(desdeEv && desdeEv !== 'yo' ? desdeEv : 'plaza_venezuela') || getDestination('plaza_venezuela');
            const coordsEv = ev ? coordsEvento(ev) : null;
            const distEvM = (origenEv && coordsEv) ? distMetros(Number(origenEv.lat), Number(origenEv.lng), coordsEv.lat, coordsEv.lng) : NaN;
            const distTxt = Number.isFinite(distEvM) ? hablarDistancia(distEvM, useLang) : '';
            const cuando = evDate ? ` ${loc7({ es: `(${evDate})`, en: `(${evDate})`, pt: `(${evDate})`, zh: `（${evDate}）`, ru: `(${evDate})`, fa: `(${evDate})`, tr: `(${evDate})` }, useLang)}` : '';
            const donde = evVenue ? loc7({ es: ` en ${evVenue}`, en: ` at ${evVenue}`, pt: ` em ${evVenue}`, zh: `，地点：${evVenue}`, ru: `, место: ${evVenue}`, fa: ` در ${evVenue}`, tr: `, ${evVenue}` }, useLang) : '';
            const distInfo = distTxt ? loc7({ es: ` Está a unos ${distTxt} desde el tótem.`, en: ` It's about ${distTxt} from the totem.`, pt: ` Fica a cerca de ${distTxt} do totem.`, zh: ` 距离服务亭约 ${distTxt}。`, ru: ` Это примерно ${distTxt} от терминала.`, fa: ` حدود ${distTxt} با کیوسک فاصله دارد.`, tr: ` Totemden yaklaşık ${distTxt} uzaklıkta.` }, useLang) : '';
            respuestas.push(loc7({
              es: `Te muestro cómo llegar a ${evName}${donde}${cuando}.${distInfo} Ya lo marqué en el mapa y tracé la ruta en ${modeEv === 'walk' ? 'a pie' : modeEv === 'drive' ? 'carro' : 'bus'}.`,
              en: `I’m showing you how to get to ${evName}${donde}${cuando}.${distInfo} I marked it on the map and traced the ${modeEv === 'walk' ? 'walking' : modeEv === 'drive' ? 'driving' : 'bus'} route.`,
              pt: `Estou mostrando como chegar a ${evName}${donde}${cuando}.${distInfo} Já marquei no mapa e tracei a rota de ${modeEv === 'walk' ? 'a pé' : modeEv === 'drive' ? 'carro' : 'ônibus'}.`,
              zh: `我正在显示如何前往${evName}${donde}${cuando}。${distInfo}我已在地图上标出并规划${modeEv === 'walk' ? '步行' : modeEv === 'drive' ? '驾车' : '公交'}路线。`,
              ru: `Показываю, как добраться до ${evName}${donde}${cuando}.${distInfo} Отметила на карте и построила маршрут ${modeEv === 'walk' ? 'пешком' : modeEv === 'drive' ? 'на машине' : 'на автобусе'}.`,
              fa: `مسیر رسیدن به ${evName}${donde}${cuando} را نشان میدهم.${distInfo} روی نقشه علامت زدم و مسیر ${modeEv === 'walk' ? 'پیاده' : modeEv === 'drive' ? 'با ماشین' : 'با اتوبوس'} را رسم کردم.`,
              tr: `${evName}${donde}${cuando} etkinliğine nasıl gideceğini gösteriyorum.${distInfo} Haritada işaretledim ve ${modeEv === 'walk' ? 'yürüyerek' : modeEv === 'drive' ? 'arabayla' : 'otobüsle'} rotayı çizdim.`,
            }, useLang));
            break;
          }
          case 'events': {
            dispatchAction({ type: 'events' });
            const listaEventos = resumenEventosParaVoz(useLang);
            respuestas.push(loc7({
              es: `Estos son los eventos disponibles: ${listaEventos}. Los marqué en el mapa con puntos rosas.`,
              en: `Here are the available events: ${listaEventos}. I marked them on the map with pink pins.`,
              pt: `Estes são os eventos disponíveis: ${listaEventos}. Marquei no mapa com pontos rosa.`,
              zh: `以下是可参加的活动：${listaEventos}。我已在地图上用粉色标记标出。`,
              ru: `Вот доступные события: ${listaEventos}. Я отметил их на карте розовыми метками.`,
              fa: `این رویدادهای موجود هستند: ${listaEventos}. آنها را با نشانگرهای صورتی روی نقشه مشخص کردم.`,
              tr: `İşte mevcut etkinlikler: ${listaEventos}. Haritada pembe işaretlerle gösterdim.`,
            }, useLang));
            break;
          }
          case 'ads':
            dispatchAction({ type: 'ads' });
            respuestas.push(useLang === 'en' ? 'Opening promotions.' : 'Abriendo las promociones.');
            break;
          case 'network':
            dispatchAction({ type: 'network' });
            respuestas.push(useLang === 'en' ? 'Opening the totem network map.' : 'Abriendo la red de tótems.');
            break;
          case 'show-map':
            dispatchAction({ type: 'show-map' });
            respuestas.push(loc7({
              es: 'Te muestro el mapa.',
              en: 'Showing you the map.',
              pt: 'Mostrando o mapa.',
              zh: '正在显示地图。',
              ru: 'Показываю карту.',
              fa: 'نقشه را نشان میدهم.',
              tr: 'Haritayı gösteriyorum.',
            }, useLang));
            break;
          case 'scroll': {
            const main = document.querySelector<HTMLElement>('#mainContentArea, .totem-scroll');
            if (accion.payload === 'top') main?.scrollTo({ top: 0, behavior: 'smooth' });
            else main?.scrollBy({ top: Math.round((main.clientHeight || 480) * 0.7), behavior: 'smooth' });
            respuestas.push(accion.payload === 'top'
              ? loc7({
                es: 'Subiendo al inicio de la página.', en: 'Scrolling to the top.', pt: 'Voltando ao topo da página.',
                zh: '滚动到页面顶部。', ru: 'Прокручиваю вверх.', fa: 'به بالای صفحه میروم.', tr: 'Sayfanın üstüne gidiyorum.',
              }, useLang)
              : loc7({
                es: 'Bajando la página.', en: 'Scrolling down.', pt: 'Descendo a página.',
                zh: '向下滚动页面。', ru: 'Прокручиваю вниз.', fa: 'صفحه را پایین میبرم.', tr: 'Sayfayı aşağı kaydırıyorum.',
              }, useLang));
            break;
          }
          case 'close-modal':
            dispatchAction({ type: 'close-modal' });
            respuestas.push(useLang === 'en' ? 'Closing the window.' : 'Cerrando la ventana.');
            break;
          case 'theme':
            dispatchAction({ type: 'theme', payload: accion.payload, id: accion.id });
            respuestas.push(accion.id ? respuestaDelCatalogo(accion, useLang)
              : (useLang === 'en' ? `Switching to ${accion.payload} mode.` : `Cambiando al modo ${accion.payload === 'night' ? 'noche' : 'día'}.`));
            break;
          case 'a11y': {
            const patch: any = {};
            let que = '';
            switch (accion.payload) {
              case 'altoContraste': patch.altoContraste = true; que = useLang === 'en' ? 'high contrast' : 'contraste alto'; break;
              case 'textoGrande': patch.escalaTexto = 1.5; patch.fuenteLegible = true; que = useLang === 'en' ? 'larger text' : 'texto grande'; break;
              case 'textoNormal': patch.escalaTexto = 1; patch.fuenteLegible = false; que = useLang === 'en' ? 'normal text' : 'texto normal'; break;
              case 'menosMovimiento': patch.menosMovimiento = true; que = useLang === 'en' ? 'reduced motion' : 'menos movimiento'; break;
              case 'subtitulos': patch.lenguaSenas = true; patch.alertasVisuales = true; que = useLang === 'en' ? 'captions' : 'subtítulos'; break;
              case 'narracion': patch.narracion = true; que = useLang === 'en' ? 'narration' : 'narración'; break;
              case 'modoSimplificado': patch.modoSimplificado = true; que = useLang === 'en' ? 'simplified mode' : 'modo simplificado'; break;
              case 'silencio': patch.sonido = false; que = useLang === 'en' ? 'sound off' : 'sonido apagado'; break;
              case 'sonido': patch.sonido = true; que = useLang === 'en' ? 'sound on' : 'sonido encendido'; break;
              default: que = useLang === 'en' ? 'accessibility' : 'accesibilidad';
            }
            onA11yChange?.(patch);
            respuestas.push(useLang === 'en' ? `Done: ${que} enabled.` : `Listo: ${que}.`);
            break;
          }
          case 'click': {
            dispatchAction({ type: 'click', payload: accion.selector, selector: accion.selector });
            // Los controles de zoom son del catálogo: responder con su texto
            // localizado en vez del genérico «abriendo ese control».
            const catalogoZoom = accion.selector?.includes('Acercar') ? 'map-zoom-in'
              : accion.selector?.includes('Alejar') ? 'map-zoom-out'
              : accion.selector?.includes('Restablecer') ? 'map-reset' : undefined;
            respuestas.push(catalogoZoom ? respuestaDelCatalogo({ ...accion, id: catalogoZoom, hablarLang: accion.hablarLang || idiomaDeFraseCatalogo(content) }, useLang)
              : (useLang === 'en'
                ? (accion.selector?.includes('a11y') ? 'Opening the accessibility panel.' : 'Opening that control.')
                : (accion.selector?.includes('a11y') ? 'Abriendo el panel de accesibilidad.' : 'Abriendo ese control.')));
            break;
          }
          case 'ui-action':
            // Sólo acciones del catálogo: App comprueba que el objetivo exista
            // en pantalla antes de desplazarse, resaltarlo o pulsarlo.
            dispatchAction(accion);
            respuestas.push(respuestaDelCatalogo(accion, useLang));
            break;
          case 'security':
            dispatchAction({ type: 'security', payload: accion.payload });
            respuestas.push(accion.payload === 'logout'
              ? (useLang === 'en' ? 'Opening the sign-out confirmation.' : 'Abriendo la confirmación para cerrar sesión.')
              : (useLang === 'en' ? 'Opening security settings.' : 'Abriendo la configuración de seguridad.'));
            break;
          case 'menu':
            dispatchAction({ type: 'menu' });
            respuestas.push(useLang === 'en' ? 'Opening the quick tools.' : 'Abriendo las herramientas rápidas.');
            break;
          case 'tutorial':
            iniciarTutorialTrasRespuestaRef.current = accion.topic || accion.payload || true;
            if (accion.topic) {
              const nombres: Record<string, Record<Lang, string>> = {
                accesibilidad: { es: 'accesibilidad', en: 'accessibility', pt: 'acessibilidade', zh: '无障碍', ru: 'доступность', fa: 'دسترسی', tr: 'erişilebilirlik' },
                seguridad: { es: 'seguridad', en: 'security', pt: 'segurança', zh: '安全', ru: 'безопасность', fa: 'امنیت', tr: 'güvenlik' },
                idioma: { es: 'idiomas', en: 'languages', pt: 'idiomas', zh: '语言', ru: 'языки', fa: 'زبانها', tr: 'diller' },
                tema: { es: 'modo día y noche', en: 'day and night mode', pt: 'modo dia e noite', zh: '昼夜模式', ru: 'дневной и ночной режим', fa: 'حالت روز و شب', tr: 'gündüz ve gece modu' },
                destinos: { es: 'destinos', en: 'destinations', pt: 'destinos', zh: '目的地', ru: 'направления', fa: 'مقصدها', tr: 'hedefler' },
                transporte: { es: 'transporte', en: 'transport', pt: 'transporte', zh: '交通', ru: 'транспорт', fa: 'حملونقل', tr: 'ulaşım' },
                eventos: { es: 'eventos', en: 'events', pt: 'eventos', zh: '活动', ru: 'события', fa: 'رویدادها', tr: 'etkinlikler' },
                promociones: { es: 'promociones', en: 'promotions', pt: 'promoções', zh: '促销', ru: 'акции', fa: 'پیشنهادها', tr: 'promosyonlar' },
                laura: { es: 'mí, Laura', en: 'me, Laura', pt: 'mim, Laura', zh: '我，Laura', ru: 'меня, Лауру', fa: 'من، لورا', tr: 'beni, Laura' },
                herramientas: { es: 'las herramientas rápidas', en: 'the quick tools', pt: 'as ferramentas rápidas', zh: '快捷工具', ru: 'быстрые инструменты', fa: 'ابزارهای سریع', tr: 'hızlı araçlar' },
                mapa: { es: 'el mapa', en: 'the map', pt: 'o mapa', zh: '地图', ru: 'карту', fa: 'نقشه', tr: 'haritayı' },
              };
              const nom = nombres[accion.topic]?.[useLang] || accion.topic;
              respuestas.push(loc7({
                es: `Claro, te muestro ${nom}.`, en: `Sure, I'll show you ${nom}.`,
                pt: `Claro, vou te mostrar ${nom}.`, zh: `好的，我来给你看${nom}。`,
                ru: `Конечно, покажу ${nom}.`, fa: `البته، ${nom} را نشان میدهم.`, tr: `Tabii, ${nom} göstereyim.`,
              }, useLang));
            } else {
              respuestas.push(useLang === 'en' ? 'Starting the guided tour.' : 'Iniciando el tutorial guiado.');
            }
            break;
          case 'debug':
            dispatchAction({ type: 'debug' });
            respuestas.push(useLang === 'en' ? 'Toggling the debug panel.' : 'Alternando el panel de debug.');
            break;
          case 'laura-control':
            document.dispatchEvent(new CustomEvent('totem:laura:control', { detail: { payload: accion.payload } }));
            respuestas.push(useLang === 'en' ? 'Done.' : 'Listo.');
            break;
          case 'lock': {
            if (!isLocked) { respuestas.push(loc(useLang, 'Ya estás dentro del tótem.', 'You are already signed in.', 'Você já está dentro do tótemo.')); break; }
            bloqueoYaEjecutado = true;
            document.dispatchEvent(new CustomEvent('totem:lock-action', { detail: { action: accion.payload } }));
            if (accion.payload === 'register') {
              regFlowRef.current = { active: true, step: 'nombre', nombre: '', apellido: '', cedula: '' };
              respuestas.push(loc(useLang, 'Abriendo la creación de cuenta. ¿Cuál es tu nombre?', 'Opening account creation. What is your first name?', 'Abrindo a criação de conta. Qual é o seu nome?'));
            } else if (accion.payload === 'guest') {
              respuestas.push(loc(useLang, 'Entrando como invitado.', 'Entering as guest.', 'Entrando como convidado.'));
            } else {
              respuestas.push(loc(useLang, 'Abriendo el inicio de sesión.', 'Opening sign in.', 'Abrindo o início de sessão.'));
            }
            break;
          }
        }
      }
      return respuestas.join(' ');
    }

    // Flujo de ruta: desde donde estoy (por defecto) o de un punto a otro.
    const buildRouteReply = async (destId: string, mode: 'walk'|'bus'|'drive', desdeId?: string) => {
      const d = getDestination(destId);
      if (!d) return useLang === 'en' ? 'I could not find that destination.' : 'No encontré ese destino.';
      const desdeDest = desdeId ? getDestination(desdeId) : null;
      const modoRuta = mode === 'walk' ? 'walk' : mode === 'bus' ? 'bus' : 'drive';
      dispatchAction({ type: 'destination', payload: destId, mode: modoRuta, ...(desdeId ? { desde: desdeId } : {}) });
      const ruta = await fetchRoute(destId, modoRuta, desdeId ?? 'yo', true);
      const name = pick(d.name, useLang);
      const desdeTxt = desdeDest
        ? pick(desdeDest.name, useLang)
        : (useLang === 'en' ? 'here, at the totem' : 'donde estás, en el tótem');
      const med = ruta ? `${hablarDistancia(ruta.distancia_m, useLang)}, ${hablarDuracion(ruta.duracion_min, useLang)}` : (d.distance || 'distancia no disponible');
      const opciones = hablarAlternativas(ruta?.alternativas, useLang);
      const walk = pick(d.walkTime, useLang) || '';
      const bus = pick(d.busTime, useLang) || '';
      const transportOpts = useLang === 'en'
        ? `Transport options: Taxi (ask before boarding; confirm fare). Mototaxi (agree price first). Yummy Ride/Ridery (price shown in app). Metro/MetroBus: ${bus}. Walking: ${walk}.`
        : `Opciones de transporte: Taxi (pregunta la tarifa antes de subir). Mototaxi (acuerda el precio antes). Yummy Ride/Ridery (precio en la app). Metro/MetroBus: ${bus}. A pie: ${walk}.`;
      const resp = mode === 'walk'
        ? (useLang === 'en'
          ? `I traced the route from ${desdeTxt} to ${name} on foot: ${med}. I marked it on the map.${opciones} ${transportOpts}`
          : `Te tracé la ruta desde ${desdeTxt} hasta ${name} a pie: ${med}. Ya la marqué en el mapa.${opciones} ${transportOpts}`)
        : mode === 'bus'
          ? (useLang === 'en'
            ? `Route from ${desdeTxt} to ${name} by bus: ${med}. I marked it on the map.${opciones} ${transportOpts}`
            : `Ruta desde ${desdeTxt} hasta ${name} en bus: ${med}. La marqué en el mapa.${opciones} ${transportOpts}`)
          : (useLang === 'en'
            ? `I traced the route from ${desdeTxt} to ${name} by car: ${med}. I marked the road route on the map.${opciones} ${transportOpts}`
            : `Te tracé la ruta desde ${desdeTxt} hasta ${name} en carro: ${med}. Marqué la ruta vial en el mapa.${opciones} ${transportOpts}`);
      window.setTimeout(() => setMinimized(true), 350);
      return resp;
    };

    // "Quiero ir de Chacao a UCV": dos puntos, preguntar medio si no lo dijo.
    const puntosRuta = findDestinations(nlang, useLang);
    if (puntosRuta.length >= 2 && puntosRuta[0].id !== puntosRuta[1].id &&
        /(de |desde |entre |hasta | a |->|ruta)/.test(nlang)) {
      const desdeId = puntosRuta[0].id;
      const destId = puntosRuta[1].id;
      const quiereCarro = /(carro|auto|vehiculo|vehículo|coche|conduc|manejar|drive|driving|car|taxi|yummy|uber|ridery|mototaxi)/.test(nlang);
      const quierePie = /(pie|caminando|caminar|walking|walk|a pata)/.test(nlang);
      if (quiereCarro || quierePie) {
        routeFlowRef.current = { active: false };
        setPreguntaModo(false);
        return await buildRouteReply(destId, quierePie ? 'walk' : 'drive', desdeId);
      }
      routeFlowRef.current = { active: true, destId, desdeId };
      const desdeTxtLocal = pick(getDestination(desdeId)!.name, useLang);
      const destTxtLocal = pick(getDestination(destId)!.name, useLang);
      return preguntarModo(useLang === 'en'
        ? `Do you want to go by car or on foot from ${desdeTxtLocal} to ${destTxtLocal}? Say "car" or "on foot", or tap an option.`
        : `¿Quieres ir en carro o a pie desde ${desdeTxtLocal} hasta ${destTxtLocal}? Di «en carro» o «a pie», o toca una opción.`);
    }

    if (routeFlowRef.current.active && (routeFlowRef.current.destId || routeFlowRef.current.hastaRef)) {
      const pendiente = routeFlowRef.current;
      const wantsCar = /(carro|auto|vehiculo|vehículo|coche|conduc|manejar|drive|driving|car|taxi|yummy|uber|ridery|mototaxi)/.test(nlang);
      const wantsWalk = /(pie|caminando|caminar|walking|walk|a pata)/.test(nlang);
      // «¿y en bus?», «¿y en metro?» son respuestas naturales a la pregunta.
      const wantsBus = /(bus|autobus|autobús|metro|metrobus|transporte publico|transporte público|colectivo|guagua|onibus|ônibus)/.test(nlang);
      const responderPendiente = async (modo: 'walk'|'bus'|'drive') => {
        routeFlowRef.current = { active: false };
        setPreguntaModo(false);
        if (pendiente.hastaRef) {
          return ejecutarRuta({
            type: 'route', payload: pendiente.hastaNombre || pendiente.hastaRef,
            hastaRef: pendiente.hastaRef, destinoNombre: pendiente.hastaNombre,
            desdeRef: pendiente.desdeRef, mode: modo, lugar: pendiente.lugar,
          }, content);
        }
        return buildRouteReply(pendiente.destId!, modo, pendiente.desdeId);
      };
      if (wantsCar || wantsWalk || wantsBus) {
        return responderPendiente(wantsWalk ? 'walk' : wantsBus ? 'bus' : 'drive');
      }
      if (/(cancel|cancela|no importa|olv[ií]dalo)/.test(nlang)) {
        routeFlowRef.current = { active: false };
        setPreguntaModo(false);
        return useLang === 'en' ? 'Okay, I cancelled the route.' : 'Listo, cancelé la ruta.';
      }
      // Sentido común: «¿cuánto tarda?», «¿está lejos?», «¿cómo llego?» después
      // de buscar un lugar se contestan con la ruta en bus, no repitiendo la pregunta.
      if (/(cuanto|tiempo|tarda|tardo|distancia|lejos|como llego|como se llega|ver ruta|mostrar ruta|muéstrame la ruta)/.test(nlang)) {
        return responderPendiente('bus');
      }
      return preguntarModo(useLang === 'en'
        ? 'Do you want to go by car or on foot? I can also give you the bus route. Say "car", "on foot" or "by bus", or tap an option.'
        : '¿Quieres ir en carro o a pie? También puedo darte la ruta en bus. Di «en carro», «a pie» o «en bus», o toca una opción.');
    }

    // Sentido común sobre el último lugar marcado: «¿y cómo llego?», «¿está
    // lejos?», «¿cuál de todos está más cerca?». Sigue usando datos OSM reales.
    if (!acciones.length && !isLocked) {
      const masCercano = /(mas cerca|más cerca|mas cercan|nearest|closest|mais perto|el mas cercano|la mas cercana)/.test(nlang);
      if (masCercano && ultimosLugaresRef.current.length > 1) {
        const candidatos = ultimosLugaresRef.current.filter((p) => Number.isFinite(p?.lat) && Number.isFinite(p?.lng));
        if (candidatos.length) {
          const base = getDestination('chacao');
          const mejor = candidatos.reduce((a, b) => {
            const da = Math.hypot(a.lat - (base?.lat || 0), a.lng - (base?.lng || 0));
            const db = Math.hypot(b.lat - (base?.lat || 0), b.lng - (base?.lng || 0));
            return db < da ? b : a;
          });
          ultimoLugarRef.current = { lat: mejor.lat, lng: mejor.lng, nombre: mejor.name, kind: mejor.kind, address: mejor.address };
          return loc7({
            es: `El más cercano de los que marché es ${mejor.name}${mejor.distance_m ? `, a ${Math.round(mejor.distance_m)} m` : ''}. ¿Quieres que te trace la ruta?`,
            en: `The closest one I marked is ${mejor.name}${mejor.distance_m ? `, ${Math.round(mejor.distance_m)} m away` : ''}. Do you want the route?`,
            pt: `O mais próximo que marquei é ${mejor.name}${mejor.distance_m ? `, a ${Math.round(mejor.distance_m)} m` : ''}. Quer a rota?`,
            zh: `我标出的地点中最近的是${mejor.name}。要我画路线吗？`,
            ru: `Ближайший из отмеченных — ${mejor.name}. Построить маршрут?`,
            fa: `نزدیک\u200bترین موردی که علامت زدم ${mejor.name} است. مسیر را ترسیم کنم؟`,
            tr: `İşaretlediklerim arasında en yakını ${mejor.name}. Rota çizmemi ister misin?`,
          }, useLang);
        }
      }
      const quiereRutaCorta = /(como llego|como se llega|como llegar|como ir|como voy|cuanto tardo|cuanto tarda|cuanto tardaria|cuanto me tomaria|cuanto tomaria|cuanto demora|cuanto se tarda|esta lejos|queda lejos|esta cerca|directions|how do i get|how long|how far|como chegar|quanto demora|quanto tempo|nasil gidilir|nasıl giderim|как добраться|сколько времени|چگونه برسیم|چقدر طول|怎么去|多久能到|多远|ne kadar sürer)/.test(nlang);
      if (quiereRutaCorta && ultimoLugarRef.current) {
        const lugar = ultimoLugarRef.current;
        const modo: 'walk'|'bus'|'drive' = /(pie|caminar|walking|walk)/.test(nlang) ? 'walk'
          : /(carro|auto|conduc|drive|taxi|uber)/.test(nlang) ? 'drive' : 'bus';
        return ejecutarRuta({
          type: 'route', payload: lugar.nombre, hastaRef: `${lugar.lat},${lugar.lng}`,
          destinoNombre: lugar.nombre, mode: modo, lugar,
        }, content);
      }
    }

    if (isLocked) {
      const revisionAbierta = !!document.querySelector('.lock-modal');
      const listo = /(estoy listo|estoy lista|ya estoy listo|ya estoy lista|listo|lista|ready|done|estou pronto|pronto|pronta)/.test(nlang);
      const confirma = /(confirmar|confirma|confirm|crear cuenta ahora|create account now|press confirm|confirmar criação)/.test(nlang);
      if (listo || (confirma && !revisionAbierta)) {
        document.dispatchEvent(new CustomEvent('totem:lock-action', { detail: { action: 'show-confirm' } }));
        return loc(useLang,
          'Abrí la ventana de confirmación con tu foto. Di "confirmar" o pulsa Confirmar para crear tu cuenta.',
          'I opened the confirmation window with your photo. Say "confirm" or press Confirm to create your account.',
          'Abri a janela de confirmação com sua foto. Diga "confirmar" ou toque Confirmar para criar sua conta.');
      }
      if (confirma && revisionAbierta) {
        document.dispatchEvent(new CustomEvent('totem:lock-action', { detail: { action: 'confirm-create' } }));
        return loc(useLang, 'Confirmando la creación de tu cuenta.', 'Confirming account creation.', 'Confirmando a criação da sua conta.');
      }
      // "Cancelar" con la revisión abierta cierra esa revisión (tanto por voz
      // como desde los chips del dock) en lugar de caer en una respuesta libre.
      if (revisionAbierta && /(cancelar|cancel)/.test(nlang)) {
        document.dispatchEvent(new CustomEvent('totem:lock-action', { detail: { action: 'cancel-create' } }));
        return loc(useLang, 'Listo, cancelé la confirmación.', 'Okay, I cancelled the confirmation.', 'Listo, cancelei a confirmação.');
      }
      if (!bloqueoYaEjecutado && /(invitad|guest|convidad|modo invitado|entrar sin cuenta|entrar sem conta|sin registr|sem registr)/.test(nlang)) {
        document.dispatchEvent(new CustomEvent('totem:lock-action', { detail: { action: 'guest' } }));
        return loc(useLang, 'Perfecto, entrando como invitado ahora.', 'Okay, entering as guest now.', 'Perfeito, entrando como convidado agora.');
      }
      if (!bloqueoYaEjecutado && /(crear cuenta|registr|crear mi cuenta|sign up|register|criar conta|criar minha conta)/.test(nlang)) {
        document.dispatchEvent(new CustomEvent('totem:lock-action', { detail: { action: 'register' } }));
        return loc(useLang, 'Claro, abrí la creación de cuenta. Dime tu nombre, apellido y cédula.', 'Sure, I opened account creation. Tell me your first name, last name and ID.', 'Claro, abri a criação de conta. Diga seu nome, sobrenome e documento.');
      }
      if (!bloqueoYaEjecutado && /(iniciar sesion|iniciar sesión|login|sign in|entrar con rostro|entrar con codigo|entrar con código|fazer login|iniciar sessao|entrar com rosto|entrar com codigo)/.test(nlang)) {
        document.dispatchEvent(new CustomEvent('totem:lock-action', { detail: { action: 'login' } }));
        return loc(useLang, 'Listo, abrí el inicio de sesión. Puedes usar rostro o código TOTP.', 'Okay, I opened sign in. You can use face or TOTP code.', 'Pronto, abri o início de sessão. Você pode usar rosto ou código TOTP.');
      }
      const destInLock = findDestination(content, useLang);
      if (destInLock && /(ir|ruta|llevar|ll[eé]vame|vamos|quiero ir|como llego|c[oó]mo llego|ver|abrir|plaza|centro|museo)/.test(nlang)) {
        return useLang === 'en'
          ? `I can take you to ${pick(destInLock.name, useLang)}, but first you need to enter the totem. Say "enter as guest" or sign in, and then I will show you the route.`
          : `Puedo llevarte a ${pick(destInLock.name, useLang)}, pero primero debes entrar al tótem. Di "entrar como invitado" o inicia sesión, y luego te muestro la ruta.`;
      }
      if (/(ayuda|ayudame|ayúdame|help|que puedo hacer|qué puedo hacer)/.test(nlang)) {
        return useLang === 'en'
          ? 'I can help you create an account, sign in, or enter as guest. Say "enter as guest" to explore the totem now.'
          : 'Puedo ayudarte a crear una cuenta, iniciar sesión o entrar como invitado. Di "entrar como invitado" para explorar el tótem ahora.';
      }
    }

    const local = localAnswer(content, useLang, firstName);
    const localEsConversacional = !!local && !local.action
      && !/(quienes somos|who are (you|we)|quienes son ustedes)/.test(normalize(content))
      && !/(wifi|whatsapp|llamada|llamar|internet|datos|conectividad|hotspot|punto de acceso|saldo|recarga)/.test(normalize(content));
    if (local) {
      if (/(accesibil|discapacidad|ciego|baja vision|baja visión|sordo|mudo|señas|senas|subtitulo|subtítulo|contraste|letra grande|texto grande)/.test(normalize(content))) {
        onA11yChange?.({ alertasVisuales: true, lenguaSenas: /(sordo|mudo|señas|senas|subtitulo|subtítulo)/.test(normalize(content)) || a11y?.lenguaSenas });
      }
      if (!localEsConversacional) {
        logDebug({ method: 'CHAT', url: 'chat:local', ok: true, body: `"${content}" => ${local.answer}` });
        const action = local.action ?? detectAction(content, useLang);
        if (action?.type === 'route_ask' && action.payload) {
          const porRolAsk = puntosRutaPorRol(content, useLang);
          const desdeAsk = porRolAsk.desde && porRolAsk.desde !== action.payload ? porRolAsk.desde : undefined;
          const quiereCarAsk = /(carro|auto|vehiculo|vehículo|coche|conduc|manejar|drive|driving|\bcar\b|taxi|yummy|uber|ridery|mototaxi|开车|驾车|машин|водить|ماشین|رانندگی|arabayla|araba)/.test(nlang);
          const quierePieAsk = /(pie|caminando|caminar|walking|walk|a pata|步行|走路|пешком|پیاده|yürüyerek)/.test(nlang);
          const quiereBusAsk = /(bus|autobus|autobús|metro|metrobus|transporte publico|transporte público|colectivo|guagua|onibus|ônibus|公交|地铁|автобус|метро|اتوبوس|مترو|otobüs|metro)/.test(nlang);
          const modoAsk: 'walk'|'bus'|'drive'|undefined = quierePieAsk ? 'walk' : quiereCarAsk ? 'drive' : quiereBusAsk ? 'bus' : undefined;
          if (modoAsk) {
            const dAsk = getDestination(action.payload);
            if (dAsk) {
              const desdeAskDest = desdeAsk ? getDestination(desdeAsk) : null;
              dispatchAction({ type: 'destination', payload: action.payload, mode: modoAsk, ...(desdeAsk ? { desde: desdeAsk } : {}) });
              const rutaAsk = await fetchRoute(action.payload, modoAsk, desdeAsk ?? 'yo', true);
              const nameAsk = pick(dAsk.name, useLang);
              const desdeTxtAsk = desdeAskDest
                ? pick(desdeAskDest.name, useLang)
                : (useLang === 'en' ? 'here, at the totem' : 'donde estás, en el tótem');
              const medAsk = rutaAsk ? `${hablarDistancia(rutaAsk.distancia_m, useLang)}, ${hablarDuracion(rutaAsk.duracion_min, useLang)}` : (dAsk.distance || '');
              const opcionesAsk = hablarAlternativas(rutaAsk?.alternativas, useLang);
              routeFlowRef.current = { active: false };
              setPreguntaModo(false);
              const comoAsk = modoAsk === 'walk' ? loc(useLang, 'a pie', 'on foot', 'a pé') : modoAsk === 'drive' ? loc(useLang, 'en carro', 'by car', 'de carro') : loc(useLang, 'en bus', 'by bus', 'de ônibus');
              window.setTimeout(() => setMinimized(true), 350);
              return useLang === 'en'
                ? `Route from ${desdeTxtAsk} to ${nameAsk} ${comoAsk}: ${medAsk || 'distance unavailable'}. I marked it on the map.${opcionesAsk}`
                : `Ruta desde ${desdeTxtAsk} hasta ${nameAsk} ${comoAsk}: ${medAsk || 'distancia no disponible'}. Ya la marqué en el mapa.${opcionesAsk}`;
            }
          }
          routeFlowRef.current = { active: true, destId: action.payload, ...(desdeAsk ? { desdeId: desdeAsk } : {}) };
          return preguntarModo(local.answer + loc(useLang,
            ' Di «en carro» o «a pie», o toca una opción.',
            ' Say "by car" or "on foot", or tap an option.',
            ' Diga «de carro» ou «a pé», ou toque uma opção.'));
        }
        dispatchAction(action);
        return local.answer;
      }
      // Respuesta local conversacional: preferimos el backend para que Laura
      // converse con naturalidad; si falla, usamos esta respuesta como fallback.
      logDebug({ method: 'CHAT', url: 'chat:local-soft', ok: true, body: `"${content}" => soft, intentar backend` });
    }
    const mensajes: ChatMessage[] = [
      ...(firstName ? [{ role: 'system' as const, content: useLang === 'en' ? `The user's name is ${firstName}. Address them by name naturally.` : `El usuario se llama ${firstName}. Dirígete a él por su nombre de forma natural.` }] : []),
      ...historialRef.current.slice(-6),
      { role: 'user', content }
    ];
    let r: Awaited<ReturnType<typeof sendChat>>;
    try {
      r = await sendChat(mensajes);
    } catch (e) {
      // Sin sesión, modelo ausente o red caída: Laura sigue siendo útil.
      logDebug({ method: 'CHAT', url: 'chat:ollama', ok: false, error: String(e) });
      return local?.answer ?? respuestaAuxiliar(content, useLang, isLocked);
    }
    logDebug({ method: 'CHAT', url: 'chat:ollama', ok: true, body: `"${content}" => ${r?.respuesta ?? ''}` });
    // Aun si Ollama redacta la respuesta, Laura debe obedecer la interfaz.
    const accionesOllama = detectarAcciones(content, useLang);
    for (const accion of accionesOllama) {
      if (accion.type === 'home' || accion.type === 'close-modal') { dispatchAction(accion); continue; }
      if (accion.type === 'lang' && accion.payload) { onLangChange?.(accion.payload as Lang); continue; }
      if (accion.type === 'a11y') {
        const patch: any = {};
        if (accion.payload === 'altoContraste') patch.altoContraste = true;
        if (accion.payload === 'textoGrande') { patch.escalaTexto = 1.5; patch.fuenteLegible = true; }
        if (accion.payload === 'menosMovimiento') patch.menosMovimiento = true;
        if (accion.payload === 'subtitulos') { patch.lenguaSenas = true; patch.alertasVisuales = true; }
        onA11yChange?.(patch);
        continue;
      }
      if (accion.type === 'place') {
        const { lugar } = await resolverLugar(accion);
        if (lugar) {
          dispatchAction({ ...accion, payload: lugar.name, name: lugar.name, lat: lugar.lat, lng: lugar.lng,
            kind: lugar.kind, address: lugar.address, image: lugar.image, maps_url: lugar.maps_url, link: lugar.link });
        }
        continue;
      }
      if (accion.type === 'route') {
        dispatchAction({ type: 'destination', payload: accion.payload, mode: accion.mode, desde: accion.desde });
        continue;
      }
      if (accion.type === 'scroll') {
        const main = document.querySelector<HTMLElement>('#mainContentArea, .totem-scroll');
        if (accion.payload === 'top') main?.scrollTo({ top: 0, behavior: 'smooth' });
        else main?.scrollBy({ top: Math.round((main.clientHeight || 480) * 0.7), behavior: 'smooth' });
        continue;
      }
      dispatchAction(accion);
    }
    if (!accionesOllama.some(a => a.type === 'home' || a.type === 'route' || a.type === 'events' || a.type === 'ads' || a.type === 'place')) {
      dispatchAction(detectAction(content, useLang));
    }
    if (!r?.respuesta || !String(r.respuesta).trim()) {
      return local?.answer ?? respuestaAuxiliar(content, useLang, isLocked);
    }
    return aplicarA11YDesdeRespuesta(r.respuesta || '');
  }

  async function speakWithCaption(text: string, onDone?: () => void, modoDock = false, textoVoz?: string) {
    if (suprimidaRef.current) return;
    // Una respuesta nueva cancela cualquier reapertura de micro pendiente de la
    // respuesta anterior; al terminar, esta misma respuesta decidirá si toca
    // escuchar o no.
    escuchaTokenRef.current++;
    const esperaRespuesta = debeEscucharTrasRespuesta(text);
    setCaption(text);
    setMinimized(modoDock);
    setHablando(true);
    hablandoRef.current = true;
    // `textoVoz` permite que el caption conserve el texto completo (lo que
    // revisan los e2e) mientras se habla un saludo fijo y corto sin nombre.
    await speak(textoVoz || text, () => {
      setHablando(false);
      hablandoRef.current = false;
      if (onDone) onDone();
      else reactivarEscucha(true, esperaRespuesta ? 350 : 900);
      // Si hizo una pregunta se queda atenta; si no, igual escucha un momento para respuesta directa, luego se aparta.
      window.setTimeout(() => {
        if (!ocupadoRef.current && !escuchandoRef.current && !tutorialActivoRef.current) setMinimized(true);
      }, esperaRespuesta ? 12000 : 7000);
    }, speechLang(lang));
  }

  async function enviar(textoDirecto?: string, fuerza = false) {
    unlockAudio();
    const content = (textoDirecto ?? '').trim();
    if (!content || (ocupadoRef.current && !fuerza)) return;
    // Si el micro abierto por la bienvenida ("¿quieres ver el tutorial?") oye
    // un "Laura" suelto, NO es una pregunta para el modelo: es la activation
    // word. Sin esto, Laura parecía muda al terminar el saludo y el usuario
    // tenía que decir "Laura" justo a mitad del TTS para que funcionara.
    const coincideBare = coincidenciaLaura(content);
    if (!fuerza && coincideBare && !normalizeVoz(content).slice(coincideBare.indice + coincideBare.longitud).replace(/^[\s,.:;¡!?¿-]+/, '').trim()) {
      document.dispatchEvent(new CustomEvent('totem:laura:summoned'));
      setOpen(true);
      setMinimized(false);
      const ack = loc(lang, 'Sí, te escucho...', 'Yes, I am listening...', 'Sim, estou a ouvir...');
      setCaption(ack);
      logDebug({ method: 'VOZ', url: 'wake:desde-escucha', body: 'wake word suelto en el micro de respuesta' });
      void speakWithCaption(ack, () => {
        window.setTimeout(() => {
          if (suprimidaRef.current || escuchandoRef.current || startingListenRef.current) return;
          void toggleVoice();
        }, 180);
      });
      return;
    }
    // Si el usuario escribió/habló en otro idioma, hay que HABLAR en ese
    // idioma aunque la interfaz todavía no haya terminado de cambiar.
    const speakLangInicial = detectLangFromText(content, lang) || lang;
    // Si estaba esperando el medio de transporte y llega otra petición, se
    // descarta la pregunta pendiente para no dejar botones obsoletos.
    if (routeFlowRef.current.active && !/(pie|caminand|caminar|walk|carro|coche|auto|vehicul|conduc|drive|driving|taxi|yummy|uber|ridery|mototaxi|bus|autobus|metro|metrobus|cuanto|tiempo|tarda|tardo|distancia|lejos|cerca|como llego|otra|otras|opcion|opciones|cancel|no importa|olv[ií]dalo)/.test(normalize(content))) {
      routeFlowRef.current = { active: false };
      setPreguntaModo(false);
    }
    const ahora = Date.now();
    const clave = normalize(content).replace(/^laura[\s,.:;¡!-]+/, '').trim();
    // "Otra vez un café", "de nuevo", "more" son repeticiones explícitas: no
    // se descartan por el dedupe anti-eco aunque lleguen a los 1 s.
    const repite = /(otra vez|de nuevo|otro|otros|otra|mas|más|again|repeat|more)/.test(normalize(content));
    if (!repite && clave === ultimoEnvioGlobal.texto && ahora - ultimoEnvioGlobal.ts < 2500) return;
    ultimoEnvioGlobal = { texto: clave, ts: ahora };
    if (fuerza) interrumpir('instrucción directa');
    const seq = ++conversacionGeneration;
    // Una nueva conversación invalida cualquier reapertura de micro que la
    // respuesta anterior hubiera dejado programada.
    escuchaTokenRef.current++;
    setEsperandoRespuesta(false);
    logDebug({ method: 'VOZ', url: 'instruccion', body: content });
    const mensajes: ChatMessage[] = [...historialRef.current, { role: 'user', content }];
    setHistorial(mensajes);
    setOcupado(true);
    ocupadoRef.current = true;
    track('chat', { intencion: 'consulta' });
    try {
      let answer = await procesar(content);
      if (seq !== conversacionGeneration) return; // el usuario interrumpió
      let speakLang = speakLangInicial;
      const mLang = answer.match(/^\[LANG:([a-z]{2})\]/);
      if (mLang) { speakLang = mLang[1] as Lang; answer = answer.replace(/^\[LANG:[a-z]{2}\]/, ''); }
      setHistorial([...mensajes, { role: 'assistant', content: answer }]);
      const speakNow = async (text: string, onDone?: () => void) => {
        const mostrarMapa = mostrarMapaRef.current;
        const dock = !!(confirmacionRegRef.current || (regFlowRef.current.step === 'rostro' && document.querySelector('.lock-modal'))) || mostrarMapa;
        setCaption(text); setMinimized(dock);
        setHablando(true); hablandoRef.current = true;
        await speak(text, () => {
          if (seq !== conversacionGeneration) return;
          setHablando(false); hablandoRef.current = false;
          mostrarMapaRef.current = false;
          // speak() espera al audio, así que el finally de enviar() todavía no
          // corrió: diferimos la reactivación del micro un tick para que vea
          // ocupado=false y no se pierda la ventana de escucha.
          window.setTimeout(() => onDone?.(), 0);
        }, speechLang(speakLang));
      };
      const responderTutorial = iniciarTutorialTrasRespuestaRef.current;
      iniciarTutorialTrasRespuestaRef.current = false;
      const wantsTour = !responderTutorial && /(tutorial|tour|recorrido|guia|guíame|guiame|recorre|walkthrough|muestrame la app|muéstrame la app|show me around)/.test(normalize(content));
      // Cualquier pregunta (incluidas las del modelo) pasa a modo escucha para
      // que el usuario pueda contestar sin volver a llamar a Laura. La regla
      // vive en debeEscucharTrasRespuesta() y también cubre preguntas sin «?»
      // en los siete idiomas.
      const necesitaRespuesta = debeEscucharTrasRespuesta(
        answer,
        regFlowRef.current.active || routeFlowRef.current.active || !!responderTutorial,
      );
      if (wantsTour) {
        if (document.querySelector('.lock-screen')) {
          const fallbackTour = lang === 'en'
            ? 'I can guide you, but first enter the totem. Then say "give me a tutorial" again.'
            : 'Puedo guiarte, pero primero entra al tótem. Luego dime "dame un tutorial" otra vez.';
          await speakNow(fallbackTour);
        } else {
          // Si la misma frase pidió algo más (idioma, accesibilidad...), Laura
          // confirma primero y luego Tutorial.tsx narra el paso 1 desde el
          // widget. Usamos una confirmación corta del tutorial para no depender
          // de la respuesta del backend (que podría ser una ruta/Sabana Grande).
          const tourConfirm = loc7({
            es: 'Claro, te doy un tour rápido.',
            en: 'Sure, giving you a quick tour.',
            pt: 'Claro, vou te dar um tour rápido.',
            zh: '当然，带您快速浏览一下。',
            ru: 'Конечно, проведу быстрый тур.',
            fa: 'البته، تور سریعی به شما میدهم.',
            tr: 'Tabii, hızlı bir tur yapalım.',
          }, lang);
          await speakNow(tourConfirm, () => document.dispatchEvent(new CustomEvent('totem:tutorial:start')));
        }
      } else {
        await speakNow(answer, () => {
          // Si aceptó el tutorial no abrimos el micro: el tutorial toma el control.
          if (!responderTutorial) reactivarEscucha(necesitaRespuesta);
          window.setTimeout(() => {
            if (responderTutorial && !document.querySelector('.lock-screen')) {
              const topic = responderTutorial !== true ? String(responderTutorial) : undefined;
              document.dispatchEvent(new CustomEvent('totem:tutorial:start', { detail: topic ? { topic } : undefined }));
              return;
            }
            if (!ocupadoRef.current && !escuchandoRef.current && !tutorialActivoRef.current) setMinimized(true);
          }, responderTutorial ? 350 : 1500);
        });
      }
    } catch (e) {
      // Si el backend falla o no responde, recurrir a la respuesta local antes de dar fallback.
      logDebug({ method: 'CHAT', url: 'chat:fallback', ok: false, error: String(e) });
      toast({ title: 'Conexión', description: 'No pude contactar al servicio. Laura sigue con las respuestas locales.', type: 'destructive' });
      const localRetry = localAnswer(content, lang, firstName);
      const fallback = localRetry?.answer ?? respuestaAuxiliar(content, lang, !!document.querySelector('.lock-screen'));
      if (seq !== conversacionGeneration) return;
      setHistorial([...mensajes, { role: 'assistant', content: fallback }]);
      await speakWithCaption(fallback);
    } finally {
      if (seq === conversacionGeneration) { setOcupado(false); ocupadoRef.current = false; }
      else { setHablando(false); hablandoRef.current = false; }
    }
  }

  async function obtenerMicWebCamera() {
    let perm: MediaStream | null = null;
    try {
      if (!navigator.mediaDevices?.getUserMedia) return { ok: true, deviceId: '', label: '' };
      perm = await navigator.mediaDevices.getUserMedia({ audio: true });
      let devs: MediaDeviceInfo[] = [];
      try { devs = await navigator.mediaDevices.enumerateDevices(); }
      catch (e) { logDebug({ method: 'VOZ', url: 'mic:enumerateDevices', ok: false, error: String(e) }); }
      const inputs = devs.filter((d) => d.kind === 'audioinput');
      const web = inputs.find((d) => /webcamera|usb/i.test(d.label));
      if (web) {
        perm.getTracks().forEach((t) => t.stop());
        perm = null;
        try {
          const st = await navigator.mediaDevices.getUserMedia({ audio: { deviceId: { exact: web.deviceId } } });
          setTimeout(() => st.getTracks().forEach((t) => t.stop()), 500);
          return { ok: true, deviceId: web.deviceId, label: web.label };
        } catch {
          return { ok: true, deviceId: '', label: '' };
        }
      }
      const label = inputs[0]?.label || '';
      perm.getTracks().forEach((t) => t.stop());
      perm = null;
      return { ok: true, deviceId: '', label };
    } catch (e: any) {
      const name = String(e?.name || '');
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') return { ok: false, reason: 'Permiso de micrófono denegado. Permítelo en el navegador para hablar con Laura.' };
      if (name === 'NotFoundError') return { ok: false, reason: 'No se encontró micrófono. Conecta la WebCamera o revisa el dispositivo.' };
      return { ok: false, reason: 'No se pudo acceder al micrófono.' };
    } finally {
      // Si enumerateDevices o cualquier paso intermedio falló, no dejar el
      // track abierto: era lo que mantenía el micrófono "en uso" sin respuesta.
      try { perm?.getTracks().forEach((t) => t.stop()); } catch { /* noop */ }
    }
  }


  async function toggleVoice(porUsuario = false) {
    if (suprimidaRef.current) return;
    if (porUsuario) document.dispatchEvent(new CustomEvent('totem:laura:summoned'));
    unlockAudio();
    const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SR) { setHistorial((h) => [...h, { role: 'assistant', content: s.noVoice }]); return; }
    if (escuchandoRef.current) {
      // El usuario cerró el micro: cancelar también una reapertura pendiente.
      escuchaTokenRef.current++;
      try { recRef.current?.stop?.(); } catch { /* noop */ }
      escuchandoRef.current = false;
      setEscuchando(false);
      setEsperandoRespuesta(false);
      return;
    }
    // Tocar el micrófono mientras Laura habla la interrumpe (barge-in).
    if (ocupadoRef.current || hablandoRef.current) interrumpir('botón de micrófono');
    if (startingListenRef.current) return;
    startingListenRef.current = true;
    wakeCooldownRef.current = Date.now();
    try { wakeRef.current?.stop?.(); wakeRef.current = null; } catch { /* noop */ }
    const mic = await obtenerMicWebCamera();
    if (!mic.ok) {
      startingListenRef.current = false;
      setEsperandoRespuesta(false);
      setHistorial((h) => [...h, { role: 'assistant', content: mic.reason || s.noVoice }]);
      return;
    }

    transcriptRef.current = '';
    const rec = new SR();
    (rec as any).totemRol = 'conversation';
    const targetLang = speechLang(langRef.current);
    rec.lang = targetLang;
    recLangRef.current = targetLang;
    rec.interimResults = true;
    rec.continuous = true;
    rec.onresult = (e: any) => {
      const parts: string[] = [];
      for (let i = 0; i < (e.results?.length || 0); i++) {
        const t = e.results[i]?.[0]?.transcript || '';
        if (t) parts.push(t);
      }
      const text = parts.join(' ').trim();
      if (text) {
        transcriptRef.current = text;
        // Si hay pausa de ~1.8s tras hablar, analizar la instrucción.
        if (silenceTimerRef.current) window.clearTimeout(silenceTimerRef.current);
        silenceTimerRef.current = window.setTimeout(() => {
          silenceTimerRef.current = null;
          try { rec.stop(); } catch { /* noop */ }
        }, 1800);
      }
    };
    rec.onerror = (e: any) => {
      const err = String(e?.error || '');
      if (err === 'language-not-supported' && rec.lang !== 'es-VE') {
        rec.lang = 'es-VE';
        try { rec.start(); return; } catch { /* noop */ }
      }
      const esActual = recRef.current === rec;
      if (esActual) startingListenRef.current = false;
      if (esActual) {
        escuchandoRef.current = false;
        setEscuchando(false);
        setEsperandoRespuesta(false);
      }
      if (listenTimerRef.current) { window.clearTimeout(listenTimerRef.current); listenTimerRef.current = null; }
      if (silenceTimerRef.current) { window.clearTimeout(silenceTimerRef.current); silenceTimerRef.current = null; }
      if (err === 'not-allowed' || err === 'service-not-allowed') setHistorial((h) => [...h, { role: 'assistant', content: 'Permiso de micrófono denegado. Permítelo en el navegador.' }]);
      else if (err === 'no-speech') {
        void (async () => {
          setHistorial((h) => [...h, { role: 'assistant', content: 'No escuché nada. Intenta de nuevo y habla cerca de la WebCamera.' }]);
        })();
      }
    };
    rec.onend = () => {
      // Un reconocedor detenido antes de abrir otro no debe apagar el estado
      // del micro nuevo ni borrar una espera de respuesta ya activa.
      if (restartingLangRef.current) {
        restartingLangRef.current = false;
        if (recRef.current === rec) recRef.current = null;
        escuchandoRef.current = false;
        startingListenRef.current = false;
        setEscuchando(false);
        window.setTimeout(() => toggleVoiceRef.current?.(), 100);
        return;
      }
      if (recRef.current !== rec) return;
      recRef.current = null;
      startingListenRef.current = false;
      if (listenTimerRef.current) { window.clearTimeout(listenTimerRef.current); listenTimerRef.current = null; }
      if (silenceTimerRef.current) { window.clearTimeout(silenceTimerRef.current); silenceTimerRef.current = null; }
      escuchandoRef.current = false;
      setEscuchando(false);
      setEsperandoRespuesta(false);
      const text = transcriptRef.current.trim();
      transcriptRef.current = '';
      if (text) void enviar(text);
      else setCaption(lang === 'en' ? 'I did not hear you. Say "Laura" or tap the mic.' : 'No te escuché. Di "Laura" o toca el micrófono.');
    };
    recRef.current = rec;
    setEscuchando(true);
    escuchandoRef.current = true;
    // Tope de seguridad; lo normal es parar por silencio ~1.8s.
    if (listenTimerRef.current) window.clearTimeout(listenTimerRef.current);
    listenTimerRef.current = window.setTimeout(() => { try { rec.stop(); } catch { /* noop */ } }, 12000);
    try { rec.start(); startingListenRef.current = false; } catch {
      startingListenRef.current = false;
      escuchandoRef.current = false;
      setEscuchando(false);
      setEsperandoRespuesta(false);
      setHistorial((h) => [...h, { role: 'assistant', content: s.noVoice }]);
    }
  }

  const [minimized, setMinimized] = useState(true);
  // Revisión de creación de cuenta (la pantalla con la foto capturada). Mientras
  // está abierta, Laura se queda en el widget (dock) para no tapar la foto y
  // ofrece Confirmar / Cancelar desde ahí, además de por voz.
  const [confirmacionReg, setConfirmacionReg] = useState(false);
  const confirmacionRegRef = useRef(false);
  useEffect(() => {
    const onLock = (e: Event) => {
      const d = (e as CustomEvent).detail as { action?: string } | undefined;
      if (d?.action === 'show-confirm' || d?.action === 'create-account') {
        confirmacionRegRef.current = true;
        setConfirmacionReg(true);
        setOpen(true);
        // `enviar` acaba de abrir la ventana focus para hablar la pregunta:
        // se vuelve al widget en el siguiente tick para que la pregunta suene
        // desde el dock y la foto de la revisión quede siempre visible.
        window.setTimeout(() => setMinimized(true), 0);
      } else if (d?.action === 'cancel-create') {
        confirmacionRegRef.current = false;
        setConfirmacionReg(false);
        regFlowRef.current = { active: false, step: 'idle', nombre: '', apellido: '', cedula: '' };
        window.setTimeout(() => setMinimized(true), 0);
      } else if (d?.action === 'confirm-create') {
        // No cerramos confirmacionReg aquí: si el alta falla, la revisión sigue
        // abierta y los chips del dock deben seguir disponibles.
        window.setTimeout(() => setMinimized(true), 0);
      }
    };
    document.addEventListener('totem:lock-action', onLock as EventListener);
    return () => document.removeEventListener('totem:lock-action', onLock as EventListener);
  }, []);
  // Mantiene confirmacionReg sincronizada con la revisión real del lock.
  // Cubre flujos táctiles y cierres sin evento (éxito/error del backend).
  useEffect(() => {
    const sync = () => {
      const abierta = !!document.querySelector('.lock-screen .lock-modal-backdrop');
      if (abierta && !confirmacionRegRef.current) {
        confirmacionRegRef.current = true;
        setConfirmacionReg(true);
        setOpen(true);
        setMinimized(true);
      } else if (!abierta && confirmacionRegRef.current) {
        confirmacionRegRef.current = false;
        setConfirmacionReg(false);
        regFlowRef.current = { active: false, step: 'idle', nombre: '', apellido: '', cedula: '' };
      }
    };
    const obs = new MutationObserver(sync);
    obs.observe(document.body, { childList: true, subtree: true });
    sync();
    return () => obs.disconnect();
  }, []);
  useEffect(() => {
    const onControl = (e: Event) => {
      const payload = (e as CustomEvent<{ type?: string; payload?: string }>).detail;
      if (payload?.payload === 'close') { setMinimized(true); setOpen(false); }
      else if (payload?.payload === 'open') { setOpen(true); setMinimized(false); unlockAudio(); }
    };
    document.addEventListener('totem:laura:control', onControl as EventListener);
    return () => document.removeEventListener('totem:laura:control', onControl as EventListener);
  }, []);
  // Modo focus = ventana emergente en el CENTRO cuando Laura atiende.
  // Modo dock  = widget mínimo abajo a la derecha (tutorial / reposo).
  // Nunca hay una ventana expandida abajo a la derecha.
  const activarWidget = () => {
    unlockAudio();
    const enConfirmacionReg = !!(confirmacionRegRef.current || document.querySelector('.lock-modal'));
    if (!enConfirmacionReg) {
      setMinimized(false);
      setOpen(true);
    } else {
      setOpen(true);
      setMinimized(true);
    }
    if (escuchandoRef.current) return;
    if (hablandoRef.current || ocupadoRef.current) interrumpir('toque en el widget de Laura');
    window.setTimeout(() => {
      if (!suprimidaRef.current && !escuchandoRef.current && !startingListenRef.current) void toggleVoice(true);
    }, 120);
  };
  const estado = tutorialActivo
    ? (lang === 'en' ? 'Explaining…' : 'Explicando…')
    : escuchando ? (lang === 'en' ? 'Listening…' : 'Escuchando…')
    : hablando ? (lang === 'en' ? 'Speaking…' : 'Hablando…')
    : ocupado ? (lang === 'en' ? 'Thinking…' : 'Pensando…')
    : 'Laura';
  const detalle = escuchando
    ? (lang === 'en' ? 'I hear you' : 'Te escucho')
    : (caption || loc(lang, 'Di “Laura” para hablar', 'Say “Laura” to talk', 'Diga “Laura” para falar'));
  const modo: 'focus' | 'dock' = tutorialActivo || minimized || confirmacionReg ? 'dock' : 'focus';

  const reescucharPregunta = () => {
    const texto = preguntaModoTextoRef.current;
    interrumpir('reescuchar pregunta de ruta');
    void speakWithCaption(texto, () => reactivarEscucha(true, 200));
  };
  const responderModo = (respuesta: string) => { void enviar(respuesta, true); };
  const quickAnswers = (
    <QuickReplies
      visible={preguntaModo}
      className={modo === 'dock' ? 'is-dock' : ''}
      items={[
        { id: 'a-pie', label: lang === 'en' ? 'On foot' : 'A pie' },
        { id: 'en-carro', label: lang === 'en' ? 'By car' : 'En carro' },
        { id: 'escuchar', label: lang === 'en' ? 'Listen again' : 'Escuchar de nuevo', isListen: true },
      ]}
      onPick={(id) => { if (id === 'a-pie') responderModo('a pie'); else if (id === 'en-carro') responderModo('en carro'); else reescucharPregunta(); }}
    />
  );
  const quickTutorial = (
    <QuickReplies
      visible={esperandoTutorialUi}
      items={[
        { id: 'si', label: loc(lang, 'Sí', 'Yes', 'Sim') },
        { id: 'no', label: loc(lang, 'No', 'No', 'Não') },
      ]}
      onPick={(id) => { if (id === 'si') void enviar('sí', true); else void enviar('no', true); }}
    />
  );
  const quickConfirmReg = (
    <QuickReplies
      visible={confirmacionReg}
      className={modo === 'dock' ? 'is-dock' : ''}
      items={[
        { id: 'confirmar', label: loc(lang, 'Confirmar', 'Confirm', 'Confirmar') },
        { id: 'cancelar', label: loc(lang, 'Cancelar', 'Cancel', 'Cancelar') },
      ]}
      onPick={(id) => {
        if (id === 'confirmar') document.dispatchEvent(new CustomEvent('totem:lock-action', { detail: { action: 'confirm-create' } }));
        else document.dispatchEvent(new CustomEvent('totem:lock-action', { detail: { action: 'cancel-create' } }));
      }}
    />
  );

  // El dock baja al borde inferior para no tapar la última tarjeta del carrusel de eventos.
  const anclarDock = useCallback((el: HTMLElement | null) => {
    if (!el || el.closest('.is-confirm-reg, .sobre-anuncio')) return;
    el.style.setProperty('bottom', '12px', 'important');
    el.style.setProperty('right', '12px', 'important');
  }, []);

  return (
    <>
      {open ? (
        <Portal>
          <div className={`laura-overlay laura-overlay-${modo}${ocultaPorAnuncio ? ' is-hidden-by-ad' : ''}${sobreAnuncio ? ' sobre-anuncio' : ''}${confirmacionReg ? ' is-confirm-reg' : ''}`} role="dialog" aria-label={s.title} aria-hidden={ocultaPorAnuncio || undefined} data-tut="laura" data-espera-respuesta={esperandoRespuesta || undefined}>
            {modo === 'focus' ? (
              <div className="laura-overlay-backdrop" onClick={() => setMinimized(true)} aria-hidden="true" />
            ) : null}

            {modo === 'dock' ? (
              <section className="laura-stage is-dock is-mini" data-minimized={minimized} ref={anclarDock}>
                <div
                  className="laura-mini"
                  role="button"
                  tabIndex={0}
                  onClick={activarWidget}
                  onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); activarWidget(); } }}
                  aria-label={lang === 'en' ? 'Talk to Laura' : 'Hablar con Laura'}
                >
                  <div style={{ pointerEvents: 'none' }}><AiAuroraBlob size={64} variant={escuchando ? "listening" : hablando ? "speaking" : ocupado ? "thinking" : "pulse"} isListening={escuchando || hablando || ocupado} enableMouseInteraction={false} showBorder={false} color1={blobColors.c1} color2={blobColors.c2} brightness={1.05} /></div>
                  <div className="laura-mini-bubble">
                    <strong>{estado}</strong>
                    <span className="laura-mini-caption" aria-live="polite">{detalle}</span>
                  </div>
                </div>
                {quickAnswers}
                {quickConfirmReg}
                {(hablando || ocupado || tutorialActivo) ? (
                  <button type="button" onClick={() => interrumpir('botón detener')} title={lang === 'en' ? 'Interrupt Laura' : 'Interrumpir a Laura'} aria-label={lang === 'en' ? 'Interrupt Laura' : 'Interrumpir a Laura'} className="laura-mini-stop">
                    <svg viewBox="0 0 24 24" className="w-4 h-4" fill="currentColor" aria-hidden="true"><rect x="6" y="6" width="12" height="12" rx="2"/></svg>
                    <span className="sr-only">{lang === 'en' ? 'Stop' : 'Detener'}</span>
                  </button>
                ) : null}
              </section>
            ) : (
              <section className="laura-stage is-focus">
                <button type="button" className="laura-close" style={{ top: 'auto', bottom: 24, right: 24 }} aria-label={lang === 'en' ? 'Minimize' : 'Minimizar'} onClick={() => setMinimized(true)}>–</button>
                <div className="laura-hero">
                  <div className="laura-name">{s.title}</div>
                  <AiAuroraBlob size={240} variant={escuchando ? "listening" : hablando ? "speaking" : ocupado ? "thinking" : "pulse"} isListening={escuchando || hablando || ocupado} enableMouseInteraction={false} showBorder={true} color1={blobColors.c1} color2={blobColors.c2} brightness={1.08} speed={0.85} scale={1.0} />
                  <div className="laura-status-pill">
                    <span style={{ background: escuchando ? '#3b9eff' : hablando ? '#0073FF' : ocupado ? '#f59e0b' : '#94a3b8' }} />
                    {escuchando ? (lang === 'en' ? 'Listening' : 'Escuchando') : hablando ? (lang === 'en' ? 'Speaking' : 'Hablando') : ocupado ? (lang === 'en' ? 'Thinking' : 'Pensando') : (lang === 'en' ? 'Ready' : 'Lista')}
                  </div>
                  <p className="laura-caption" aria-live="polite">{caption || (escuchando ? s.listening : loc(lang, 'Di “Laura” para hablarme', 'Say "Laura" to talk to me', 'Diga “Laura” para falar comigo'))}</p>
                  {escuchando && esperandoRespuesta ? (
                    <p className="laura-listening-hint" aria-live="polite">
                      {loc(lang, 'Te escucho… responde cuando quieras', 'I am listening… answer whenever you are ready', 'Estou a ouvir… responda quando quiser')}
                    </p>
                  ) : null}
                  {quickAnswers}
                  {quickTutorial}
                  {quickConfirmReg}
                </div>
                <TextoLaura lang={lang} historial={historial} ocupado={ocupado} onEnviar={(contenido) => enviar(contenido, true)} />
                <div className="laura-controls">
                  {(hablando || ocupado) ? (
                    <button type="button" onClick={() => interrumpir('botón detener')} title={lang === 'en' ? 'Interrupt Laura' : 'Interrumpir a Laura'} aria-label={lang === 'en' ? 'Interrupt Laura' : 'Interrumpir a Laura'} className="laura-mic-btn is-stop">
                      <svg viewBox="0 0 24 24" className="w-5 h-5" fill="currentColor" aria-hidden="true"><rect x="6" y="6" width="12" height="12" rx="2"/></svg>
                    </button>
                  ) : null}
                  <button type="button" onClick={() => void toggleVoice(true)} aria-pressed={escuchando} title={escuchando ? s.stop : s.listen} aria-label={escuchando ? s.stop : s.listen} className={escuchando ? 'laura-mic-btn is-listening' : 'laura-mic-btn'}>
                    {escuchando ? (
                      <svg viewBox="0 0 24 24" className="w-5 h-5" fill="currentColor" aria-hidden="true"><rect x="6" y="6" width="12" height="12" rx="2"/></svg>
                    ) : (
                      <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><line x1="12" y1="19" x2="12" y2="23"/><line x1="8" y1="23" x2="16" y2="23"/></svg>
                    )}
                    <span className="sr-only">{escuchando ? s.listening : s.listen}</span>
                  </button>
                </div>
              </section>
            )}
          </div>
        </Portal>
      ) : null}
    </>
  );
}
