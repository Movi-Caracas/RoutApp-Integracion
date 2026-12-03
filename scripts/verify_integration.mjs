/**
 * Script de verificación E2E del Gateway Unificado RoutApp.
 * Usa fetch nativo de Node (cero dependencias) contra http://127.0.0.1:8000.
 */

const BASE_URL = (process.env.ROUTAPP_GATEWAY_URL || 'http://127.0.0.1:8000').replace(/\/+$/, '');

function assert(condition, message) {
  if (!condition) {
    throw new Error(message);
  }
}

class CookieJar {
  constructor() {
    this.cookies = new Map();
  }

  updateFromResponse(res) {
    const setCookies = typeof res.headers.getSetCookie === 'function'
      ? res.headers.getSetCookie()
      : (res.headers.get('set-cookie') ? [res.headers.get('set-cookie')] : []);

    for (const raw of setCookies) {
      if (!raw) continue;
      const [pair] = raw.split(';');
      const eq = pair.indexOf('=');
      if (eq === -1) continue;
      const name = pair.slice(0, eq).trim();
      const val = pair.slice(eq + 1).trim();
      if (!val || /max-age=0/i.test(raw)) {
        this.cookies.delete(name);
      } else {
        this.cookies.set(name, val);
      }
    }
  }

  header() {
    if (!this.cookies.size) return '';
    return Array.from(this.cookies.entries())
      .map(([k, v]) => `${k}=${v}`)
      .join('; ');
  }
}

async function request(path, { method = 'GET', body, jar, headers: extraHeaders } = {}) {
  const headers = { Accept: 'application/json', ...(extraHeaders || {}) };
  const cookieHeader = jar?.header();
  if (cookieHeader) headers.Cookie = cookieHeader;
  let payload;
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }

  const res = await fetch(`${BASE_URL}${path}`, {
    method,
    headers,
    body: payload,
  });
  jar?.updateFromResponse(res);

  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }
  return { status: res.status, ok: res.ok, json, text };
}

async function runCheck(name, fn) {
  try {
    await fn();
    console.log(`[PASS] ${name}`);
    return true;
  } catch (err) {
    console.error(`[FAIL] ${name}: ${err instanceof Error ? err.message : String(err)}`);
    return false;
  }
}

async function main() {
  console.log(`Verificando Gateway RoutApp en ${BASE_URL} ...`);
  const results = [];

  // 1. Health endpoints
  results.push(await runCheck('1. GET /api/health y GET /api/salud -> 200', async () => {
    const h = await request('/api/health');
    assert(h.status === 200 && h.json?.ok === true, `/api/health devolvió ${h.status}: ${h.text}`);
    const s = await request('/api/salud');
    assert(s.status === 200 && s.json?.estado === 'ok', `/api/salud devolvió ${s.status}: ${s.text}`);
  }));

  // 2. Login Parada (es_parada === true)
  const paradaJar = new CookieJar();
  results.push(await runCheck('2. Login parada@routapp.ve -> es_parada=true, /parada y cookie en /api/auth/me', async () => {
    const login = await request('/api/auth/login', {
      method: 'POST',
      body: { correo: 'parada@routapp.ve', password: 'Parada2026!' },
      jar: paradaJar,
    });
    assert(login.status === 200 && login.json?.ok === true, `Login parada falló (${login.status}): ${login.text}`);
    assert(login.json?.user?.es_parada === true, `Se esperaba es_parada === true, recibido: ${login.json?.user?.es_parada}`);
    assert(login.json?.redirect_to === '/parada', `Se esperaba redirect_to === '/parada', recibido: ${login.json?.redirect_to}`);
    assert(paradaJar.cookies.has('routapp_session'), 'No se recibió cookie routapp_session');

    const me = await request('/api/auth/me', { jar: paradaJar });
    assert(me.status === 200 && me.json?.authenticated === true, `/api/auth/me falló (${me.status}): ${me.text}`);
    assert(me.json?.user?.es_parada === true, 'GET /api/auth/me no conservó es_parada === true');
  }));

  // 3. Login Pasajero (es_parada === false)
  const sistemaJar = new CookieJar();
  results.push(await runCheck('3. Login pasajero@routapp.ve -> es_parada=false, /sistema', async () => {
    const login = await request('/api/auth/login', {
      method: 'POST',
      body: { correo: 'pasajero@routapp.ve', password: 'RoutApp2026!' },
      jar: sistemaJar,
    });
    assert(login.status === 200 && login.json?.ok === true, `Login pasajero falló (${login.status}): ${login.text}`);
    assert(login.json?.user?.es_parada === false, `Se esperaba es_parada === false, recibido: ${login.json?.user?.es_parada}`);
    assert(login.json?.redirect_to === '/sistema', `Se esperaba redirect_to === '/sistema', recibido: ${login.json?.redirect_to}`);
  }));

  // 4. Parada APIs
  results.push(await runCheck('4. Parada APIs (/api/rutas, /api/dolar/oficial, /api/chat)', async () => {
    const rutas = await request('/api/rutas?destino=la_hoyada&modo=bus', { jar: paradaJar });
    assert(rutas.status === 200 && rutas.json, `/api/rutas devolvió ${rutas.status}: ${rutas.text}`);

    const dolar = await request('/api/dolar/oficial', { jar: paradaJar });
    assert(dolar.status === 200 && dolar.json, `/api/dolar/oficial devolvió ${dolar.status}: ${dolar.text}`);

    const chat = await request('/api/chat', {
      method: 'POST',
      jar: paradaJar,
      body: {
        surface: 'parada',
        mensajes: [{ role: 'user', content: 'Hola, cómo llego a Chacao?' }],
      },
    });
    assert(chat.status === 200 && typeof chat.json?.respuesta === 'string' && chat.json.respuesta.length > 0,
      `/api/chat devolvió ${chat.status}: ${chat.text}`);
  }));

  // 5. Sistema APIs
  results.push(await runCheck('5. Sistema APIs (/api/routes, /api/ai/assist)', async () => {
    const routes = await request('/api/routes', { jar: sistemaJar });
    assert(routes.status === 200 && Array.isArray(routes.json?.routes), `/api/routes devolvió ${routes.status}: ${routes.text}`);

    const assist = await request('/api/ai/assist', {
      method: 'POST',
      jar: sistemaJar,
      body: { message: 'Cómo pago el pasaje con QR?' },
    });
    assert(assist.status === 200 && typeof assist.json?.answer === 'string',
      `/api/ai/assist devolvió ${assist.status}: ${assist.text}`);
  }));

  // 6. Logout -> authenticated: false
  results.push(await runCheck('6. POST /api/auth/logout -> GET /api/auth/me authenticated: false', async () => {
    const out = await request('/api/auth/logout', { method: 'POST', jar: paradaJar, body: {} });
    assert(out.status === 200 && out.json?.ok === true, `/api/auth/logout devolvió ${out.status}: ${out.text}`);

    const meAfter = await request('/api/auth/me', { jar: paradaJar });
    assert(meAfter.status === 200 && meAfter.json?.authenticated === false,
      `Se esperaba authenticated === false tras logout, recibido: ${meAfter.text}`);
  }));

  // 7. Parada Admin APIs (401 sin token, login 200, analitica y users 200)
  results.push(await runCheck('7. Parada Admin APIs (/api/admin/login, /api/admin/analitica, /api/admin/users)', async () => {
    const unauth = await request('/api/admin/analitica');
    assert(unauth.status === 401, `Se esperaba 401 sin token, recibido: ${unauth.status}`);

    const usuario = process.env.TOTEM_ADMIN_USER || 'analista';
    const clave = process.env.TOTEM_ADMIN_PASSWORD || 'analista1';
    const login = await request('/api/admin/login', {
      method: 'POST',
      body: { usuario, clave, code: '' },
    });
    assert(login.status === 200 && typeof login.json?.token === 'string' && login.json.token.length > 0,
      `POST /api/admin/login devolvió ${login.status}: ${login.text}`);

    const authHeaders = { Authorization: `Bearer ${login.json.token}` };
    const analitica = await request('/api/admin/analitica', { headers: authHeaders });
    assert(analitica.status === 200 && analitica.json, `GET /api/admin/analitica devolvió ${analitica.status}: ${analitica.text}`);

    const users = await request('/api/admin/users', { headers: authHeaders });
    assert(users.status === 200 && Array.isArray(users.json?.users), `GET /api/admin/users devolvió ${users.status}: ${users.text}`);
  }));

  const passed = results.filter(Boolean).length;
  console.log(`\nResultado: ${passed}/${results.length} pruebas aprobadas.`);
  if (passed !== results.length) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error('Error fatal en verify_integration.mjs:', err);
  process.exit(1);
});
