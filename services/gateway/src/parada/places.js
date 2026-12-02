/**
 * Directorio local de lugares cercanos (OpenStreetMap PBF + lugares_directorio.json).
 */
import fs from 'node:fs';
import { DESTINOS, TOTEM_ORIGEN, metros } from './routing.js';

export function loadPlacesDirectory(filePath) {
  if (!filePath || !fs.existsSync(filePath)) return [];
  try {
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    if (Array.isArray(parsed)) return parsed;
    if (Array.isArray(parsed.lugares)) return parsed.lugares;
    return [];
  } catch {
    return [];
  }
}

export function queryPlaces(lugares, query = {}) {
  const destId = String(query.destino || '').trim().toLowerCase();
  const dest = DESTINOS[destId];
  const lat = Number.isFinite(Number(query.lat)) ? Number(query.lat) : dest ? dest.lat : TOTEM_ORIGEN.lat;
  const lng = Number.isFinite(Number(query.lng)) ? Number(query.lng) : dest ? dest.lng : TOTEM_ORIGEN.lng;
  const radiusM = Number.isFinite(Number(query.radio || query.radius))
    ? Number(query.radio || query.radius)
    : 3000;
  const kind = String(query.kind || query.categoria || '').trim().toLowerCase();
  const q = String(query.q || '').trim().toLowerCase();
  const limit = Math.min(100, Math.max(1, Number(query.limit) || 25));

  const centro = { lat, lng };
  const results = [];

  for (const item of lugares) {
    if (typeof item.lat !== 'number' || typeof item.lng !== 'number') continue;
    if (kind && String(item.kind || '').toLowerCase() !== kind) continue;
    if (q) {
      const hay = `${item.name || ''} ${item.address || ''} ${item.kind || ''}`.toLowerCase();
      if (!hay.includes(q)) continue;
    }
    const dist = Math.round(metros(centro, { lat: item.lat, lng: item.lng }));
    if (dist <= radiusM || q) {
      results.push({ ...item, distancia_m: dist });
    }
  }

  results.sort((a, b) => a.distancia_m - b.distancia_m);
  return {
    origen: centro,
    total: results.length,
    lugares: results.slice(0, limit)
  };
}
