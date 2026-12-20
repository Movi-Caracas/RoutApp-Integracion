/**
 * Contrato de los tres espacios GeoJSON del placeholder de RutApp.
 *
 * Cada espacio es un FeatureCollection independiente. La fuente de horarios
 * vive aparte. Los datos se leen de archivos reemplazables; no se mezclan
 * entidades de transporte, publicidad y sitios de importancia.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const GATEWAY_ROOT = path.resolve(__dirname, '..', '..');
export const DEFAULT_PLACEHOLDER_DIR =
  process.env.ROUTAPP_PLACEHOLDER_DATA_DIR || path.join(GATEWAY_ROOT, 'data', 'placeholder');

export const PLACEHOLDER_FILES = Object.freeze({
  transport: 'transporte.geojson',
  ads: 'publicidad.geojson',
  important: 'sitios_importancia.geojson',
  schedules: 'horarios.json'
});

export class PlaceholderDataError extends Error {
  constructor(message, details = []) {
    super(message);
    this.name = 'PlaceholderDataError';
    this.status = 422;
    this.details = details;
  }
}

export function resolvePlaceholderDir(dataDir = DEFAULT_PLACEHOLDER_DIR) {
  return path.resolve(dataDir);
}

function readJson(filePath, label) {
  let text;
  try {
    text = fs.readFileSync(filePath, 'utf8');
  } catch {
    throw new PlaceholderDataError(`No se pudo leer ${label}.`);
  }
  try {
    return JSON.parse(text);
  } catch {
    throw new PlaceholderDataError(`${label} no contiene JSON válido.`);
  }
}

function assertObject(value, label) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new PlaceholderDataError(`${label} debe ser un objeto.`);
  }
}

function assertNonEmptyString(value, label) {
  if (typeof value !== 'string' || !value.trim()) {
    throw new PlaceholderDataError(`${label} es obligatorio y debe ser texto no vacío.`);
  }
  return value.trim();
}

function crsName(raw) {
  if (raw?.crs == null) return 'WGS84 (sin miembro crs)';
  if (typeof raw.crs === 'string') return raw.crs;
  return String(raw.crs?.properties?.name || '');
}

export function validateCrs(raw, label) {
  if (raw?.crs == null) return 'EPSG:4326';
  const name = crsName(raw);
  if (!/(CRS84|EPSG(?:::?|:)4326)/i.test(name)) {
    throw new PlaceholderDataError(`${label}: CRS no soportado (${name || 'sin nombre'}); use EPSG:4326/CRS84.`);
  }
  return 'EPSG:4326';
}

function validatePosition(position, label) {
  if (!Array.isArray(position) || position.length < 2) {
    throw new PlaceholderDataError(`${label}: posición inválida.`);
  }
  const lon = Number(position[0]);
  const lat = Number(position[1]);
  if (!Number.isFinite(lon) || !Number.isFinite(lat) || lon < -180 || lon > 180 || lat < -90 || lat > 90) {
    throw new PlaceholderDataError(`${label}: coordenadas fuera de rango WGS84.`);
  }
  return { lat, lng: lon };
}

function validateLine(coordinates, label) {
  if (!Array.isArray(coordinates) || coordinates.length < 2) {
    throw new PlaceholderDataError(`${label}: una línea necesita al menos dos posiciones.`);
  }
  coordinates.forEach((position, index) => validatePosition(position, `${label}[${index}]`));
}

function validateGeometry(geometry, expected, label) {
  if (!geometry || typeof geometry !== 'object') {
    throw new PlaceholderDataError(`${label}: geometría obligatoria.`);
  }
  if (!expected.includes(geometry.type)) {
    throw new PlaceholderDataError(`${label}: tipo ${geometry.type || 'desconocido'} no permitido aquí (${expected.join(', ')}).`);
  }
  if (geometry.type === 'Point') {
    return validatePosition(geometry.coordinates, label);
  }
  if (geometry.type === 'LineString') {
    validateLine(geometry.coordinates, label);
  } else if (geometry.type === 'MultiLineString') {
    if (!Array.isArray(geometry.coordinates) || !geometry.coordinates.length) {
      throw new PlaceholderDataError(`${label}: MultiLineString vacío.`);
    }
    geometry.coordinates.forEach((line, index) => validateLine(line, `${label}[${index}]`));
  }
  return null;
}

function readFeatureCollection(filePath, label) {
  const raw = readJson(filePath, label);
  if (!raw || raw.type !== 'FeatureCollection' || !Array.isArray(raw.features)) {
    throw new PlaceholderDataError(`${label}: se esperaba un FeatureCollection con features[].`);
  }
  validateCrs(raw, label);
  return raw;
}

function addUniqueId(seen, id, label) {
  if (seen.has(id)) throw new PlaceholderDataError(`${label}: identificador duplicado ${id}.`);
  seen.add(id);
}

export function loadTransport(dataDir = DEFAULT_PLACEHOLDER_DIR) {
  const label = PLACEHOLDER_FILES.transport;
  const raw = readFeatureCollection(path.join(resolvePlaceholderDir(dataDir), label), label);
  const routes = [];
  const stops = [];
  const routeIds = new Set();
  const stopIds = new Set();

  raw.features.forEach((feature, index) => {
    const at = `${label}:features[${index}]`;
    assertObject(feature, at);
    const props = feature.properties || {};
    if (props.kind === 'route') {
      const id = assertNonEmptyString(props.id, `${at}.properties.id`);
      validateGeometry(feature.geometry, ['LineString', 'MultiLineString'], `${at}.geometry`);
      addUniqueId(routeIds, id, label);
      routes.push({
        id,
        code: String(props.code || id).trim(),
        name: assertNonEmptyString(props.name, `${at}.properties.name`),
        mode: assertNonEmptyString(props.mode, `${at}.properties.mode`).toLowerCase(),
        color: String(props.color || '#2563eb'),
        description: String(props.description || ''),
        geometry: feature.geometry
      });
    } else if (props.kind === 'stop') {
      const id = assertNonEmptyString(props.id, `${at}.properties.id`);
      const position = validateGeometry(feature.geometry, ['Point'], `${at}.geometry`);
      addUniqueId(stopIds, id, label);
      if (props.route_ids !== undefined && !Array.isArray(props.route_ids)) {
        throw new PlaceholderDataError(`${at}: route_ids debe ser un arreglo.`);
      }
      const routeRefs = Array.isArray(props.route_ids) ? props.route_ids.map(String) : [];
      const order = props.order == null ? null : Number(props.order);
      if (order !== null && !Number.isFinite(order)) {
        throw new PlaceholderDataError(`${at}: order debe ser numérico.`);
      }
      stops.push({
        id,
        name: assertNonEmptyString(props.name, `${at}.properties.name`),
        route_ids: routeRefs,
        order,
        address: String(props.address || ''),
        lat: position.lat,
        lng: position.lng
      });
    } else {
      throw new PlaceholderDataError(`${at}: kind debe ser route o stop.`);
    }
  });

  for (const stop of stops) {
    if (!stop.route_ids.length) {
      throw new PlaceholderDataError(`${label}: la parada ${stop.id} necesita route_ids.`);
    }
    for (const routeId of stop.route_ids) {
      if (!routeIds.has(routeId)) {
        throw new PlaceholderDataError(`${label}: la parada ${stop.id} referencia la ruta inexistente ${routeId}.`);
      }
    }
  }

  return { crs: 'EPSG:4326', routes, stops };
}

function localizedValue(value) {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    const es = String(value.es || value.en || '');
    return { es, en: String(value.en || es) };
  }
  return null;
}

export function loadAds(dataDir = DEFAULT_PLACEHOLDER_DIR) {
  const label = PLACEHOLDER_FILES.ads;
  const raw = readFeatureCollection(path.join(resolvePlaceholderDir(dataDir), label), label);
  const groups = new Map();
  const siteIds = new Set();

  raw.features.forEach((feature, index) => {
    const at = `${label}:features[${index}]`;
    assertObject(feature, at);
    const props = feature.properties || {};
    if (props.kind !== 'ad_site') {
      throw new PlaceholderDataError(`${at}: este archivo solo admite kind=ad_site.`);
    }
    const position = validateGeometry(feature.geometry, ['Point'], `${at}.geometry`);
    const adId = assertNonEmptyString(props.ad_id, `${at}.properties.ad_id`);
    const siteId = assertNonEmptyString(props.site_id || props.id, `${at}.properties.site_id`);
    addUniqueId(siteIds, siteId, label);
    const name = assertNonEmptyString(props.name, `${at}.properties.name`);
    const site = {
      id: siteId,
      name,
      address: String(props.address || ''),
      lat: position.lat,
      lng: position.lng
    };
    let group = groups.get(adId);
    if (!group) {
      group = {
        id: adId,
        title: String(props.title || name),
        subtitle: String(props.subtitle || ''),
        body: String(props.body || ''),
        tag: String(props.tag || 'Publicidad'),
        cta: String(props.cta || 'Ver ubicación'),
        url: String(props.url || ''),
        image: String(props.image || ''),
        video: String(props.video || ''),
        accent: String(props.accent || '#7c3aed'),
        kind: String(props.ad_kind || 'tip'),
        sites: []
      };
      groups.set(adId, group);
    }
    group.sites.push(site);
  });

  return { crs: 'EPSG:4326', ads: Array.from(groups.values()) };
}

export function loadImportantSites(dataDir = DEFAULT_PLACEHOLDER_DIR) {
  const label = PLACEHOLDER_FILES.important;
  const raw = readFeatureCollection(path.join(resolvePlaceholderDir(dataDir), label), label);
  const sites = [];
  const ids = new Set();

  raw.features.forEach((feature, index) => {
    const at = `${label}:features[${index}]`;
    assertObject(feature, at);
    const props = feature.properties || {};
    if (props.kind !== 'important_site') {
      throw new PlaceholderDataError(`${at}: este archivo solo admite kind=important_site (sin publicidad).`);
    }
    const id = assertNonEmptyString(props.id, `${at}.properties.id`);
    const position = validateGeometry(feature.geometry, ['Point'], `${at}.geometry`);
    addUniqueId(ids, id, label);
    sites.push({
      id,
      name: assertNonEmptyString(props.name, `${at}.properties.name`),
      category: assertNonEmptyString(props.category, `${at}.properties.category`).toLowerCase(),
      address: String(props.address || ''),
      lat: position.lat,
      lng: position.lng
    });
  });

  return { crs: 'EPSG:4326', sites };
}

export { readJson, assertObject, assertNonEmptyString };
