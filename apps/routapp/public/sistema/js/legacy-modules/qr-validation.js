/**
 * Módulo F-07: Emisión y validación de pases QR (HMAC-SHA256), lector HID y padrón CSV.
 * Origen: movi-unc-piloto/src/core.jsx (líneas 80-235, 660-735, 1331-1375).
 * Adaptado según docs/INTEGRACION_LEGACY.md.
 */
(function (global) {
  'use strict';

  const K256 = new Uint32Array([
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
  ]);

  const utf8 = (s) => new TextEncoder().encode(String(s || ''));

  function sha256(bytes) {
    const l = bytes.length;
    const bl = ((l + 9 + 63) >> 6) << 6;
    const m = new Uint8Array(bl);
    m.set(bytes);
    m[l] = 0x80;
    const dv = new DataView(m.buffer);
    dv.setUint32(bl - 4, (l * 8) >>> 0);
    dv.setUint32(bl - 8, Math.floor(l / 0x20000000));
    const H = new Uint32Array([
      0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
      0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19
    ]);
    const W = new Uint32Array(64);
    const r = (x, n) => (x >>> n) | (x << (32 - n));

    for (let o = 0; o < bl; o += 64) {
      for (let i = 0; i < 16; i++) W[i] = dv.getUint32(o + i * 4);
      for (let i = 16; i < 64; i++) {
        const s0 = r(W[i - 15], 7) ^ r(W[i - 15], 18) ^ (W[i - 15] >>> 3);
        const s1 = r(W[i - 2], 17) ^ r(W[i - 2], 19) ^ (W[i - 2] >>> 10);
        W[i] = (W[i - 16] + s0 + W[i - 7] + s1) >>> 0;
      }
      let [a, b, c, d, e, f, g, h] = H;
      for (let i = 0; i < 64; i++) {
        const S1 = r(e, 6) ^ r(e, 11) ^ r(e, 25);
        const ch = (e & f) ^ (~e & g);
        const t1 = (h + S1 + ch + K256[i] + W[i]) >>> 0;
        const S0 = r(a, 2) ^ r(a, 13) ^ r(a, 22);
        const mj = (a & b) ^ (a & c) ^ (b & c);
        const t2 = (S0 + mj) >>> 0;
        h = g;
        g = f;
        f = e;
        e = (d + t1) >>> 0;
        d = c;
        c = b;
        b = a;
        a = (t1 + t2) >>> 0;
      }
      H[0] = (H[0] + a) >>> 0;
      H[1] = (H[1] + b) >>> 0;
      H[2] = (H[2] + c) >>> 0;
      H[3] = (H[3] + d) >>> 0;
      H[4] = (H[4] + e) >>> 0;
      H[5] = (H[5] + f) >>> 0;
      H[6] = (H[6] + g) >>> 0;
      H[7] = (H[7] + h) >>> 0;
    }

    const out = new Uint8Array(32);
    const od = new DataView(out.buffer);
    H.forEach((v, i) => od.setUint32(i * 4, v));
    return out;
  }

  function hmac(key, msg) {
    const B = 64;
    let k = utf8(key);
    if (k.length > B) k = sha256(k);
    const kp = new Uint8Array(B);
    kp.set(k);
    const ip = new Uint8Array(B);
    const op = new Uint8Array(B);
    for (let i = 0; i < B; i++) {
      ip[i] = kp[i] ^ 0x36;
      op[i] = kp[i] ^ 0x5c;
    }
    const m = utf8(msg);
    const a = new Uint8Array(B + m.length);
    a.set(ip);
    a.set(m, B);
    const ih = sha256(a);
    const b = new Uint8Array(B + 32);
    b.set(op);
    b.set(ih, B);
    return sha256(b);
  }

  function b64u(bytes) {
    let s = '';
    bytes.forEach((x) => { s += String.fromCharCode(x); });
    return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  function unb64u(str) {
    let s = String(str || '').replace(/-/g, '+').replace(/_/g, '/');
    while (s.length % 4) s += '=';
    const bin = atob(s);
    return Uint8Array.from(bin, (c) => c.charCodeAt(0));
  }

  const normCed = (v) => String(v || '').replace(/\D/g, '');
  const fullName = (u) => `${String((u && u.nombres) || '').trim()} ${String((u && u.apellidos) || '').trim()}`.trim();
  const QR_WINDOW = 30;
  const qrWindow = (ts = Date.now()) => Math.floor(ts / 1000 / QR_WINDOW);

  const PADRON_COLS = ['cedula', 'nombres', 'apellidos', 'rol', 'carrera', 'semestre', 'estatus', 'correo'];
  const COL_ALIAS = {
    cedula: ['cedula', 'cédula', 'ci', 'dni', 'documento', 'id'],
    nombres: ['nombres', 'nombre', 'first_name'],
    apellidos: ['apellidos', 'apellido', 'last_name'],
    rol: ['rol', 'tipo', 'cargo', 'perfil'],
    carrera: ['carrera', 'programa', 'departamento', 'area', 'área'],
    semestre: ['semestre', 'trayecto', 'periodo', 'año'],
    estatus: ['estatus', 'status', 'estado', 'activo'],
    correo: ['correo', 'email', 'e-mail', 'correo_institucional']
  };

  function parseCSV(text) {
    const src = String(text || '');
    const rows = [];
    let row = [];
    let cur = '';
    let q = false;
    const firstLine = src.split('\n')[0] || '';
    const sep = (firstLine.match(/;/g) || []).length > (firstLine.match(/,/g) || []).length ? ';' : ',';

    for (let i = 0; i < src.length; i++) {
      const c = src[i];
      if (q) {
        if (c === '"') {
          if (src[i + 1] === '"') {
            cur += '"';
            i++;
          } else {
            q = false;
          }
        } else {
          cur += c;
        }
      } else if (c === '"') {
        q = true;
      } else if (c === sep) {
        row.push(cur);
        cur = '';
      } else if (c === '\n' || c === '\r') {
        if (c === '\r' && src[i + 1] === '\n') i++;
        row.push(cur);
        if (row.some((x) => x.trim())) rows.push(row);
        row = [];
        cur = '';
      } else {
        cur += c;
      }
    }
    if (cur || row.length) {
      row.push(cur);
      if (row.some((x) => x.trim())) rows.push(row);
    }
    return rows;
  }

  function normalizePadron(records) {
    if (!Array.isArray(records) || !records.length) {
      return { rows: [], missing: PADRON_COLS.slice(), mapped: {} };
    }
    const keys = Object.keys(records[0]);
    const norm = (k) => String(k || '').toLowerCase().trim().replace(/\s+/g, '_');
    const mapped = {};
    PADRON_COLS.forEach((c) => {
      const hit = keys.find((k) => COL_ALIAS[c].includes(norm(k)));
      if (hit) mapped[c] = hit;
    });
    const roleOf = (v) => {
      const s = String(v || '').toLowerCase();
      if (s.startsWith('doc') || s.includes('invest') || s.includes('profe')) return 'pasajero';
      if (s.startsWith('adm') || s.includes('obrer') || s.includes('emple') || s.includes('personal')) return 'administrativo';
      return 'estudiante';
    };
    const rows = records
      .map((r) => {
        const o = {};
        PADRON_COLS.forEach((c) => {
          o[c] = mapped[c] ? String(r[mapped[c]] ?? '').trim() : '';
        });
        o.cedula = normCed(o.cedula);
        o.rol = roleOf(o.rol);
        const e = o.estatus.toLowerCase();
        o.activo = !(e && /(inac|retir|susp|no|false|0|egres)/.test(e));
        return o;
      })
      .filter((o) => o.cedula);

    return {
      rows,
      missing: PADRON_COLS.filter((c) => !mapped[c]),
      mapped
    };
  }

  function toCSV(rows, cols) {
    const esc = (v) => {
      const s = String(v ?? '');
      return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    return [cols.join(','), ...rows.map((r) => cols.map((c) => esc(r[c])).join(','))].join('\n');
  }

  function createHidBuffer() {
    let value = '';
    let last = 0;
    const PREFIXES = ['MUNC1.', 'MUNC2.', 'munc1.', 'munc2.'];
    return {
      reset() {
        value = '';
        last = 0;
      },
      active() {
        return /^MUNC[12]\./i.test(value);
      },
      key(key, now = Date.now()) {
        if (now - last > 1500) value = '';
        last = now;
        if (key === 'Enter') {
          const out = value;
          value = '';
          return /^MUNC[12]\./i.test(out) ? out : null;
        }
        if (typeof key === 'string' && key.length === 1) {
          value += key;
          if (value.length <= 6 && !PREFIXES.some((p) => p.startsWith(value))) {
            value = (key === 'M' || key === 'm') ? key : '';
          }
          if (value.length > 2048) value = '';
        }
        return null;
      }
    };
  }

  function _readTokenStrict(text, { ts = Date.now(), key }) {
    if (String(text || '').length > 2048) {
      return { ok: false, code: 'formato', msg: 'Código demasiado largo.' };
    }
    const parts = String(text || '').trim().split('.');
    if (parts.length !== 3 || !['MUNC2', 'MUNC1'].includes(parts[0])) {
      return { ok: false, code: 'formato', msg: 'El código no corresponde a un pase Movi UNC.' };
    }
    const sig = b64u(hmac(key, parts[1]).slice(0, parts[0] === 'MUNC2' ? 16 : 9));
    if (sig !== parts[2]) {
      return { ok: false, code: 'firma', msg: 'La firma del pase no es válida.' };
    }
    let p;
    try {
      p = JSON.parse(new TextDecoder().decode(unb64u(parts[1])));
    } catch (_) {
      return { ok: false, code: 'formato', msg: 'No se pudo interpretar el pase.' };
    }
    if (!p || typeof p.i !== 'string' || p.i.length > 100) {
      return { ok: false, code: 'formato', msg: 'Identificador de pase no válido.' };
    }
    if (parts[0] === 'MUNC1' && (!Number.isFinite(p.t) || Math.abs(qrWindow(ts) - p.t) > 2)) {
      return { ok: false, code: 'vencido', p, msg: 'Pase anterior vencido. Abre tu nuevo QR personal.' };
    }
    if (parts[0] === 'MUNC2' && (p.v !== 2 || !/^UNC-[A-Za-z0-9_-]{16}$/.test(p.i))) {
      return { ok: false, code: 'formato', p, msg: 'Formato de pase MUNC2 inválido.' };
    }
    return { ok: true, version: parts[0], payload: p };
  }

  const MoviQR = {
    secretKey: 'MOVI-UNC-PILOTO-DEMO-2026',

    configure({ secretKey } = {}) {
      if (typeof secretKey === 'string' && secretKey.trim()) {
        this.secretKey = secretKey.trim();
      }
      return this;
    },

    sha256,
    hmac,
    parseCSV,
    normalizePadron,
    toCSV,
    createHidBuffer,

    normalizeRawScan(raw) {
      let s = String(raw || '').replace(/[\r\n\t]+/g, '').trim();
      if (!s) return '';
      if (/^munc[12]\./.test(s)) {
        s = s.replace(/[a-zA-Z]/g, (ch) => (ch === ch.toUpperCase() ? ch.toLowerCase() : ch.toUpperCase()));
      }
      s = s.replace(/'/g, '-').replace(/[¿?]/g, '_').replace(/´/g, '-');
      return s;
    },

    credentialId(u) {
      return 'UNC-' + b64u(sha256(utf8('UNC|' + normCed(u && u.cedula))).slice(0, 12));
    },

    makeToken(u, secretKey) {
      const key = secretKey || this.secretKey;
      const payload = {
        v: 2,
        i: this.credentialId(u)
      };
      const fn = fullName(u);
      const ced = normCed(u && u.cedula);
      if (fn) payload.n = fn;
      if (ced) payload.c = ced;
      if (u && u.rol) payload.r = u.rol;
      const body = b64u(utf8(JSON.stringify(payload)));
      return 'MUNC2.' + body + '.' + b64u(hmac(key, body).slice(0, 16));
    },

    readToken(text, { ts = Date.now(), secretKey } = {}) {
      const key = secretKey || this.secretKey;
      const rawTrimmed = String(text || '').trim();
      const first = _readTokenStrict(rawTrimmed, { ts, key });
      if (first.ok) return first;

      const normalized = this.normalizeRawScan(text);
      if (normalized && normalized !== rawTrimmed) {
        const second = _readTokenStrict(normalized, { ts, key });
        if (second.ok) {
          return Object.assign({}, second, {
            normalized: true,
            rawNormalized: normalized
          });
        }
      }
      return first;
    },

    attachHidScanner({ onScan, target, allowFocusedInputId } = {}) {
      const doc = target || (typeof document !== 'undefined' ? document : null);
      if (!doc || typeof doc.addEventListener !== 'function') return () => {};
      const buf = createHidBuffer();
      const allowedIds = Array.isArray(allowFocusedInputId)
        ? allowFocusedInputId.filter(Boolean)
        : (typeof allowFocusedInputId === 'string' && allowFocusedInputId ? [allowFocusedInputId] : []);
      const handler = (ev) => {
        const tag = ev.target && ev.target.tagName;
        const targetId = ev.target && ev.target.id;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') {
          if (!targetId || !allowedIds.includes(targetId)) return;
        }
        const scanned = buf.key(ev.key);
        if (scanned) {
          if (targetId && allowedIds.includes(targetId) && typeof ev.preventDefault === 'function') {
            ev.preventDefault();
          }
          const parsed = this.readToken(scanned);
          if (typeof onScan === 'function') onScan(parsed, scanned);
          try {
            if (typeof global.dispatchEvent === 'function' && typeof CustomEvent === 'function') {
              global.dispatchEvent(new CustomEvent('movi:qr-scanned', { detail: { raw: scanned, parsed } }));
            }
          } catch (_) {}
        }
      };
      doc.addEventListener('keydown', handler);
      return () => doc.removeEventListener('keydown', handler);
    }
  };

  global.MoviLegacy = Object.assign(global.MoviLegacy || {}, { qr: MoviQR });
})(typeof window !== 'undefined' ? window : globalThis);
