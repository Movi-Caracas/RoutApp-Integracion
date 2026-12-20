/**
 * API de los espacios de datos reemplazables. Las fuentes no se mezclan:
 * transporte.geojson, publicidad.geojson, sitios_importancia.geojson y
 * horarios.json se leen por separado.
 */
import express from 'express';
import path from 'node:path';
import { loadRoadGraph } from '../parada/routing.js';
import {
  DEFAULT_PLACEHOLDER_DIR, GATEWAY_ROOT, PlaceholderDataError,
  loadAds, loadImportantSites, loadTransport, resolvePlaceholderDir
} from './contracts.js';
import { getRouteScheduleStatus, loadScheduleDoc } from './schedules.js';
import { findNearestAdSite } from './ad-sites.js';

function errorPayload(error) {
  if (error instanceof PlaceholderDataError) {
    return { status: error.status || 422, body: { ok: false, error: error.message, details: error.details || [] } };
  }
  return { status: 500, body: { ok: false, error: 'Error interno cargando el placeholder.' } };
}

export function createPlaceholderRouter({
  dataDir = DEFAULT_PLACEHOLDER_DIR,
  graph: injectedGraph,
  now = () => new Date()
} = {}) {
  const router = express.Router();
  const dir = resolvePlaceholderDir(dataDir);
  let graph = injectedGraph;
  let graphResolved = injectedGraph !== undefined;
  const roadGraph = () => {
    if (!graphResolved) {
      const loaded = loadRoadGraph(path.join(GATEWAY_ROOT, 'data', 'maps', 'caracas.json'));
      graph = loaded ? loaded.graph : null;
      graphResolved = true;
    }
    return graph;
  };
  const send = (handler) => (req, res) => {
    try {
      return res.json({ ok: true, ...handler(req) });
    } catch (error) {
      const result = errorPayload(error);
      return res.status(result.status).json(result.body);
    }
  };

  router.get('/estado', send(() => {
    const transport = loadTransport(dir);
    const ads = loadAds(dir);
    const important = loadImportantSites(dir);
    const schedules = loadScheduleDoc(dir);
    return {
      spaces: {
        transporte: { rutas: transport.routes.length, paradas: transport.stops.length },
        publicidad: { anuncios: ads.ads.length, sedes: ads.ads.reduce((sum, ad) => sum + ad.sites.length, 0) },
        sitios_importancia: { sitios: important.sites.length },
        horarios: { rutas_con_horario: Object.keys(schedules.routes).length }
      },
      crs: transport.crs
    };
  }));
  router.get('/transporte', send(() => loadTransport(dir)));
  router.get('/publicidad', send(() => loadAds(dir)));
  router.get('/sitios-importancia', send(() => loadImportantSites(dir)));
  router.get('/horarios', send(() => {
    const schedules = loadScheduleDoc(dir);
    return {
      timezone: schedules.timezone,
      rutas_con_horario: Object.keys(schedules.routes),
      fuente: 'horarios.json'
    };
  }));
  router.get('/horarios/:routeId', send((req) => {
    const routeId = String(req.params.routeId || '').trim();
    const transport = loadTransport(dir);
    if (!transport.routes.some((route) => route.id === routeId)) {
      throw Object.assign(new PlaceholderDataError(`Ruta no encontrada: ${routeId}.`), { status: 404 });
    }
    return getRouteScheduleStatus(loadScheduleDoc(dir), routeId, now());
  }));
  router.get('/publicidad/:adId/ubicacion-cercana', send((req) => {
    const lat = Number(req.query.lat);
    const lng = Number(req.query.lng);
    return findNearestAdSite(loadAds(dir).ads, String(req.params.adId || ''), { lat, lng }, roadGraph());
  }));
  return router;
}
