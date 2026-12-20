/**
 * API Gateway Unificado de RutApp.
 * Unifica Auth (es_parada), Sistema (MoviCaracas) y Parada Inteligente (PI-INNOVA).
 */
import express from 'express';
import cors from 'cors';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

function loadLocalEnv() {
  try {
    const __dirname = path.dirname(fileURLToPath(import.meta.url));
    const envPath = path.resolve(__dirname, '../../../.env');
    if (fs.existsSync(envPath)) {
      const content = fs.readFileSync(envPath, 'utf8');
      const lines = content.split(/\r?\n/);
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith('#')) continue;
        const cleanLine = trimmed.replace(/^export\s+/, '');
        const eqIdx = cleanLine.indexOf('=');
        if (eqIdx === -1) continue;
        const key = cleanLine.slice(0, eqIdx).trim();
        let val = cleanLine.slice(eqIdx + 1).trim();
        if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
          val = val.slice(1, -1);
        }
        if (key && process.env[key] === undefined) {
          process.env[key] = val;
        }
      }
    }
  } catch {
    // Ignore environment load errors
  }
}

loadLocalEnv();

import { cacheGet, cacheSet } from './lib/redis.js';
import { queryRoutesByBbox, supabaseRequest } from './lib/supabase.js';
import { processGeoJSONUpload } from './worker.js';
import { orchestrateTask } from './agents/orchestrator/index.js';
import { createAuthRouter } from './routes/auth.js';
import { createOccupancyRouter } from './routes/occupancy.js';
import { createGpsRouter, recordGpsFix } from './routes/gps.js';
import { createAiRouter } from './routes/ai.js';
import { createPlaceholderRouter } from './placeholder/router.js';
import { createConsolidatedRoutesRouter, loadConsolidatedDataset } from './routes/consolidated.js';
import { createDefaultOccupancyService } from './services/occupancy.js';
import { getAuthenticatedUser } from './lib/auth.js';

const app = express();
app.disable('x-powered-by');
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-Frame-Options', 'DENY');
  next();
});

const PORT = Number(process.env.PORT || 8000);
const HOST = process.env.HOST || (process.env.RAILWAY_ENVIRONMENT || process.env.PORT ? '0.0.0.0' : '127.0.0.1');
const DEFAULT_BBOX = [-67.163238, 10.3403965, -66.6922249, 10.5677411];
const ALLOWED_ORIGINS = String(
  process.env.FRONTEND_URL || 'https://rutapp-web-production.up.railway.app,http://127.0.0.1:5173,http://localhost:5173'
)
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

app.use(
  cors({
    origin(origin, cb) {
      if (!origin || ALLOWED_ORIGINS.includes('*') || ALLOWED_ORIGINS.includes(origin)) {
        return cb(null, true);
      }
      return cb(null, false);
    },
    credentials: true
  })
);
app.use(express.json({ limit: '5mb' }));

// Health unificado
function sendHealth(_req, res) {
  res.json({
    ok: true,
    status: 'ok',
    service: 'rutapp-gateway',
    surfaces: ['sistema', 'parada'],
    timestamp: new Date().toISOString()
  });
}

app.get('/health', sendHealth);
app.get('/api/health', sendHealth);

// Rutas Sistema / MoviCaracas (con soporte opcional ?q= para buscador unificado)
function normalizeSearch(s) {
  return String(s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

function filterRoutesByQuery(routes, qRaw) {
  const q = normalizeSearch(qRaw);
  if (!q) return routes;
  return routes.filter((r) => {
    const meta = r.metadata || {};
    const stopsText = Array.isArray(meta.stops) ? meta.stops.join(' ') : '';
    const hay = normalizeSearch(
      `${r.route_code || ''} ${r.name || ''} ${meta.code || ''} ${meta.tag || ''} ${meta.mode || ''} ${meta.operator || ''} ${stopsText}`
    );
    return hay.includes(q);
  });
}

app.get('/api/routes', async (req, res) => {
  try {
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const bboxParam =
      typeof req.query.bbox === 'string'
        ? req.query.bbox.split(',').map(Number)
        : DEFAULT_BBOX;

    if (bboxParam.length !== 4 || bboxParam.some(Number.isNaN)) {
      return res
        .status(400)
        .json({ error: 'Parámetro bbox inválido. Usa minLon,minLat,maxLon,maxLat.' });
    }

    const cacheKey = `routes:${bboxParam.map((n) => n.toFixed(3)).join(':')}`;
    const cached = await cacheGet(cacheKey);
    if (cached) {
      return res.json({ source: 'redis-cache', routes: filterRoutesByQuery(cached, q) });
    }

    const dbRes = await queryRoutesByBbox(bboxParam);
    if (dbRes.offline) {
      const ds = loadConsolidatedDataset();
      const fallbackRoutes = ds.routes.map((r) => ({
        route_code: r.route_code,
        name: r.name,
        metadata: {
          code: r.ref || r.route_code,
          operator: r.operadora,
          parroquia: r.parroquia,
          sentido: r.sentido,
          mode: r.modo,
          color: r.color,
          stops: r.paradas_texto
        },
        geojson: r.geojson
      }));
      return res.json({
        source: 'consolidated-local',
        routes: filterRoutesByQuery(fallbackRoutes, q),
        bbox: bboxParam
      });
    }
    if (!dbRes.ok) {
      return res
        .status(dbRes.status)
        .json({ error: dbRes.error, offline: Boolean(dbRes.offline) });
    }

    const list = dbRes.data || [];
    await cacheSet(cacheKey, list, 60);
    return res.json({ source: 'supabase-postgis', routes: filterRoutesByQuery(list, q) });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

async function requireAdminSession(req, res, next) {
  try {
    const auth = await getAuthenticatedUser(req.headers.cookie);
    if (!auth?.user) {
      return res.status(401).json({ error: 'Autenticación requerida.' });
    }
    if (auth.user.rol !== 'admin') {
      return res.status(403).json({ error: 'Permisos de administrador requeridos.' });
    }
    req.auth = auth;
    return next();
  } catch (err) {
    return res.status(401).json({ error: err.message || 'Autenticación requerida.' });
  }
}

app.post('/api/geojson/upload', requireAdminSession, async (req, res) => {
  try {
    const result = await processGeoJSONUpload(req.body, {
      tolerance: Number(req.query.tolerance || 0.0001)
    });
    return res.status(201).json(result);
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }
});

const occupancyService = createDefaultOccupancyService({ cachePublisher: cacheSet });

app.post('/api/telemetry/batch', async (req, res) => {
  const records = Array.isArray(req.body?.records) ? req.body.records : [];
  if (!records.length) {
    return res.status(400).json({ error: 'Se requiere records[] no vacío.' });
  }

  const cleanRows = records.map((r) => {
    const parsedTime = r?.recorded_at ? Date.parse(r.recorded_at) : NaN;
    return {
      unit_id: r?.unit_id ? String(r.unit_id) : null,
      event_type: String(r?.event_type || 'telemetry'),
      payload: r?.payload && typeof r.payload === 'object' ? r.payload : {},
      recorded_at: Number.isFinite(parsedTime) ? new Date(parsedTime).toISOString() : new Date().toISOString()
    };
  });

  // Extraer registros gps_fix válidos ordenados cronológicamente; el más reciente por unidad actualiza gps_live_units
  const gpsFixes = cleanRows
    .filter((row) => row.event_type === 'gps_fix')
    .map((row) => {
      const p = row.payload || {};
      const unitId = (row.unit_id || (typeof p.unit_id === 'string' ? p.unit_id : '') || '').trim();
      const lat = Number(p.lat);
      const lon = Number(p.lon !== undefined ? p.lon : p.lng);
      if (!unitId || !Number.isFinite(lat) || lat < -90 || lat > 90 || !Number.isFinite(lon) || lon < -180 || lon > 180) {
        return null;
      }
      return {
        unit_id: unitId,
        lat,
        lon,
        speed_ms: p.speed_ms,
        speed_kmh: p.speed_kmh,
        heading: p.heading,
        accuracy_m: p.accuracy_m,
        src: p.src || 'ble_bus_gps',
        route_name: p.route_name ?? null,
        recorded_at: row.recorded_at
      };
    })
    .filter(Boolean)
    .sort((a, b) => Date.parse(a.recorded_at) - Date.parse(b.recorded_at));

  // Identificar el índice más reciente por unit_id para actualizar gps_live_units una vez por unidad
  const latestIndexByUnit = new Map();
  gpsFixes.forEach((fix, idx) => {
    latestIndexByUnit.set(fix.unit_id, idx);
  });

  let gpsSynced = 0;
  for (let i = 0; i < gpsFixes.length; i += 1) {
    const fix = gpsFixes[i];
    const isLatest = latestIndexByUnit.get(fix.unit_id) === i;
    try {
      await recordGpsFix(fix, { occupancyService, updateLive: isLatest });
      gpsSynced += 1;
    } catch {
      // Continuar procesando el resto del lote
    }
  }

  let dbRes;
  try {
    dbRes = await supabaseRequest('/rest/v1/user_telemetry', {
      method: 'POST',
      headers: { Prefer: 'return=minimal' },
      body: cleanRows
    });
  } catch (err) {
    return res.status(202).json({
      inserted: cleanRows.length,
      gps_synced: gpsSynced,
      source: 'demo-local',
      warning: err.message
    });
  }

  if (dbRes.offline) {
    return res.status(202).json({ inserted: cleanRows.length, gps_synced: gpsSynced, source: 'demo-local' });
  }
  if (!dbRes.ok) {
    return res
      .status(dbRes.status)
      .json({ error: dbRes.error, offline: Boolean(dbRes.offline) });
  }
  return res.status(201).json({ inserted: cleanRows.length, gps_synced: gpsSynced });
});

app.use('/api/placeholder', createPlaceholderRouter());
app.use('/api', createConsolidatedRoutesRouter());
app.use('/api/auth', createAuthRouter());
app.use('/api/gps', createGpsRouter({ occupancyService }));
app.use('/api/v1', createOccupancyRouter(occupancyService));
app.use('/api/ai', createAiRouter());

app.post('/api/orchestrator', requireAdminSession, async (req, res) => {
  try {
    const result = await orchestrateTask(req.body);
    return res.json(result);
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }
});

// Montaje dinámico del módulo de Parada Inteligente (Agente A3)
let paradaLoaded = false;
try {
  const mod = await import('./parada/index.js');
  if (typeof mod.createParadaRouter === 'function') {
    const parada = mod.createParadaRouter();
    app.use('/api', parada);
    if (typeof mod.createAdVideosHandler === 'function') {
      app.use('/ad-videos', mod.createAdVideosHandler());
    }
    paradaLoaded = true;
    console.log('[rutapp-gateway] Módulo Parada Inteligente montado en /api');
  }
} catch (err) {
  if (err && err.code !== 'ERR_MODULE_NOT_FOUND') {
    console.warn('[rutapp-gateway] Error cargando módulo Parada:', err.message);
  } else {
    console.log('[rutapp-gateway] Módulo Parada (A3) aún no presente; continuando solo con Core.');
  }
}

export { app, paradaLoaded };

app.listen(PORT, HOST, () => {
  console.log(`[rutapp-gateway] Escuchando en http://${HOST}:${PORT}`);
});
