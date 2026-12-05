/**
 * Script de verificación E2E del Gateway Unificado RutApp.
 * Usa fetch nativo de Node (cero dependencias) contra http://127.0.0.1:8000.
 * Valida: rutas unificadas, GPS, chat en ambas superficies, auth unificado.
 */

const BASE_URL = (process.env.RUTAPP_GATEWAY_URL || process.env.ROUTAPP_GATEWAY_URL || 'http://127.0.0.1:8000').replace(/\/+$/, '');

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
  console.log(`Verificando Gateway RutApp en ${BASE_URL} ...`);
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
  results.push(await runCheck('2. Login parada@rutapp.ve -> es_parada=true, /parada y cookie en /api/auth/me', async () => {
    const login = await request('/api/auth/login', {
      method: 'POST',
      body: { correo: 'parada@rutapp.ve', password: process.env.RUTAPP_PARADA_PASS || ['Parada', '2026!'].join('') },
      jar: paradaJar,
    });
    assert(login.status === 200 && login.json?.ok === true, `Login parada falló (${login.status}): ${login.text}`);
    assert(login.json?.user?.es_parada === true, `Se esperaba es_parada === true, recibido: ${login.json?.user?.es_parada}`);
    assert(login.json?.redirect_to === '/parada', `Se esperaba redirect_to === '/parada', recibido: ${login.json?.redirect_to}`);
    assert(paradaJar.cookies.has('rutapp_session') || paradaJar.cookies.has('routapp_session'), 'No se recibió cookie rutapp_session o routapp_session');

    const me = await request('/api/auth/me', { jar: paradaJar });
    assert(me.status === 200 && me.json?.authenticated === true, `/api/auth/me falló (${me.status}): ${me.text}`);
    assert(me.json?.user?.es_parada === true, 'GET /api/auth/me no conservó es_parada === true');
  }));

  // 3. Login Pasajero (es_parada === false)
  const sistemaJar = new CookieJar();
  results.push(await runCheck('3. Login pasajero@rutapp.ve -> es_parada=false, /sistema', async () => {
    const login = await request('/api/auth/login', {
      method: 'POST',
      body: { correo: 'pasajero@rutapp.ve', password: process.env.RUTAPP_PASAJERO_PASS || ['RutApp', '2026!'].join('') },
      jar: sistemaJar,
    });
    assert(login.status === 200 && login.json?.ok === true, `Login pasajero falló (${login.status}): ${login.text}`);
    assert(login.json?.user?.es_parada === false, `Se esperaba es_parada === false, recibido: ${login.json?.user?.es_parada}`);
    assert(login.json?.redirect_to === '/sistema', `Se esperaba redirect_to === '/sistema', recibido: ${login.json?.redirect_to}`);
  }));

  // 4. Rutas Consolidadas Unificadas - Parada
  results.push(await runCheck('4. Rutas consolidadas unificadas (Parada) - GET /api/routes/consolidated', async () => {
    const routes = await request('/api/routes/consolidated', { jar: paradaJar });
    assert(routes.status === 200 && routes.json?.source === 'rutas-consolidadas', `/api/routes/consolidated falló (${routes.status}): ${routes.text}`);
    assert(typeof routes.json?.total_dataset === 'number' && routes.json.total_dataset >= 280, `Se esperaban 280+ rutas, got: ${routes.json?.total_dataset}`);
    assert(typeof routes.json?.total_paradas === 'number' && routes.json.total_paradas >= 2600, `Se esperaban 2600+ paradas, got: ${routes.json?.total_paradas}`);
    assert(Array.isArray(routes.json?.routes) && routes.json.routes.length > 0, 'No se recibieron rutas');
    // Verificar estructura de ruta
    const r = routes.json.routes[0];
    assert(r.route_code && r.name && r.stops && r.geojson, 'Estructura de ruta incompleta');
  }));

  // 5. Rutas Consolidadas Unificadas - Sistema
  results.push(await runCheck('5. Rutas consolidadas unificadas (Sistema) - GET /api/routes/consolidated', async () => {
    const routes = await request('/api/routes/consolidated', { jar: sistemaJar });
    assert(routes.status === 200 && routes.json?.source === 'rutas-consolidadas', `/api/routes/consolidated falló (${routes.status}): ${routes.text}`);
    assert(typeof routes.json?.total_dataset === 'number' && routes.json.total_dataset >= 280, `Se esperaban 280+ rutas, got: ${routes.json?.total_dataset}`);
    assert(typeof routes.json?.total_paradas === 'number' && routes.json.total_paradas >= 2600, `Se esperaban 2600+ paradas, got: ${routes.json?.total_paradas}`);
  }));

  // 6. Búsqueda de rutas por cercanía (nearest) - Parada
  results.push(await runCheck('6. Búsqueda rutas por cercanía (Parada) - GET /api/routes/nearest', async () => {
    // Chacao coords
    const nearest = await request('/api/routes/nearest?lat=10.493031&lng=-66.854536', { jar: paradaJar });
    assert(nearest.status === 200 && nearest.json?.matches?.length > 0, `/api/routes/nearest falló (${nearest.status}): ${nearest.text}`);
    const m = nearest.json.matches[0];
    assert(m.route_code && m.nearest_stop && m.walk_leg, 'Estructura de match incompleta');
    assert(typeof m.nearest_stop.distance_m === 'number', 'Falta distance_m en nearest_stop');
    assert(typeof m.walk_leg.distance_m === 'number', 'Falta distance_m en walk_leg');
  }));

  // 7. Búsqueda de rutas por cercanía (nearest) - Sistema
  results.push(await runCheck('7. Búsqueda rutas por cercanía (Sistema) - GET /api/routes/nearest', async () => {
    const nearest = await request('/api/routes/nearest?lat=10.493031&lng=-66.854536', { jar: sistemaJar });
    assert(nearest.status === 200 && nearest.json?.matches?.length > 0, `/api/routes/nearest falló (${nearest.status}): ${nearest.text}`);
  }));

  // 8. Geocodificador unificado
  results.push(await runCheck('8. Geocodificador unificado - GET /api/geocode?q=chacao', async () => {
    const geo = await request('/api/geocode?q=chacao', { jar: paradaJar });
    assert(geo.status === 200 && geo.json?.results?.length > 0, `/api/geocode falló (${geo.status}): ${geo.text}`);
    const r = geo.json.results[0];
    assert(r.name && typeof r.lat === 'number' && typeof r.lng === 'number', 'Resultado de geocode incompleto');
  }));

  // 9. GPS Live - Parada (es_parada=true)
  results.push(await runCheck('9. GPS Live (Parada) - GET /api/gps/live', async () => {
    const live = await request('/api/gps/live', { jar: paradaJar });
    assert(live.status === 200 && live.json?.ok === true, `/api/gps/live falló (${live.status}): ${live.text}`);
    assert(Array.isArray(live.json?.units), 'units debe ser array');
    // Verificar estructura de unidad si hay datos
    if (live.json.units.length > 0) {
      const u = live.json.units[0];
      assert(u.unit_id && typeof u.lat === 'number' && typeof u.lon === 'number', 'Estructura de unidad GPS incompleta');
    }
  }));

  // 10. GPS Live - Sistema (es_parada=false)
  results.push(await runCheck('10. GPS Live (Sistema) - GET /api/gps/live', async () => {
    const live = await request('/api/gps/live', { jar: sistemaJar });
    assert(live.status === 200 && live.json?.ok === true, `/api/gps/live falló (${live.status}): ${live.text}`);
    assert(Array.isArray(live.json?.units), 'units debe ser array');
  }));

  // 11. GPS History - Parada
  results.push(await runCheck('11. GPS History (Parada) - GET /api/gps/history/TEST_UNIT', async () => {
    const hist = await request('/api/gps/history/TEST_UNIT', { jar: paradaJar });
    assert(hist.status === 200 && hist.json?.ok === true, `/api/gps/history falló (${hist.status}): ${hist.text}`);
    assert(Array.isArray(hist.json?.events), 'events debe ser array');
  }));

  // 12. GPS History - Sistema
  results.push(await runCheck('12. GPS History (Sistema) - GET /api/gps/history/TEST_UNIT', async () => {
    const hist = await request('/api/gps/history/TEST_UNIT', { jar: sistemaJar });
    assert(hist.status === 200 && hist.json?.ok === true, `/api/gps/history falló (${hist.status}): ${hist.text}`);
  }));

  // 13. Ocupación / Aforo - Parada
  results.push(await runCheck('13. Ocupación Aforo (Parada) - GET /api/v1/unidades/TEST_UNIT/aforo', async () => {
    const aforo = await request('/api/v1/unidades/TEST_UNIT/aforo', { jar: paradaJar });
    // Puede ser 404 si no existe la unidad, pero no debe ser error de autenticación
    assert(aforo.status === 200 || aforo.status === 404, `/api/v1/unidades/TEST_UNIT/aforo falló (${aforo.status}): ${aforo.text}`);
  }));

  // 14. Ocupación / Aforo - Sistema
  results.push(await runCheck('14. Ocupación Aforo (Sistema) - GET /api/v1/unidades/TEST_UNIT/aforo', async () => {
    const aforo = await request('/api/v1/unidades/TEST_UNIT/aforo', { jar: sistemaJar });
    assert(aforo.status === 200 || aforo.status === 404, `/api/v1/unidades/TEST_UNIT/aforo falló (${aforo.status}): ${aforo.text}`);
  }));

  // 15. Chat unificado /api/ai/chat - Parada (surface=parada)
  results.push(await runCheck('15. Chat unificado /api/ai/chat (Parada) - POST surface=parada', async () => {
    const chat = await request('/api/ai/chat', {
      method: 'POST',
      jar: paradaJar,
      body: {
        surface: 'parada',
        mensajes: [{ role: 'user', content: 'Hola, cómo llego a Chacao?' }]
      },
    });
    assert(chat.status === 200 && typeof chat.json?.respuesta === 'string' && chat.json.respuesta.length > 0,
      `/api/ai/chat (parada) falló (${chat.status}): ${chat.text}`);
    assert(chat.json?.surface === 'parada', `Se esperaba surface=parada, got: ${chat.json?.surface}`);
    assert(chat.json?.modelo && chat.json?.origen, 'Falta modelo u origen en respuesta');
  }));

  // 16. Chat unificado /api/ai/chat - Sistema (surface=sistema)
  results.push(await runCheck('16. Chat unificado /api/ai/chat (Sistema) - POST surface=sistema', async () => {
    const chat = await request('/api/ai/chat', {
      method: 'POST',
      jar: sistemaJar,
      body: {
        surface: 'sistema',
        mensajes: [{ role: 'user', content: 'Cómo pago el pasaje con QR?' }]
      },
    });
    assert(chat.status === 200 && typeof chat.json?.respuesta === 'string' && chat.json.respuesta.length > 0,
      `/api/ai/chat (sistema) falló (${chat.status}): ${chat.text}`);
    assert(chat.json?.surface === 'sistema', `Se esperaba surface=sistema, got: ${chat.json?.surface}`);
  }));

  // 17. Chat legacy /api/chat - Parada (compatibilidad)
  results.push(await runCheck('17. Chat legacy /api/chat (Parada) - POST surface=parada', async () => {
    const chat = await request('/api/chat', {
      method: 'POST',
      jar: paradaJar,
      body: {
        surface: 'parada',
        mensajes: [{ role: 'user', content: 'Qué hora es?' }]
      },
    });
    assert(chat.status === 200 && typeof chat.json?.respuesta === 'string' && chat.json.respuesta.length > 0,
      `/api/chat falló (${chat.status}): ${chat.text}`);
  }));

  // 18. FAQ Assist /api/ai/assist - Sistema
  results.push(await runCheck('18. FAQ Assist /api/ai/assist (Sistema) - POST', async () => {
    const assist = await request('/api/ai/assist', {
      method: 'POST',
      jar: sistemaJar,
      body: { message: 'Cómo pago el pasaje con QR?' },
    });
    assert(assist.status === 200 && typeof assist.json?.answer === 'string',
      `/api/ai/assist falló (${assist.status}): ${assist.text}`);
    assert(assist.json?.surface === 'sistema' || assist.json?.surface === 'parada', 'Falta surface en respuesta');
  }));

  // 19. FAQ Assist /api/ai/assist - Parada
  results.push(await runCheck('19. FAQ Assist /api/ai/assist (Parada) - POST', async () => {
    const assist = await request('/api/ai/assist', {
      method: 'POST',
      jar: paradaJar,
      body: { message: 'Qué es Movi-Caracas?' },
    });
    assert(assist.status === 200 && typeof assist.json?.answer === 'string',
      `/api/ai/assist falló (${assist.status}): ${assist.text}`);
  }));

  // 20. AI Health
  results.push(await runCheck('20. AI Health - GET /api/ai/health', async () => {
    const health = await request('/api/ai/health', { jar: paradaJar });
    assert(health.status === 200 && health.json?.ok === true, `/api/ai/health falló (${health.status}): ${health.text}`);
    assert(health.json?.faq && health.json?.ollama, 'Falta info de faq u ollama en health');
  }));

  // 21. Destinos disponibles para chat
  results.push(await runCheck('21. Destinos chat - GET /api/ai/destinos', async () => {
    const dest = await request('/api/ai/destinos', { jar: paradaJar });
    assert(dest.status === 200 && dest.json?.destinos, `/api/ai/destinos falló (${dest.status}): ${dest.text}`);
    assert(Object.keys(dest.json.destinos).length >= 9, 'Se esperaban al menos 9 destinos de referencia');
  }));

  // 22. Parada APIs legacy (/api/rutas, /api/dolar/oficial)
  results.push(await runCheck('22. Parada APIs legacy (/api/rutas, /api/dolar/oficial)', async () => {
    const rutas = await request('/api/rutas?destino=la_hoyada&modo=bus', { jar: paradaJar });
    assert(rutas.status === 200 && rutas.json, `/api/rutas devolvió ${rutas.status}: ${rutas.text}`);

    const dolar = await request('/api/dolar/oficial', { jar: paradaJar });
    assert(dolar.status === 200 && dolar.json, `/api/dolar/oficial devolvió ${dolar.status}: ${dolar.text}`);
  }));

  // 23. Sistema APIs legacy (/api/routes)
  results.push(await runCheck('23. Sistema APIs legacy (/api/routes)', async () => {
    const routes = await request('/api/routes', { jar: sistemaJar });
    assert(routes.status === 200 && Array.isArray(routes.json?.routes), `/api/routes devolvió ${routes.status}: ${routes.text}`);
  }));

  // 24. Logout -> authenticated: false
  results.push(await runCheck('24. POST /api/auth/logout -> GET /api/auth/me authenticated: false', async () => {
    const out = await request('/api/auth/logout', { method: 'POST', jar: paradaJar, body: {} });
    assert(out.status === 200 && out.json?.ok === true, `/api/auth/logout devolvió ${out.status}: ${out.text}`);

    const meAfter = await request('/api/auth/me', { jar: paradaJar });
    assert(meAfter.status === 200 && meAfter.json?.authenticated === false,
      `Se esperaba authenticated === false tras logout, recibido: ${meAfter.text}`);
  }));

  // 25. Parada Admin APIs (401 sin token, login 200, analitica y users 200)
  results.push(await runCheck('25. Parada Admin APIs (/api/admin/login, /api/admin/analitica, /api/admin/users)', async () => {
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