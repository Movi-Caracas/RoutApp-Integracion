/**
 * Router Express del módulo Parada Inteligente (PI-INNOVA portado a Node.js).
 * Montado en /api por services/gateway/src/server.js.
 */
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DESTINOS, TOTEM_ORIGEN, loadRoadGraph, findDestinationById, metros } from './routing.js';
import { loadPlacesDirectory, queryPlaces } from './places.js';
import { checkOllamaHealth, handleParadaChat, resolveOllamaServerConfig } from './chat.js';
import crypto from 'node:crypto';
import { ParadaAnalytics } from './analytics.js';
import { createParadaAdminRouter } from './admin.js';
import { handleParadaTts } from './tts.js';
import { getAuthenticatedUser } from '../lib/auth.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const GATEWAY_ROOT = path.resolve(__dirname, '..', '..');
const REPO_ROOT = path.resolve(GATEWAY_ROOT, '..', '..');

function resolveFirstExisting(candidates) {
  const valid = candidates.filter(Boolean);
  for (const c of valid) {
    if (fs.existsSync(c)) return c;
  }
  return valid[0] || null;
}

async function buildTrackedEvent(req) {
  const body = req.body && typeof req.body === 'object' ? { ...req.body } : {};
  if (!body.usuario) {
    try {
      const auth = await getAuthenticatedUser(req.headers?.cookie);
      if (auth?.user?.id) {
        body.usuario = auth.user.id;
      } else {
        const raw = `${req.ip || ''}|${req.headers?.['user-agent'] || ''}`;
        body.usuario = `guest-${crypto.createHash('sha256').update(raw).digest('base64url').slice(0, 16)}`;
      }
    } catch {
      body.usuario = 'anonimo';
    }
  }
  return body;
}

function readJsonCached(cacheMap, filePath) {
  if (!filePath || !fs.existsSync(filePath)) return null;
  if (cacheMap.has(filePath)) return cacheMap.get(filePath);
  try {
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    cacheMap.set(filePath, parsed);
    return parsed;
  } catch {
    return null;
  }
}

export function resolveAdVideosDir(customDir) {
  return resolveFirstExisting([
    customDir,
    path.join(REPO_ROOT, 'apps', 'routapp', 'public', 'parada', 'ad-videos'),
    path.join(REPO_ROOT, 'fuentes', 'pi-innova', 'frontend', 'public', 'ad-videos')
  ]);
}

export function createAdVideosHandler({ adVideosDir } = {}) {
  const dir = resolveAdVideosDir(adVideosDir);
  if (!dir || !fs.existsSync(dir)) {
    return (_req, _res, next) => next();
  }
  return express.static(dir, { dotfiles: 'deny', index: false });
}

export function createParadaRouter({ dataDir, adVideosDir } = {}) {
  const router = express.Router();
  const resolvedDataDir = resolveFirstExisting([
    dataDir,
    path.join(GATEWAY_ROOT, 'data'),
    path.join(REPO_ROOT, 'fuentes', 'pi-innova', 'data')
  ]);
  const resolvedVideosDir = resolveAdVideosDir(adVideosDir);

  const jsonCache = new Map();
  const mapFile = path.join(resolvedDataDir, 'maps', 'caracas.json');
  const dolarFile = path.join(resolvedDataDir, 'dolar', 'dolares.json');
  const adsFile = path.join(resolvedDataDir, 'ads', 'anuncios.json');
  const metroFile = path.join(resolvedDataDir, 'maps', 'metro_wiki.json');
  const metrobusFile = path.join(resolvedDataDir, 'maps', 'metrobus_rutas.json');
  const busFile = path.join(resolvedDataDir, 'maps', 'bus_rutas.json');
  const poiFile = path.join(resolvedDataDir, 'maps', 'pois_caracas.json');
  const placesFile = path.join(resolvedDataDir, 'maps', 'lugares_directorio.json');
  const analyticsFile = path.join(resolvedDataDir, 'analytics', 'eventos.jsonl');

  const loadedMap = loadRoadGraph(mapFile);
  const graph = loadedMap ? loadedMap.graph : null;
  const rawMap = loadedMap ? loadedMap.raw : null;
  const lugares = loadPlacesDirectory(placesFile);
  const analytics = new ParadaAnalytics(analyticsFile, { adsFile });

  const readDolar = () => {
    if (!fs.existsSync(dolarFile)) return null;
    try {
      return JSON.parse(fs.readFileSync(dolarFile, 'utf8'));
    } catch {
      return null;
    }
  };

  router.get('/salud', (_req, res) => {
    res.json({
      estado: 'ok',
      version: '1.0.0',
      mapa: graph ? 'osm-local' : 'sin-mapa',
      nodos: graph ? graph.nodos.length : 0
    });
  });

  router.get('/configuracion', (_req, res) => {
    const ollama = resolveOllamaServerConfig();
    res.json({
      version: '1.0.0',
      modelo_ia: ollama.model,
      ollama: ollama.cloud ? 'ollama-cloud' : 'ollama-local',
      mapa: 'caracas.json',
      dolar: 'dolarapi.com',
      fuente_ruta: graph ? 'osm-local' : 'osm-aprox'
    });
  });

  router.get('/sensores/ultrasonico', (_req, res) => {
    res.json({
      habilitado: false,
      distancia_cm: null,
      presencia: false
    });
  });

  router.get('/rutas', (req, res) => {
    const destId = String(req.query.destino || '').trim().toLowerCase();
    const desdeId = String(req.query.desde || '').trim().toLowerCase();
    const modo = String(req.query.modo || 'bus').trim().toLowerCase();
    const dest = findDestinationById(destId, resolvedDataDir);
    if (!dest) {
      return res.status(400).json({
        error: 'Destino no válido.',
        destinos_disponibles: Object.keys(DESTINOS)
      });
    }
    const origen = findDestinationById(desdeId, resolvedDataDir) || { id: 'chacao', ...TOTEM_ORIGEN };
    if (!graph) {
      return res.status(503).json({ error: 'Grafo vial local no disponible.' });
    }
    if (metros(origen, dest) < 20) {
      return res.json({
        destino: dest.id,
        destino_nombre: dest.nombre,
        desde: origen.id,
        modo,
        puntos: [],
        distancia_m: 0,
        duracion_min: 0,
        calles: [],
        paradas: [],
        fuente: 'osm-local',
        misma_ubicacion: true
      });
    }
    const result = graph.calcularRuta(origen, dest, modo);
    return res.json({
      destino: dest.id,
      destino_nombre: dest.nombre,
      desde: origen.id,
      modo,
      ...result
    });
  });

  router.get('/mapa', (_req, res) => {
    if (!rawMap) return res.status(503).json({ error: 'Mapa local no disponible.' });
    res.json(rawMap);
  });

  router.get('/dolar', (_req, res) => {
    const cache = readDolar();
    if (!cache) return res.status(503).json({ error: 'Sin caché local de dólar.' });
    res.json(cache);
  });

  router.get('/dolar/oficial', (_req, res) => {
    const cache = readDolar();
    if (!cache || !Array.isArray(cache.dolares) || !cache.dolares.length) {
      return res.status(503).json({ error: 'Sin caché local de dólar.' });
    }
    const elegido = cache.dolares.find((d) => d.fuente === 'oficial') || cache.dolares[0];
    res.json({
      moneda: elegido.moneda,
      fuente: elegido.fuente,
      nombre: elegido.nombre,
      promedio: elegido.promedio,
      compra: elegido.compra,
      venta: elegido.venta,
      fechaActualizacion: elegido.fechaActualizacion,
      actualizado_en: cache.actualizado_en,
      origen: 'dolarapi.com'
    });
  });

  router.get('/places', (req, res) => {
    res.json(queryPlaces(lugares, req.query));
  });

  const serveStaticJson = (filePath, emptyVal = []) => (_req, res) => {
    const data = readJsonCached(jsonCache, filePath);
    if (data === null) return res.json(emptyVal);
    res.json(data);
  };

  router.get('/metro', serveStaticJson(metroFile, { lineas: [] }));
  router.get('/metrobus', serveStaticJson(metrobusFile, { rutas: [] }));
  router.get('/bus', serveStaticJson(busFile, { rutas: [] }));
  router.get('/pois', serveStaticJson(poiFile, { pois: [] }));
  router.get('/anuncios', serveStaticJson(adsFile, { anuncios: [] }));

  router.get('/ad-videos', (_req, res) => {
    if (!resolvedVideosDir || !fs.existsSync(resolvedVideosDir)) {
      return res.json({ videos: [] });
    }
    const videos = fs
      .readdirSync(resolvedVideosDir)
      .filter((f) => /\.mp4$/i.test(f))
      .sort()
      .map((f) => ({ nombre: f, url: `/parada/ad-videos/${encodeURIComponent(f)}` }));
    res.json({ videos });
  });

  router.get('/ad-videos/:file', (req, res) => {
    if (!resolvedVideosDir) return res.status(404).json({ error: 'Video no encontrado.' });
    const name = path.basename(String(req.params.file || ''));
    if (!name || !/\.mp4$/i.test(name)) {
      return res.status(400).json({ error: 'Archivo de video inválido.' });
    }
    const full = path.join(resolvedVideosDir, name);
    if (!fs.existsSync(full)) return res.status(404).json({ error: 'Video no encontrado.' });
    res.sendFile(full);
  });

  router.get('/chat/salud', async (_req, res) => {
    res.json(await checkOllamaHealth());
  });

  router.post('/chat', async (req, res) => {
    const result = await handleParadaChat(req.body, { graph, readDolar, dataDir: resolvedDataDir });
    res.status(result.status).json(result.payload);
  });

  router.get('/tts', handleParadaTts);
  router.post('/tts', handleParadaTts);

  router.post('/analitica/evento', async (req, res) => {
    try {
      const payload = await buildTrackedEvent(req);
      const saved = analytics.record(payload);
      return res.status(201).json({ ok: true, evento: saved });
    } catch {
      return res.status(400).json({ error: 'Evento analítico inválido.' });
    }
  });

  router.get('/analitica/resumen', (_req, res) => {
    res.json(analytics.summary());
  });

  router.use('/admin', createParadaAdminRouter({ analytics }));

  return router;
}
