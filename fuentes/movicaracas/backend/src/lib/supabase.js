/**
 * Cliente ligero para Supabase PostgREST, RPC (PostGIS) y Storage.
 * Usa fetch nativo (Node 18+) sin dependencias pesadas.
 */

function getConfig() {
  const url = (process.env.SUPABASE_URL || '').replace(/\/$/, '');
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
  return { url, key, configured: Boolean(url && key) };
}

export async function supabaseRequest(path, { method = 'GET', body, headers = {} } = {}) {
  const { url, key, configured } = getConfig();
  if (!configured) {
    return { ok: false, offline: true, status: 503, data: null, error: 'SUPABASE_NOT_CONFIGURED' };
  }

  const res = await fetch(`${url}${path}`, {
    method,
    headers: {
      apikey: key,
      Authorization: `Bearer ${key}`,
      'Content-Type': 'application/json',
      ...headers
    },
    body: body !== undefined ? JSON.stringify(body) : undefined
  });

  const text = await res.text();
  const data = text ? JSON.parse(text) : null;
  return { ok: res.ok, offline: false, status: res.status, data, error: res.ok ? null : data };
}

export async function queryRoutesByBbox([minLon, minLat, maxLon, maxLat]) {
  return supabaseRequest('/rest/v1/rpc/get_routes_in_bbox', {
    method: 'POST',
    body: { min_lon: minLon, min_lat: minLat, max_lon: maxLon, max_lat: maxLat }
  });
}
