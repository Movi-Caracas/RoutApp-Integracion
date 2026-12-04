/**
 * Módulo F-10: Asistente IA FAQ con respaldo local determinístico seguro.
 * Origen: movi-unc-piloto/functions/_lib/ai/faq.js + functions/api/ai/assist.js.
 * Adaptado según docs/INTEGRACION_LEGACY.md.
 */
(function (global) {
  'use strict';

  const ANSWERS = Object.freeze({
    pilot_info:
      'RoutApp es la interfaz de operaciones y pasajeros para pases QR, monitoreo GPS y aforo en tiempo real.',
    account_access:
      'La aplicación permite registrarse e iniciar sesión con correo. No compartas tu contraseña en el chat.',
    unit_status:
      'El mapa muestra ubicación reciente y aforo cuando la unidad transmite telemetría GPS o BLE. La disponibilidad depende de la conexión y operación activa.',
    unknown:
      'No tengo una respuesta verificada sobre eso. Consulta al equipo responsable de RoutApp.'
  });

  function classifyLocally(message) {
    const q = String(message || '').toLowerCase();
    if (/(contrase|clave|correo|login|sesi[oó]n|registr|cuenta|acceso)/.test(q)) return 'account_access';
    if (/(mapa|unidad|bus|aforo|gps|parada|donde|ubicaci[oó]n|telemetr|puesto|llena)/.test(q)) return 'unit_status';
    if (/(movi|piloto|unc|ivic|caracas|qr|pase|que es|ayuda)/.test(q)) return 'pilot_info';
    return 'unknown';
  }

  const MoviAiAssist = {
    ANSWERS,
    classifyLocally,

    parseQuestion(payload) {
      if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return null;
      if (typeof payload.message !== 'string') return null;
      const message = payload.message.trim();
      if (!message || message.length > 500) return null;
      return message;
    },

    async ask(message) {
      const clean = this.parseQuestion({ message });
      if (!clean) {
        return { ok: false, status: 'invalid', answer: 'Escribe una pregunta válida (máximo 500 caracteres).' };
      }

      const api = global.MoviLegacy && global.MoviLegacy.api;
      if (api && api.baseUrl && typeof api.askAssistant === 'function') {
        const res = await api.askAssistant(clean);
        if (res.ok && res.data && typeof res.data.answer === 'string') {
          return { ok: true, status: res.data.status || 'success', answer: res.data.answer, source: 'server' };
        }
      }

      const category = classifyLocally(clean);
      return {
        ok: true,
        status: 'local-fallback',
        category,
        answer: ANSWERS[category],
        source: 'local'
      };
    }
  };

  global.MoviLegacy = Object.assign(global.MoviLegacy || {}, { aiAssist: MoviAiAssist });
})(typeof window !== 'undefined' ? window : globalThis);
