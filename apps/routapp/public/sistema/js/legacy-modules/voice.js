/**
 * Módulo F-09: Motor híbrido de navegación por voz (Web Speech API + MediaRecorder fallback).
 * Origen: movi-unc-piloto/src/voice-service.jsx.
 * Adaptado según docs/INTEGRACION_LEGACY.md.
 */
(function (global) {
  'use strict';

  function playVoiceCue(type) {
    try {
      if (typeof navigator !== 'undefined' && navigator.vibrate) {
        navigator.vibrate(type === 'start' ? 35 : [25, 40, 25]);
      }
      const AC = typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext);
      if (!AC) return;
      const ctx = new AC();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = type === 'start' ? 660 : 520;
      gain.gain.setValueAtTime(0.001, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.06, ctx.currentTime + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.14);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.15);
      setTimeout(() => { if (ctx.close) ctx.close().catch(() => {}); }, 260);
    } catch (_) {}
  }

  function mapSpeechError(code) {
    switch (code) {
      case 'not-allowed':
      case 'service-not-allowed':
      case 'PermissionDeniedError':
        return 'Permiso de micrófono denegado. Habilítalo en el navegador para dictar tu destino.';
      case 'audio-capture':
      case 'NotFoundError':
      case 'DevicesNotFoundError':
        return 'No se encontró un micrófono conectado en este dispositivo.';
      case 'network':
        return 'Sin conexión para reconocer la voz. Revisa tu red o escribe tu destino.';
      case 'no-speech':
      case 'empty':
        return 'No te escuché bien, intenta de nuevo.';
      case 'aborted':
        return '';
      default:
        return 'No se pudo procesar el audio. Intenta dictar de nuevo o escribe tu destino.';
    }
  }

  function releaseMediaStream(stream) {
    if (!stream || typeof stream.getTracks !== 'function') return;
    try {
      stream.getTracks().forEach((track) => {
        try { track.stop(); } catch (_) {}
      });
    } catch (_) {}
  }

  function getSpeechRecognitionCtor() {
    if (typeof window === 'undefined') return null;
    return window.SpeechRecognition || window.webkitSpeechRecognition || null;
  }

  function emitVoiceEvent(name, detail) {
    try {
      if (typeof global.dispatchEvent === 'function' && typeof CustomEvent === 'function') {
        global.dispatchEvent(new CustomEvent(name, { detail }));
      }
    } catch (_) {}
  }

  let _activeRec = null;

  const MoviVoice = {
    playVoiceCue,
    mapSpeechError,
    releaseMediaStream,
    getSpeechRecognitionCtor,

    supportsWebSpeech() {
      return Boolean(getSpeechRecognitionCtor());
    },

    supportsMediaRecorder() {
      return Boolean(
        typeof navigator !== 'undefined' &&
        navigator.mediaDevices &&
        navigator.mediaDevices.getUserMedia &&
        typeof MediaRecorder !== 'undefined'
      );
    },

    async transcribeAudioBlob(blob) {
      const fd = new FormData();
      fd.append('audio', blob, 'dictado.webm');
      fd.append('language', 'es');
      const api = global.MoviLegacy && global.MoviLegacy.api;
      if (api && typeof api.transcribeAudio === 'function') {
        const res = await api.transcribeAudio(fd);
        if (!res.ok) throw new Error(res.error || 'El endpoint de transcripción no está disponible en este entorno.');
        return String((res.data && res.data.text) || '').trim();
      }
      const res = await fetch('/api/transcribe', { method: 'POST', body: fd });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'El endpoint de transcripción no está disponible en este entorno.');
      return String(data.text || '').trim();
    },

    parseText(input, routes = []) {
      const planner = global.MoviLegacy && global.MoviLegacy.routePlanner;
      if (!planner || typeof planner.parse !== 'function') {
        return { status: 'fallback', raw: String(input || ''), query: String(input || ''), candidates: [] };
      }
      return planner.parse(input, routes);
    },

    stopListening() {
      if (_activeRec) {
        try { _activeRec.abort(); } catch (_) {}
        _activeRec = null;
      }
    },

    startListening({ routes = [], lang = 'es-VE', onInterim = null, onResolved = null, onError = null } = {}) {
      const Ctor = getSpeechRecognitionCtor();
      if (!Ctor) {
        const msg = 'Este navegador no soporta dictado directo (Web Speech API).';
        if (typeof onError === 'function') onError(msg, 'unsupported');
        return { ok: false, error: msg };
      }

      this.stopListening();
      const rec = new Ctor();
      rec.lang = lang;
      rec.interimResults = true;
      rec.maxAlternatives = 3;
      rec.continuous = false;
      _activeRec = rec;

      playVoiceCue('start');
      emitVoiceEvent('movi:voice-state', { status: 'listening' });

      rec.onresult = (event) => {
        const resList = event.results;
        const last = resList[resList.length - 1];
        if (!last) return;
        const hyps = [];
        for (let i = 0; i < last.length; i++) {
          if (last[i] && last[i].transcript) hyps.push(last[i].transcript);
        }
        if (!last.isFinal) {
          if (typeof onInterim === 'function') onInterim(hyps[0] || '');
          return;
        }
        playVoiceCue('end');
        const parsed = this.parseText(hyps, routes);
        if (typeof onResolved === 'function') onResolved(parsed);
        emitVoiceEvent('movi:voice-resolved', parsed);
      };

      rec.onerror = (ev) => {
        const msg = mapSpeechError(ev && ev.error);
        if (msg && typeof onError === 'function') onError(msg, ev && ev.error);
        emitVoiceEvent('movi:voice-state', { status: 'error', error: msg });
      };

      rec.onend = () => {
        if (_activeRec === rec) _activeRec = null;
        emitVoiceEvent('movi:voice-state', { status: 'idle' });
      };

      rec.start();
      return { ok: true };
    },

    bindDeclarativeActions(root) {
      const target = root || (typeof document !== 'undefined' ? document : null);
      if (!target || typeof target.addEventListener !== 'function') return;
      target.addEventListener('click', (ev) => {
        const el = ev.target && typeof ev.target.closest === 'function' ? ev.target.closest('[data-legacy-voice]') : null;
        if (!el) return;
        const action = el.getAttribute('data-legacy-voice');
        if (action === 'start') this.startListening();
        else if (action === 'stop') this.stopListening();
      });
    }
  };

  MoviVoice.bindDeclarativeActions();
  global.MoviLegacy = Object.assign(global.MoviLegacy || {}, { voice: MoviVoice });
})(typeof window !== 'undefined' ? window : globalThis);
