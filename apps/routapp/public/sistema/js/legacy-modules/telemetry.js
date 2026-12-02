/**
 * Módulo F-04: Cola local, sincronización de lotes de telemetría y receptor BLE BUS_GPS (ESP32 + NEO-M8N).
 * Origen: movi-unc-piloto (src/gps-ble.jsx + scripts/telemetry.cjs) y rutapp-organizado-fix.html.
 * Adaptado según docs/INTEGRACION_LEGACY.md.
 */
(function (global) {
  'use strict';

  const BUS_GPS_BLE_NAME = 'BUS_GPS';
  const BUS_GPS_SERVICE_UUID = '6e400001-b5a3-f393-e0a9-e50e24dcca9e';
  const BUS_GPS_TX_CHAR_UUID = '6e400003-b5a3-f393-e0a9-e50e24dcca9e';

  const BUS_GPS_FLAGS = Object.freeze({
    0: 'SIN FIX',
    1: 'FIX OK',
    2: 'ALTA PRECISIÓN'
  });

  function crc8Dallas(bytes) {
    let crc = 0;
    for (let i = 0; i < bytes.length; i++) {
      crc ^= bytes[i] & 0xff;
      for (let bit = 0; bit < 8; bit++) {
        crc = (crc & 0x01) ? ((crc >>> 1) ^ 0x8c) : (crc >>> 1);
      }
    }
    return crc & 0xff;
  }

  function decodeBusGpsPacket(input) {
    let view;
    let bytes;
    if (input instanceof DataView) {
      view = input;
      bytes = new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
    } else if (input instanceof Uint8Array) {
      bytes = input;
      view = new DataView(input.buffer, input.byteOffset, input.byteLength);
    } else if (ArrayBuffer.isView(input)) {
      bytes = new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
      view = new DataView(input.buffer, input.byteOffset, input.byteLength);
    } else {
      return { ok: false, error: 'formato' };
    }

    if (bytes.length !== 15) {
      return { ok: false, error: 'longitud', length: bytes.length };
    }

    const expectedCrc = crc8Dallas(bytes.subarray(0, 14));
    if (bytes[14] !== expectedCrc) {
      return { ok: false, error: 'crc', expected: expectedCrc, received: bytes[14] };
    }

    const flag = view.getUint8(0);
    const latI = view.getInt32(1, true);
    const lonI = view.getInt32(5, true);
    const velU = view.getUint16(9, true);
    const rumboU = view.getUint16(11, true);
    const seq = view.getUint8(13);

    const tieneFix = flag > 0;
    const lat = tieneFix ? latI / 1e7 : null;
    const lon = tieneFix ? lonI / 1e7 : null;
    const speedKmh = tieneFix ? velU / 10 : 0;
    const speed = tieneFix ? speedKmh / 3.6 : 0;
    const heading = tieneFix ? rumboU / 10 : 0;
    const acc = flag === 2 ? 3 : flag === 1 ? 10 : null;

    return {
      ok: true,
      tieneFix,
      flag,
      estado: BUS_GPS_FLAGS[flag] || ('FLAG ' + flag),
      lat,
      lon,
      speedKmh,
      speed,
      heading,
      acc,
      seq
    };
  }

  function encodeBusGpsPacket({ flag = 2, lat = 0, lon = 0, speedKmh = 0, heading = 0, seq = 0 } = {}) {
    const bytes = new Uint8Array(15);
    const view = new DataView(bytes.buffer);
    const safeFlag = (Number(flag) || 0) & 0xff;
    const latI = Math.round((Number.isFinite(Number(lat)) ? Number(lat) : 0) * 1e7);
    const lonI = Math.round((Number.isFinite(Number(lon)) ? Number(lon) : 0) * 1e7);
    const velU = Math.min(65535, Math.round(Math.max(0, Number.isFinite(Number(speedKmh)) ? Number(speedKmh) : 0) * 10));
    const normHeading = ((((Number.isFinite(Number(heading)) ? Number(heading) : 0) % 360) + 360) % 360);
    const rumboU = Math.min(65535, Math.round(normHeading * 10));
    const safeSeq = (Number(seq) || 0) & 0xff;

    view.setUint8(0, safeFlag);
    view.setInt32(1, latI, true);
    view.setInt32(5, lonI, true);
    view.setUint16(9, velU, true);
    view.setUint16(11, rumboU, true);
    view.setUint8(13, safeSeq);
    bytes[14] = crc8Dallas(bytes.subarray(0, 14));
    return bytes;
  }

  function resolveApiUrl(path, apiBaseUrl) {
    const base = typeof apiBaseUrl === 'string'
      ? apiBaseUrl
      : (global.MoviLegacy && global.MoviLegacy.api && typeof global.MoviLegacy.api.baseUrl === 'string'
        ? global.MoviLegacy.api.baseUrl
        : '');
    const cleanBase = base.replace(/\/+$/, '');
    return cleanBase ? `${cleanBase}${path}` : path;
  }

  function sanitizeBatchRecord(item) {
    const rec = {
      unit_id: item.unit_id,
      event_type: item.event_type,
      payload: item.payload,
      recorded_at: item.recorded_at
    };
    if (item.user_id !== undefined) rec.user_id = item.user_id;
    if (item.route_id !== undefined) rec.route_id = item.route_id;
    return rec;
  }

  function emitWindowEvent(name, detail) {
    try {
      if (typeof global.dispatchEvent === 'function' && typeof CustomEvent === 'function') {
        global.dispatchEvent(new CustomEvent(name, { detail }));
      }
    } catch (_) {}
  }

  const MAX_OFFLINE_QUEUE = 500;
  const LIVE_UPLOAD_THROTTLE_MS = 1500;

  const _ble = {
    connected: false,
    connecting: false,
    deviceName: '',
    estado: 'Desconectado',
    seq: null,
    unitId: 'U-01',
    routeName: 'R1',
    packetsRx: 0,
    packetsUploaded: 0,
    crcErrors: 0,
    lastFix: null,
    lastUploadOk: null,
    lastUploadAt: null,
    lastUploadError: null,
    lastPacketHex: '',
    device: null,
    characteristic: null,
    handler: null,
    disconnectHandler: null,
    listeners: new Set()
  };

  let _autoFlushTimer = null;
  let _lastLiveTriggerAt = 0;

  function toHexString(input) {
    try {
      let bytes;
      if (input instanceof DataView) {
        bytes = new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
      } else if (input instanceof Uint8Array) {
        bytes = input;
      } else if (ArrayBuffer.isView(input)) {
        bytes = new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
      } else {
        return '';
      }
      return Array.from(bytes, (b) => b.toString(16).padStart(2, '0').toUpperCase()).join(' ');
    } catch (_) {
      return '';
    }
  }

  const MoviTelemetry = {
    BUS_GPS_BLE_NAME,
    BUS_GPS_SERVICE_UUID,
    BUS_GPS_TX_CHAR_UUID,
    BUS_GPS_FLAGS,
    crc8Dallas,
    encodeBusGpsPacket,
    decodeBusGpsPacket,

    queue: [],
    liveUnits: Object.create(null),

    enqueue(eventRecord) {
      if (this.queue.length >= MAX_OFFLINE_QUEUE) {
        this.queue.shift();
      }
      this.queue.push({ ...eventRecord });
      return this.queue.length;
    },

    async sendLiveFix(record, apiBaseUrl) {
      if (!record || !record.unit_id || !Number.isFinite(record.lat) || !Number.isFinite(record.lon)) {
        return { ok: false, error: 'INVALID_RECORD' };
      }

      const payload = {
        unit_id: String(record.unit_id),
        lat: record.lat,
        lon: record.lon,
        speed_ms: Number.isFinite(record.speed_ms) ? record.speed_ms : 0,
        speed_kmh: Number.isFinite(record.speed_kmh) ? record.speed_kmh : 0,
        heading: Number.isFinite(record.heading) ? record.heading : 0,
        accuracy_m: Number.isFinite(record.accuracy_m) ? record.accuracy_m : null,
        src: record.src || 'ble_bus_gps',
        hardware: record.hardware || 'BUS_GPS',
        route_name: record.route_name || null,
        seq: Number.isFinite(record.seq) ? record.seq : null,
        recorded_at: record.recorded_at || new Date().toISOString()
      };

      if (typeof fetch !== 'function') {
        this.enqueue({
          unit_id: payload.unit_id,
          event_type: 'gps_fix',
          payload,
          recorded_at: payload.recorded_at
        });
        _ble.lastUploadOk = false;
        _ble.lastUploadError = 'FETCH_UNAVAILABLE';
        this._emitBleState();
        emitWindowEvent('movi:gps-upload', {
          ok: false,
          mode: 'local-demo',
          unit_id: payload.unit_id,
          record: payload,
          error: 'FETCH_UNAVAILABLE',
          queueSize: this.queue.length,
          at: Date.now()
        });
        return { ok: false, mode: 'local-demo', error: 'FETCH_UNAVAILABLE' };
      }

      const url = resolveApiUrl('/api/gps/fix', apiBaseUrl);
      try {
        const res = await fetch(url, {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
        const data = await res.json().catch(() => ({ ok: true }));
        const now = Date.now();
        _ble.packetsUploaded += 1;
        _ble.lastUploadOk = true;
        _ble.lastUploadAt = now;
        _ble.lastUploadError = null;
        this._emitBleState();
        emitWindowEvent('movi:gps-upload', {
          ok: true,
          mode: 'live',
          unit_id: payload.unit_id,
          record: payload,
          response: data,
          queueSize: this.queue.length,
          at: now
        });
        return { ok: true, data };
      } catch (err) {
        const errMsg = (err && err.message) ? err.message : 'NETWORK_ERROR';
        this.enqueue({
          unit_id: payload.unit_id,
          event_type: 'gps_fix',
          payload,
          recorded_at: payload.recorded_at
        });
        _ble.lastUploadOk = false;
        _ble.lastUploadError = errMsg;
        this._emitBleState();
        emitWindowEvent('movi:gps-upload', {
          ok: false,
          mode: 'live',
          unit_id: payload.unit_id,
          record: payload,
          error: errMsg,
          queueSize: this.queue.length,
          at: Date.now()
        });
        return { ok: false, error: errMsg };
      }
    },

    pushLivePosition(unitId, fix) {
      if (!unitId || !fix || !Number.isFinite(fix.lat) || !Number.isFinite(fix.lon)) return null;
      if (fix.lat < -90 || fix.lat > 90 || fix.lon < -180 || fix.lon > 180) return null;

      const record = {
        unit_id: String(unitId),
        lat: fix.lat,
        lon: fix.lon,
        speed_ms: Number.isFinite(fix.speed) ? fix.speed : (Number.isFinite(fix.speedKmh) ? fix.speedKmh / 3.6 : 0),
        speed_kmh: Number.isFinite(fix.speedKmh) ? fix.speedKmh : (Number.isFinite(fix.speed) ? fix.speed * 3.6 : 0),
        heading: Number.isFinite(fix.heading) ? fix.heading : 0,
        accuracy_m: Number.isFinite(fix.acc) ? fix.acc : (Number.isFinite(fix.accuracy_m) ? fix.accuracy_m : null),
        src: fix.src || 'gps',
        hardware: fix.hardware || null,
        route_name: fix.routeName || fix.route_name || null,
        seq: Number.isFinite(fix.seq) ? fix.seq : null,
        recorded_at: new Date(fix.ts || Date.now()).toISOString()
      };

      this.liveUnits[record.unit_id] = record;
      _ble.lastFix = record;
      emitWindowEvent('movi:gps-fix', record);

      const now = Date.now();
      const shouldSendLive = fix.autoSend !== false && (_lastLiveTriggerAt === 0 || (now - _lastLiveTriggerAt) >= LIVE_UPLOAD_THROTTLE_MS);
      if (shouldSendLive) {
        _lastLiveTriggerAt = now;
        this.sendLiveFix(record).catch(() => {});
      } else {
        this.enqueue({
          unit_id: record.unit_id,
          event_type: 'gps_fix',
          payload: record,
          recorded_at: record.recorded_at
        });
        this._emitBleState();
      }
      return record;
    },

    getLiveUnits() {
      return Object.values(this.liveUnits);
    },

    async flushBatch(apiBaseUrl) {
      if (!this.queue.length) return { flushed: 0 };
      const batch = this.queue.splice(0, this.queue.length);
      if (typeof fetch !== 'function') {
        return { flushed: batch.length, mode: 'local-demo', batch: batch.map(sanitizeBatchRecord) };
      }

      const records = batch.map(sanitizeBatchRecord);
      const url = resolveApiUrl('/api/telemetry/batch', apiBaseUrl);

      try {
        const res = await fetch(url, {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ records })
        });
        if (!res.ok) {
          throw new Error(`Telemetry sync failed: ${res.status}`);
        }
        const data = await res.json().catch(() => ({ ok: true, flushed: records.length }));
        const now = Date.now();
        _ble.packetsUploaded += records.length;
        _ble.lastUploadOk = true;
        _ble.lastUploadAt = now;
        _ble.lastUploadError = null;
        this._emitBleState();
        emitWindowEvent('movi:gps-upload', {
          ok: true,
          mode: 'batch',
          count: records.length,
          response: data,
          queueSize: this.queue.length,
          at: now
        });
        return data;
      } catch (err) {
        this.queue.unshift(...batch);
        const errMsg = (err && err.message) ? err.message : 'BATCH_SYNC_FAILED';
        _ble.lastUploadOk = false;
        _ble.lastUploadError = errMsg;
        this._emitBleState();
        emitWindowEvent('movi:gps-upload', {
          ok: false,
          mode: 'batch',
          count: batch.length,
          error: errMsg,
          queueSize: this.queue.length,
          at: Date.now()
        });
        throw err;
      }
    },

    startAutoFlush(intervalMs = 15000, apiBaseUrl) {
      this.stopAutoFlush();
      _autoFlushTimer = setInterval(() => {
        if (this.queue.length) {
          this.flushBatch(apiBaseUrl).catch(() => {});
        }
      }, Math.max(2000, Number(intervalMs) || 15000));
      if (_autoFlushTimer && typeof _autoFlushTimer.unref === 'function') {
        _autoFlushTimer.unref();
      }
      return _autoFlushTimer;
    },

    stopAutoFlush() {
      if (_autoFlushTimer) {
        clearInterval(_autoFlushTimer);
        _autoFlushTimer = null;
      }
    },

    // --- Web Bluetooth BUS_GPS ---
    getBusGpsBleState() {
      return {
        connected: _ble.connected,
        connecting: _ble.connecting,
        deviceName: _ble.deviceName,
        estado: _ble.estado,
        seq: _ble.seq,
        unitId: _ble.unitId,
        routeName: _ble.routeName,
        packetsRx: _ble.packetsRx,
        packetsUploaded: _ble.packetsUploaded,
        crcErrors: _ble.crcErrors,
        lastFix: _ble.lastFix,
        lastUploadOk: _ble.lastUploadOk,
        lastUploadAt: _ble.lastUploadAt,
        lastUploadError: _ble.lastUploadError,
        lastPacketHex: _ble.lastPacketHex,
        queueSize: this.queue.length
      };
    },

    isBusGpsBleConnected() {
      return _ble.connected;
    },

    subscribeBle(fn) {
      if (typeof fn !== 'function') return () => {};
      _ble.listeners.add(fn);
      try { fn(this.getBusGpsBleState()); } catch (_) {}
      return () => { _ble.listeners.delete(fn); };
    },

    _emitBleState() {
      const snap = this.getBusGpsBleState();
      _ble.listeners.forEach((fn) => {
        try { fn(snap); } catch (_) {}
      });
      emitWindowEvent('movi:ble-state', snap);
    },

    _handleBusGpsPacket(packetBytes, { unitId = 'U-01', routeName = 'R1', onFix = null, src = 'ble_bus_gps', hardware = 'BUS_GPS' } = {}) {
      _ble.lastPacketHex = toHexString(packetBytes);
      const parsed = decodeBusGpsPacket(packetBytes);
      if (!parsed.ok) {
        _ble.crcErrors += 1;
        this._emitBleState();
        return { ok: false, parsed, record: null };
      }

      _ble.packetsRx += 1;
      _ble.unitId = String(unitId || 'U-01');
      _ble.routeName = routeName || 'R1';
      _ble.estado = parsed.estado;
      _ble.seq = parsed.seq;

      if (!parsed.tieneFix || parsed.lat === null || parsed.lon === null) {
        this._emitBleState();
        return { ok: true, parsed, record: null };
      }

      const record = this.pushLivePosition(unitId, {
        lat: parsed.lat,
        lon: parsed.lon,
        heading: parsed.heading,
        speed: parsed.speed,
        speedKmh: parsed.speedKmh,
        acc: parsed.acc,
        seq: parsed.seq,
        routeName,
        ts: Date.now(),
        src,
        hardware
      });
      this._emitBleState();
      if (typeof onFix === 'function' && record) {
        try { onFix(record); } catch (_) {}
      }
      return { ok: true, parsed, record };
    },

    injectSimulatedBlePacket(packetBytes, { unitId = 'U-01', routeName = 'R1', onFix = null } = {}) {
      return this._handleBusGpsPacket(packetBytes, {
        unitId,
        routeName,
        onFix,
        src: 'ble_bus_gps',
        hardware: 'BUS_GPS'
      });
    },

    async disconnectBusGpsBle() {
      try {
        if (_ble.characteristic && _ble.handler) {
          _ble.characteristic.removeEventListener('characteristicvaluechanged', _ble.handler);
          try { await _ble.characteristic.stopNotifications(); } catch (_) {}
        }
        if (_ble.device && _ble.disconnectHandler) {
          _ble.device.removeEventListener('gattserverdisconnected', _ble.disconnectHandler);
        }
        if (_ble.device && _ble.device.gatt && _ble.device.gatt.connected) {
          _ble.device.gatt.disconnect();
        }
      } finally {
        _ble.connected = false;
        _ble.connecting = false;
        _ble.deviceName = '';
        _ble.estado = 'Desconectado';
        _ble.seq = null;
        _ble.device = null;
        _ble.characteristic = null;
        _ble.handler = null;
        _ble.disconnectHandler = null;
        this._emitBleState();
      }
    },

    async connectBusGpsBle({ unitId = 'U-01', routeName = 'R1', onFix = null } = {}) {
      if (typeof navigator === 'undefined' || !navigator.bluetooth) {
        return { ok: false, error: 'WEB_BLUETOOTH_UNSUPPORTED' };
      }
      if (_ble.connecting) return { ok: false, error: 'ALREADY_CONNECTING' };
      _ble.connecting = true;
      _ble.unitId = String(unitId || 'U-01');
      _ble.routeName = routeName || 'R1';
      _ble.estado = 'Buscando BUS_GPS...';
      this._emitBleState();

      try {
        const device = await navigator.bluetooth.requestDevice({
          filters: [{ namePrefix: BUS_GPS_BLE_NAME }],
          optionalServices: [BUS_GPS_SERVICE_UUID]
        });
        const server = await device.gatt.connect();
        const service = await server.getPrimaryService(BUS_GPS_SERVICE_UUID);
        const characteristic = await service.getCharacteristic(BUS_GPS_TX_CHAR_UUID);

        const onPacket = (event) => {
          this._handleBusGpsPacket(event.target.value, {
            unitId: _ble.unitId,
            routeName: _ble.routeName,
            onFix,
            src: 'ble_bus_gps',
            hardware: 'BUS_GPS'
          });
        };

        const onDisconnect = () => {
          _ble.connected = false;
          _ble.connecting = false;
          _ble.estado = 'Desconectado';
          this._emitBleState();
        };

        characteristic.addEventListener('characteristicvaluechanged', onPacket);
        device.addEventListener('gattserverdisconnected', onDisconnect);
        await characteristic.startNotifications();

        _ble.device = device;
        _ble.characteristic = characteristic;
        _ble.handler = onPacket;
        _ble.disconnectHandler = onDisconnect;
        _ble.connected = true;
        _ble.connecting = false;
        _ble.deviceName = device.name || BUS_GPS_BLE_NAME;
        _ble.estado = 'Conectado · esperando fix';
        this.startAutoFlush(10000);
        this._emitBleState();
        return { ok: true, state: this.getBusGpsBleState() };
      } catch (err) {
        _ble.connected = false;
        _ble.connecting = false;
        _ble.estado = 'Desconectado';
        this._emitBleState();
        return { ok: false, error: (err && err.name) || 'BLE_CONNECT_FAILED' };
      }
    },

    bindDeclarativeActions(root) {
      const target = root || (typeof document !== 'undefined' ? document : null);
      if (!target || typeof target.addEventListener !== 'function') return;
      target.addEventListener('click', (ev) => {
        const el = ev.target && typeof ev.target.closest === 'function' ? ev.target.closest('[data-legacy-ble]') : null;
        if (!el) return;
        const action = el.getAttribute('data-legacy-ble');
        const unitId = el.getAttribute('data-unit-id') || 'U-01';
        const routeName = el.getAttribute('data-route-name') || 'R1';
        if (action === 'toggle') {
          if (this.isBusGpsBleConnected()) this.disconnectBusGpsBle();
          else this.connectBusGpsBle({ unitId, routeName });
        }
      });
    }
  };

  MoviTelemetry.bindDeclarativeActions();
  global.MoviLegacy = Object.assign(global.MoviLegacy || {}, { telemetry: MoviTelemetry });
})(typeof window !== 'undefined' ? window : globalThis);
