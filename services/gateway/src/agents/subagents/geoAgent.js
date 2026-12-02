/**
 * Subagente 1: GeoAgent — Procesamiento geoespacial y rutas terrestres.
 */
import { simplifyGeometry } from '../../backend/src/lib/douglasPeucker.js';
import { queryRoutesByBbox } from '../../backend/src/lib/supabase.js';
import { validateGeoJSON } from '../../backend/src/worker.js';

function haversineKm([lon1, lat1], [lon2, lat2]) {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

export const GeoAgent = {
  async query_postgis_routes({ bbox, route_type }) {
    if (!Array.isArray(bbox) || bbox.length !== 4) {
      throw new Error('bbox debe ser [minLon, minLat, maxLon, maxLat].');
    }
    const dbRes = await queryRoutesByBbox(bbox);
    const features = (dbRes.ok && Array.isArray(dbRes.data) ? dbRes.data : [])
      .filter((r) => !route_type || r.metadata?.route_type === route_type)
      .map((r) => ({ type: 'Feature', id: r.id, properties: { name: r.name, ...r.metadata }, geometry: r.geojson }));

    return { type: 'FeatureCollection', features };
  },

  async parse_and_validate_geojson({ geojson }) {
    validateGeoJSON(geojson);
    return {
      valid: true,
      feature_count: geojson.features.length,
      properties_sample: geojson.features.slice(0, 5).map((f) => f.properties || {})
    };
  },

  async calculate_route_metrics({ origin, destination, avgSpeedKmh = 24 }) {
    const distance_km = Number(haversineKm(origin, destination).toFixed(2));
    const estimated_minutes = Math.max(1, Math.round((distance_km / avgSpeedKmh) * 60));
    return { distance_km, estimated_minutes, elevation_delta_m: 0 };
  },

  async simplify_geometry({ geojson, tolerance = 0.0001 }) {
    return simplifyGeometry(geojson, tolerance);
  }
};
