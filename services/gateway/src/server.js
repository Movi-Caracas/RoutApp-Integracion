/**
 * API Gateway Unificado de RoutApp.
 * Unifica Auth (es_parada), Sistema (MoviCaracas) y Parada Inteligente (PI-INNOVA).
 */
import express from 'express';
import cors from 'cors';
import { cacheGet, cacheSet } from './lib/redis.js';
import { queryRoutesByBbox, supabaseRequest } from './lib/supabase.js';
import { processGeoJSONUpload } from './worker.js';
import { orchestrateTask } from './agents/orchestrator/index.js';
import { createAuthRouter } from './routes/auth.js';
import { createOccupancyRouter } from './routes/occupancy.js';
import { createAiRouter } from './routes/ai.js';

const app = express();
const PORT = Number(process.env.PORT || 8000);
const HOST = process.env.HOST || (process.env.RAILWAY_ENVIRONMENT || process.env.PORT ? '0.0.0.0' : '127.0.0.1');
const DEFAULT_BBOX = [-67.163238, 10.3403965, -66.6922249, 10.5677411];
const ALLOWED_ORIGINS = String(
  process.env.FRONTEND_URL || 'http://127.0.0.1:5173,http://localhost:5173'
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
    service: 'routapp-gateway',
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
      return res.json({ source: 'demo-local', routes: [], bbox: bboxParam });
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

app.post('/api/geojson/upload', async (req, res) => {
  try {
    const result = await processGeoJSONUpload(req.body, {
      tolerance: Number(req.query.tolerance || 0.0001)
    });
    return res.status(201).json(result);
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }
});

app.post('/api/telemetry/batch', async (req, res) => {
  const records = Array.isArray(req.body?.records) ? req.body.records : [];
  if (!records.length) {
    return res.status(400).json({ error: 'Se requiere records[] no vacío.' });
  }

  const dbRes = await supabaseRequest('/rest/v1/user_telemetry', {
    method: 'POST',
    body: records
  });
  if (dbRes.offline) {
    return res.status(202).json({ inserted: records.length, source: 'demo-local' });
  }
  if (!dbRes.ok) {
    return res
      .status(dbRes.status)
      .json({ error: dbRes.error, offline: Boolean(dbRes.offline) });
  }
  return res.status(201).json({ inserted: records.length });
});

app.use('/api/auth', createAuthRouter());
app.use('/api/v1', createOccupancyRouter());
app.use('/api/ai', createAiRouter());

app.post('/api/orchestrator', async (req, res) => {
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
    console.log('[routapp-gateway] Módulo Parada Inteligente montado en /api');
  }
} catch (err) {
  if (err && err.code !== 'ERR_MODULE_NOT_FOUND') {
    console.warn('[routapp-gateway] Error cargando módulo Parada:', err.message);
  } else {
    console.log('[routapp-gateway] Módulo Parada (A3) aún no presente; continuando solo con Core.');
  }
}

export { app, paradaLoaded };

app.listen(PORT, HOST, () => {
  console.log(`[routapp-gateway] Escuchando en http://${HOST}:${PORT}`);
});
