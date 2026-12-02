/**
 * Módulo F-03: Cliente API desacoplado para Backend Railway + Supabase PostGIS.
 * Origen: movi-unc-piloto (functions/api/* + src/core.jsx) y rutapp-organizado-fix.html.
 * Adaptado según docs/INTEGRACION_LEGACY.md sin romper window.MoviLegacy.api.
 */
(function (global) {
  'use strict';

  function detectInitialBaseUrl() {
    try {
      if (typeof document !== 'undefined') {
        const meta = document.querySelector('meta[name="movi-api-base"]');
        if (meta && meta.content) return meta.content.trim().replace(/\/+$/, '');
        const root = document.querySelector('[data-api-base]');
        if (root) {
          const val = root.getAttribute('data-api-base');
          if (val) return val.trim().replace(/\/+$/, '');
        }
      }
    } catch (_) {}
    return '';
  }

  const MoviApi = {
    baseUrl: detectInitialBaseUrl(),
    defaultTimeoutMs: 10000,

    configure({ baseUrl, timeoutMs } = {}) {
      if (typeof baseUrl === 'string') this.baseUrl = baseUrl.trim().replace(/\/+$/, '');
      if (typeof timeoutMs === 'number' && timeoutMs > 0) this.defaultTimeoutMs = timeoutMs;
      return this;
    },

    buildUrl(path) {
      const cleanPath = String(path || '').startsWith('/') ? path : `/${path}`;
      return this.baseUrl ? `${this.baseUrl}${cleanPath}` : cleanPath;
    },

    async request(path, { method = 'GET', body, headers = {}, credentials = 'same-origin', timeoutMs } = {}) {
      if (typeof fetch !== 'function') {
        return { ok: false, offline: true, status: 0, data: null, error: 'FETCH_UNAVAILABLE' };
      }

      const controller = typeof AbortController === 'function' ? new AbortController() : null;
      const ms = typeof timeoutMs === 'number' ? timeoutMs : this.defaultTimeoutMs;
      const timer = controller ? setTimeout(() => controller.abort(), ms) : null;

      try {
        const reqHeaders = { ...headers };
        let reqBody = body;
        if (body !== undefined && body !== null && !(typeof FormData !== 'undefined' && body instanceof FormData) && typeof body !== 'string') {
          reqHeaders['Content-Type'] = reqHeaders['Content-Type'] || 'application/json';
          reqBody = JSON.stringify(body);
        }

        const res = await fetch(this.buildUrl(path), {
          method,
          headers: reqHeaders,
          body: reqBody,
          credentials,
          signal: controller ? controller.signal : undefined
        });

        const text = await res.text().catch(() => '');
        let data = null;
        try {
          data = text ? JSON.parse(text) : null;
        } catch (_) {
          data = text;
        }

        return {
          ok: res.ok,
          offline: res.status === 503 || res.status === 404,
          status: res.status,
          data,
          error: res.ok ? null : (data && data.error) || `HTTP ${res.status}`
        };
      } catch (err) {
        return {
          ok: false,
          offline: true,
          status: 0,
          data: null,
          error: err && err.name === 'AbortError' ? 'REQUEST_TIMEOUT' : (err && err.message) || 'NETWORK_ERROR'
        };
      } finally {
        if (timer) clearTimeout(timer);
      }
    },

    async fetchRoutesByBbox(bbox) {
      if (!this.baseUrl) {
        return { source: 'local-cache', data: global.RUTAPP_GEO || null };
      }
      const query = Array.isArray(bbox) ? `?bbox=${bbox.join(',')}` : '';
      const res = await this.request(`/api/routes${query}`);
      if (!res.ok) throw new Error(`API error ${res.status}`);
      return res.data;
    },

    async dispatchOrchestratorTask(payload) {
      if (!this.baseUrl) {
        return { status: 'offline-demo', payload };
      }
      const res = await this.request('/api/orchestrator', {
        method: 'POST',
        body: payload
      });
      if (!res.ok) throw new Error(`Orchestrator error ${res.status}`);
      return res.data;
    },

    // --- Auth endpoints (migrados de movi-unc-piloto) ---
    getSession() {
      return this.request('/api/auth/me', { method: 'GET' });
    },

    login(correo, password) {
      return this.request('/api/auth/login', {
        method: 'POST',
        body: { correo, password }
      });
    },

    register(payload) {
      return this.request('/api/auth/register', {
        method: 'POST',
        body: payload
      });
    },

    logout() {
      return this.request('/api/auth/logout', { method: 'POST' });
    },

    // --- Aforo transaccional y paradas ---
    boardTrip(payload) {
      return this.request('/api/v1/viajes/abordar', { method: 'POST', body: payload });
    },

    requestStop(payload) {
      return this.request('/api/v1/viajes/solicitar-parada', { method: 'POST', body: payload });
    },

    sendUnitTelemetry(unitId, payload) {
      return this.request(`/api/v1/unidades/${encodeURIComponent(unitId)}/telemetria`, {
        method: 'POST',
        body: payload
      });
    },

    confirmAlighting(unitId, payload) {
      return this.request(`/api/v1/unidades/${encodeURIComponent(unitId)}/confirmar-descenso`, {
        method: 'POST',
        body: payload
      });
    },

    finishUnitCycle(unitId) {
      return this.request(`/api/v1/unidades/${encodeURIComponent(unitId)}/finalizar-ciclo`, {
        method: 'POST'
      });
    },

    getUnitOccupancy(unitId) {
      return this.request(`/api/v1/unidades/${encodeURIComponent(unitId)}/aforo`, {
        method: 'GET'
      });
    },

    // --- Telemetría batch, transcripción e IA FAQ ---
    sendTelemetryBatch(records) {
      return this.request('/api/telemetry/batch', {
        method: 'POST',
        body: { records }
      });
    },

    askAssistant(message) {
      return this.request('/api/ai/assist', {
        method: 'POST',
        body: { message }
      });
    },

    transcribeAudio(formData) {
      return this.request('/api/transcribe', {
        method: 'POST',
        body: formData,
        timeoutMs: 25000
      });
    }
  };

  global.MoviLegacy = Object.assign(global.MoviLegacy || {}, { api: MoviApi });
})(typeof window !== 'undefined' ? window : globalThis);
