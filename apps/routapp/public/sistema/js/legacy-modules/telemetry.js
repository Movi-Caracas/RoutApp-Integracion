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

  function emitWindowEvent(name, detail) {
    try {
      if (typeof global.dispatchEvent === 'function' && typeof CustomEvent === 'function') {
        global.dispatchEvent(new CustomEvent(name, { detail }));
      }
    } catch (_) {}
  }

  const _ble = {
    connected: false,
    connecting: false,
    deviceName: '',
    estado: 'Desconectado',
    seq: null,
    device: null,
    characteristic: null,
    handler: null,
    disconnectHandler: null,
    listeners: new Set()
  };

  let _autoFlushTimer = null;

  const MoviTelemetry = {
    BUS_GPS_BLE_NAME,
    BUS_GPS_SERVICE_UUID,
    BUS_GPS_TX_CHAR_UUID,
    BUS_GPS_FLAGS,
    crc8Dallas,
    decodeBusGpsPacket,

    queue: [],
    liveUnits: Object.create(null),

    enqueue(eventRecord) {
      this.queue.push({ ...eventRecord, queuedAt: new Date().toISOString() });
      return this.queue.length;
    },

    pushLivePosition(unitId, fix) {
      if (!unitId || !fix || !Number.isFinite(fix.lat) || !Number.isFinite(fix.lon)) return null;
      const record = {
        unit_id: String(unitId),
        lat: fix.lat,
        lon: fix.lon,
        speed_ms: Number.isFinite(fix.speed) ? fix.speed : (Number.isFinite(fix.speedKmh) ? fix.speedKmh / 3.6 : 0),
        speed_kmh: Number.isFinite(fix.speedKmh) ? fix.speedKmh : (Number.isFinite(fix.speed) ? fix.speed * 3.6 : 0),
        heading: Number.isFinite(fix.heading) ? fix.heading : 0,
        accuracy_m: Number.isFinite(fix.acc) ? fix.acc : null,
        src: fix.src || 'gps',
        hardware: fix.hardware || null,
        recorded_at: new Date(fix.ts || Date.now()).toISOString()
      };
      this.liveUnits[record.unit_id] = record;
      this.enqueue({
        unit_id: record.unit_id,
        event_type: 'gps_fix',
        payload: record,
        recorded_at: record.recorded_at
      });
      emitWindowEvent('movi:gps-fix', record);
      return record;
    },

    getLiveUnits() {
      return Object.values(this.liveUnits);
    },

    async flushBatch(apiBaseUrl) {
      if (!this.queue.length) return { flushed: 0 };
      const batch = this.queue.splice(0, this.queue.length);
      const base = apiBaseUrl || (global.MoviLegacy && global.MoviLegacy.api && global.MoviLegacy.api.baseUrl) || '';
      if (!base) return { flushed: batch.length, mode: 'local-demo', batch };
      const res = await fetch(`${base.replace(/\/+$/, '')}/api/telemetry/batch`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ records: batch })
      });
      if (!res.ok) {
        this.queue.unshift(...batch);
        throw new Error(`Telemetry sync failed: ${res.status}`);
      }
      return res.json();
    },

    startAutoFlush(intervalMs = 15000, apiBaseUrl = '') {
      this.stopAutoFlush();
      _autoFlushTimer = setInterval(() => {
        if (this.queue.length) {
          this.flushBatch(apiBaseUrl).catch(() => {});
        }
      }, Math.max(2000, Number(intervalMs) || 15000));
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
        seq: _ble.seq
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

    async connectBusGpsBle({ unitId = 'U-01', onFix = null } = {}) {
      if (typeof navigator === 'undefined' || !navigator.bluetooth) {
        return { ok: false, error: 'WEB_BLUETOOTH_UNSUPPORTED' };
      }
      if (_ble.connecting) return { ok: false, error: 'ALREADY_CONNECTING' };
      _ble.connecting = true;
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
          const parsed = decodeBusGpsPacket(event.target.value);
          if (!parsed.ok) return;
          _ble.estado = parsed.estado;
          _ble.seq = parsed.seq;
          this._emitBleState();
          if (!parsed.tieneFix || parsed.lat === null || parsed.lon === null) return;
          const record = this.pushLivePosition(unitId, {
            lat: parsed.lat,
            lon: parsed.lon,
            heading: parsed.heading,
            speed: parsed.speed,
            speedKmh: parsed.speedKmh,
            acc: parsed.acc,
            ts: Date.now(),
            src: 'gps',
            hardware: 'BUS_GPS'
          });
          if (typeof onFix === 'function' && record) onFix(record);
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
        if (action === 'toggle') {
          if (this.isBusGpsBleConnected()) this.disconnectBusGpsBle();
          else this.connectBusGpsBle({ unitId });
        }
      });
    }
  };

  MoviTelemetry.bindDeclarativeActions();
  global.MoviLegacy = Object.assign(global.MoviLegacy || {}, { telemetry: MoviTelemetry });
})(typeof window !== 'undefined' ? window : globalThis);
