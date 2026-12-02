/**
 * Subagente 4: QA_MonitorAgent — Integridad geoespacial, latencia y filtrado antispam.
 */

const CARACAS_BBOX = { minLon: -67.3, maxLon: -66.5, minLat: 10.2, maxLat: 10.7 };

export const QA_MonitorAgent = {
  async detect_anomalous_coordinates({ geojson }) {
    const anomalies = [];
    for (const [idx, feature] of (geojson?.features || []).entries()) {
      const coords = feature?.geometry?.type === 'Point'
        ? [feature.geometry.coordinates]
        : (feature?.geometry?.coordinates || []).flat(2);

      for (let i = 0; i < coords.length; i += 2) {
        const [lon, lat] = Array.isArray(coords[i]) ? coords[i] : [coords[i], coords[i + 1]];
        if (
          typeof lon !== 'number' || typeof lat !== 'number' ||
          lon < CARACAS_BBOX.minLon || lon > CARACAS_BBOX.maxLon ||
          lat < CARACAS_BBOX.minLat || lat > CARACAS_BBOX.maxLat
        ) {
          anomalies.push({ featureIndex: idx, lon, lat, reason: 'Fuera de rango de Caracas' });
          break;
        }
      }
    }
    return { anomalous_count: anomalies.length, anomalies };
  },

  async check_api_latency({ service_name = 'api', url }) {
    if (!url) return { service_name, status: 'skipped', latency_ms: 0 };
    const start = Date.now();
    const res = await fetch(url);
    return { service_name, status: res.ok ? 'healthy' : 'degraded', http_status: res.status, latency_ms: Date.now() - start };
  },

  async flag_spam_reports({ user_id, report_content = '', recent_reports = [] }) {
    const normalized = report_content.trim().toLowerCase();
    const duplicate = recent_reports.some((r) => r.user_id === user_id && r.content?.trim().toLowerCase() === normalized);
    return { flagged: duplicate || normalized.length < 4, reason: duplicate ? 'duplicate' : (normalized.length < 4 ? 'too_short' : null) };
  }
};
