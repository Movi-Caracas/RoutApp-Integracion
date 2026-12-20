import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  DEFAULT_PLACEHOLDER_DIR, loadAds, loadImportantSites, loadTransport
} from '../services/gateway/src/placeholder/contracts.js';
import { getRouteScheduleStatus, loadScheduleDoc, validateScheduleDoc } from '../services/gateway/src/placeholder/schedules.js';
import { findNearestAdSite } from '../services/gateway/src/placeholder/ad-sites.js';
import { loadRoadGraph } from '../services/gateway/src/parada/routing.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function scratchCopy(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'routapp-placeholder-'));
  fs.cpSync(DEFAULT_PLACEHOLDER_DIR, dir, { recursive: true });
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function editJson(dir, file, mutate) {
  const filePath = path.join(dir, file);
  const value = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  mutate(value);
  fs.writeFileSync(filePath, JSON.stringify(value));
}

test('tres espacios separados se cargan con sus tipos y referencias', () => {
  const transport = loadTransport();
  const ads = loadAds();
  const important = loadImportantSites();
  assert.equal(transport.crs, 'EPSG:4326');
  assert.equal(transport.routes.length, 3);
  assert.equal(transport.stops.length, 4);
  assert.ok(transport.routes.every((route) => ['LineString', 'MultiLineString'].includes(route.geometry.type)));
  assert.ok(transport.stops.every((stop) => stop.route_ids.every((id) => transport.routes.some((r) => r.id === id))));
  assert.equal(ads.ads.length, 2);
  assert.equal(ads.ads.reduce((sum, ad) => sum + ad.sites.length, 0), 4);
  assert.equal(ads.ads.find((ad) => ad.id === 'ad-food-las-mercedes').sites.length, 2);
  assert.equal(important.sites.length, 3);
  assert.ok(important.sites.every((site) => site.category));
  assert.ok(important.sites.every((site) => Number.isFinite(site.lat) && Number.isFinite(site.lng)));
});

test('CRS distinto de WGS84 se rechaza en lugar de reetiquetarse', (t) => {
  const dir = scratchCopy(t);
  editJson(dir, 'transporte.geojson', (doc) => {
    doc.crs.properties.name = 'EPSG:3857';
  });
  assert.throws(() => loadTransport(dir), /CRS no soportado/);
});

test('publicidad no admite sitios sin publicidad y viceversa', (t) => {
  const dir = scratchCopy(t);
  editJson(dir, 'publicidad.geojson', (doc) => {
    doc.features[0].properties.kind = 'important_site';
  });
  assert.throws(() => loadAds(dir), /solo admite kind=ad_site/);
  editJson(dir, 'sitios_importancia.geojson', (doc) => {
    doc.features[0].properties.kind = 'ad_site';
  });
  assert.throws(() => loadImportantSites(dir), /solo admite kind=important_site/);
});

test('parada con ruta inexistente y coordenadas inválidas se rechazan', (t) => {
  const dir = scratchCopy(t);
  editJson(dir, 'transporte.geojson', (doc) => {
    doc.features.find((f) => f.properties.kind === 'stop').properties.route_ids = ['NO-EXISTE'];
  });
  assert.throws(() => loadTransport(dir), /ruta inexistente NO-EXISTE/);
  editJson(dir, 'transporte.geojson', (doc) => {
    doc.features.find((f) => f.properties.kind === 'stop').geometry.coordinates = [-66.85, 120];
  });
  assert.throws(() => loadTransport(dir), /fuera de rango WGS84/);
});

test('rutas con horario explícito y rutas estimadas se distinguen', () => {
  const doc = loadScheduleDoc();
  const now = new Date('2026-12-20T09:10:00Z'); // 05:10 en America/Caracas
  const scheduled = getRouteScheduleStatus(doc, 'T1', now);
  assert.equal(scheduled.source, 'scheduled');
  assert.equal(scheduled.estimated, false);
  assert.equal(scheduled.next_departure, '05:30');
  assert.equal(scheduled.wait_minutes, 20);
  const estimated = getRouteScheduleStatus(doc, 'T2', now);
  assert.equal(estimated.source, 'estimated');
  assert.equal(estimated.estimated, true);
  assert.equal(estimated.next_departure, '06:00');
  assert.equal(estimated.wait_minutes, 50);
  assert.equal(estimated.headway_min, 20);
});

test('estimación inválida y ruta programada fuera de su día no fingen servicio', () => {
  assert.throws(() => validateScheduleDoc({
    timezone: 'America/Caracas',
    routes: {},
    estimates: { default: { first: '05:30', last: '22:00', headway_min: 0 } }
  }), /intervalo de servicio inválido/);
  const doc = validateScheduleDoc({
    timezone: 'America/Caracas',
    routes: { T1: { days: [1], departures: ['08:00'] } },
    estimates: { default: { first: '05:30', last: '22:00', headway_min: 15 } }
  });
  const status = getRouteScheduleStatus(doc, 'T1', new Date('2026-12-20T13:00:00Z')); // domingo
  assert.equal(status.source, 'scheduled');
  assert.equal(status.service_day, false);
  assert.equal(status.next_departure, null);
});

test('la sede seleccionada prioriza menor tiempo y luego menor distancia', () => {
  const ads = [{
    id: 'ad-prueba', title: 'Prueba',
    sites: [
      { id: 'lejos-tiempo', name: 'A', lat: 10.1, lng: -66.1 },
      { id: 'empate-largo', name: 'B', lat: 10.2, lng: -66.2 },
      { id: 'empate-corto', name: 'C', lat: 10.3, lng: -66.3 }
    ]
  }];
  const metrics = {
    '-66.1': { duracion_min: 12, distancia_m: 300 },
    '-66.2': { duracion_min: 8, distancia_m: 900 },
    '-66.3': { duracion_min: 8, distancia_m: 650 }
  };
  const graph = {
    limites: { latMin: 9, latMax: 11, lngMin: -68, lngMax: -65 },
    calcularRuta(from, to, mode) {
      const metric = metrics[String(to.lng)];
      return { ...metric, puntos: [from, to], calles: [], aprox: false, fuente: 'fake-' + mode };
    }
  };
  const result = findNearestAdSite(ads, 'ad-prueba', { lat: 10, lng: -66 }, graph);
  assert.equal(result.selected.site_id, 'empate-corto');
  assert.deepEqual(result.candidates.map((c) => c.site_id), ['empate-corto', 'empate-largo', 'lejos-tiempo']);
  assert.equal(result.selected.mode, 'walk');
  assert.equal(result.selected.is_fallback, false);
});

test('fuera de cobertura peatonal se usa recorrido vehicular marcado como alternativa', () => {
  const ads = [{ id: 'ad-x', title: 'X', sites: [{ id: 's1', name: 'S1', lat: 10.5, lng: -66.5 }] }];
  const modes = [];
  const graph = {
    limites: null,
    calcularRuta(from, to, mode) {
      modes.push(mode);
      if (mode === 'walk') return { aprox: true, puntos: [from, to], distancia_m: 1, duracion_min: 1 };
      return { aprox: false, puntos: [from, to], distancia_m: 2300, duracion_min: 6.4, calles: ['Vía vehicular'] };
    }
  };
  const result = findNearestAdSite(ads, 'ad-x', { lat: 10.4, lng: -66.4 }, graph);
  assert.deepEqual(modes, ['walk', 'drive']);
  assert.equal(result.selected.mode, 'drive');
  assert.equal(result.selected.is_fallback, true);
  assert.equal(result.selected.fallback_reason, 'walking_route_unavailable');
  assert.equal(result.selected.duration_min, 6.4);
  assert.equal(result.selected.distance_m, 2300);
});

test('con la red vial versionada el tótem de Chacao elige la sede peatonal más cercana', () => {
  const ads = loadAds().ads;
  const loaded = loadRoadGraph(path.join(ROOT, 'services/gateway/data/maps/caracas.json'));
  assert.ok(loaded?.graph);
  const result = findNearestAdSite(ads, 'ad-food-las-mercedes', { lat: 10.493031, lng: -66.854536 }, loaded.graph);
  assert.equal(result.selected.site_id, 'ad-food-las-mercedes-altamira');
  assert.equal(result.selected.mode, 'walk');
  assert.ok(result.selected.points.length > 2);
  assert.ok(result.selected.duration_min > 0);
  assert.ok(result.selected.distance_m > 0);
  for (let i = 1; i < result.candidates.length; i += 1) {
    const previous = result.candidates[i - 1];
    const current = result.candidates[i];
    assert.ok(previous.duration_min < current.duration_min ||
      (previous.duration_min === current.duration_min && previous.distance_m <= current.distance_m));
  }
});

test('fuera de los límites peatonales la red vial real produce alternativa vehicular', () => {
  const ads = loadAds().ads;
  const loaded = loadRoadGraph(path.join(ROOT, 'services/gateway/data/maps/caracas.json'));
  const result = findNearestAdSite(ads, 'ad-food-las-mercedes', { lat: 10.55, lng: -66.85 }, loaded.graph);
  assert.equal(result.selected.mode, 'drive');
  assert.equal(result.selected.is_fallback, true);
  assert.equal(result.selected.fallback_reason, 'outside_walking_coverage');
  assert.ok(result.selected.points.length > 2);
  assert.ok(result.selected.duration_min > 0);
  assert.ok(result.selected.distance_m > 0);
});

test('si el usuario está en una sede, esa sede gana sin recorrido', () => {
  const ads = loadAds().ads;
  const loaded = loadRoadGraph(path.join(ROOT, 'services/gateway/data/maps/caracas.json'));
  const result = findNearestAdSite(ads, 'ad-food-las-mercedes', { lat: 10.4805, lng: -66.8585 }, loaded.graph);
  assert.equal(result.selected.site_id, 'ad-food-las-mercedes-principal');
  assert.equal(result.selected.mode, 'walk');
  assert.equal(result.selected.duration_min, 0);
  assert.equal(result.selected.distance_m, 0);
  assert.equal(result.candidates.length, 2);
});

test('anuncio inexistente o ancla inválida no devuelven una sede ficticia', () => {
  assert.throws(() => findNearestAdSite([], 'no-existe', { lat: 10, lng: -66 }, {}), (error) => error.status === 404);
  assert.throws(() => findNearestAdSite([{ id: 'x', sites: [] }], 'x', { lat: 100, lng: -66 }, {}), (error) => error.status === 400);
});
