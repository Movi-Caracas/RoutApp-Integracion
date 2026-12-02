/**
 * Worker de Procesamiento GeoJSON para Railway.
 * Valida archivos GeoJSON, simplifica geometrías densas con Douglas-Peucker
 * e inserta las rutas normalizadas en Supabase PostGIS.
 */
import { simplifyGeometry } from './lib/douglasPeucker.js';
import { supabaseRequest } from './lib/supabase.js';

const ALLOWED_TYPES = new Set(['Point', 'LineString', 'MultiLineString', 'Polygon']);

export function validateGeoJSON(geojson) {
  if (!geojson || geojson.type !== 'FeatureCollection' || !Array.isArray(geojson.features)) {
    throw new Error('Se esperaba un GeoJSON FeatureCollection válido con arreglo features.');
  }
  for (const feature of geojson.features) {
    if (!feature?.geometry || !ALLOWED_TYPES.has(feature.geometry.type)) {
      throw new Error(`Geometría no soportada: ${feature?.geometry?.type || 'desconocida'}`);
    }
  }
  return true;
}

export async function processGeoJSONUpload(geojson, { tolerance = 0.0001 } = {}) {
  validateGeoJSON(geojson);

  const records = geojson.features.map((feature, index) => {
    const props = feature.properties || {};
    const simplified = simplifyGeometry(feature.geometry, tolerance);
    return {
      name: props.name || `Ruta-${index + 1}`,
      route_code: props.route_code || null,
      metadata: props,
      geom: `SRID=4326;${geometryToWkt(simplified)}`
    };
  });

  const result = await supabaseRequest('/rest/v1/routes_geojson?on_conflict=route_code', {
    method: 'POST',
    body: records,
    headers: { Prefer: 'resolution=merge-duplicates,return=representation' }
  });

  return { processed: records.length, supabase: result };
}

function geometryToWkt(geom) {
  const pair = (c) => `${c[0]} ${c[1]}`;
  if (geom.type === 'Point') return `POINT(${pair(geom.coordinates)})`;
  if (geom.type === 'LineString') return `LINESTRING(${geom.coordinates.map(pair).join(',')})`;
  if (geom.type === 'MultiLineString') {
    const lines = geom.coordinates.map((line) => `(${line.map(pair).join(',')})`).join(',');
    return `MULTILINESTRING(${lines})`;
  }
  if (geom.type === 'Polygon') {
    const rings = geom.coordinates.map((ring) => `(${ring.map(pair).join(',')})`).join(',');
    return `POLYGON(${rings})`;
  }
  throw new Error(`No se pudo serializar a WKT: ${geom.type}`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  console.log('[worker] GeoJSON Worker listo para escuchar cola de procesamiento.');
}
