/**
 * API Gateway de Movi-Caracas para Railway.
 * Gestiona caché Redis, consultas espaciales PostGIS (bbox), ingesta GeoJSON
 * y despacho hacia la IA Orquestadora.
 */
import express from 'express';
import cors from 'cors';
import { cacheGet, cacheSet } from './lib/redis.js';
import { queryRoutesByBbox, supabaseRequest } from './lib/supabase.js';
import { processGeoJSONUpload } from './worker.js';
import { orchestrateTask } from '../../agents/orchestrator/index.js';
import { createAuthRouter } from './routes/auth.js';
import { createOccupancyRouter } from './routes/occupancy.js';
import { createAiRouter } from './routes/ai.js';

const app = express();
const PORT = Number(process.env.PORT || 3000);
const DEFAULT_BBOX = [-67.163238, 10.3403965, -66.6922249, 10.5677411];

app.use(cors({ origin: process.env.FRONTEND_URL || '*' }));
app.use(express.json({ limit: '5mb' }));

app.get('/health', (_req, res) => {
  res.json({ status: 'ok', service: 'movicaracas-api', timestamp: new Date().toISOString() });
});

app.get('/api/routes', async (req, res) => {
  try {
    const bboxParam = typeof req.query.bbox === 'string'
      ? req.query.bbox.split(',').map(Number)
      : DEFAULT_BBOX;

    if (bboxParam.length !== 4 || bboxParam.some(Number.isNaN)) {
      return res.status(400).json({ error: 'Parámetro bbox inválido. Usa minLon,minLat,maxLon,maxLat.' });
    }

    const cacheKey = `routes:${bboxParam.map((n) => n.toFixed(3)).join(':')}`;
    const cached = await cacheGet(cacheKey);
    if (cached) return res.json({ source: 'redis-cache', routes: cached });

    const dbRes = await queryRoutesByBbox(bboxParam);
    if (!dbRes.ok) {
      return res.status(dbRes.status).json({ error: dbRes.error, offline: Boolean(dbRes.offline) });
    }

    await cacheSet(cacheKey, dbRes.data || [], 60);
    return res.json({ source: 'supabase-postgis', routes: dbRes.data || [] });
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
  if (!records.length) return res.status(400).json({ error: 'Se requiere records[] no vacío.' });

  const dbRes = await supabaseRequest('/rest/v1/user_telemetry', { method: 'POST', body: records });
  if (!dbRes.ok) {
    return res.status(dbRes.status).json({ error: dbRes.error, offline: Boolean(dbRes.offline) });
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

app.listen(PORT, () => {
  console.log(`[api] Movi-Caracas Gateway escuchando en puerto ${PORT}`);
});
