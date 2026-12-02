/**
 * Simplificación de polilíneas GeoJSON mediante el algoritmo Douglas-Peucker.
 */

function perpendicularDistance(point, lineStart, lineEnd) {
  const [px, py] = point;
  const [x1, y1] = lineStart;
  const [x2, y2] = lineEnd;
  const dx = x2 - x1;
  const dy = y2 - y1;

  if (dx === 0 && dy === 0) {
    return Math.hypot(px - x1, py - y1);
  }
  const t = ((px - x1) * dx + (py - y1) * dy) / (dx * dx + dy * dy);
  const projX = x1 + t * dx;
  const projY = y1 + t * dy;
  return Math.hypot(px - projX, py - projY);
}

export function simplifyLineString(coords, tolerance = 0.0001) {
  if (!Array.isArray(coords) || coords.length <= 2) return coords;

  let maxDist = 0;
  let splitIndex = 0;
  const end = coords.length - 1;

  for (let i = 1; i < end; i++) {
    const dist = perpendicularDistance(coords[i], coords[0], coords[end]);
    if (dist > maxDist) {
      maxDist = dist;
      splitIndex = i;
    }
  }

  if (maxDist > tolerance) {
    const left = simplifyLineString(coords.slice(0, splitIndex + 1), tolerance);
    const right = simplifyLineString(coords.slice(splitIndex), tolerance);
    return left.slice(0, -1).concat(right);
  }
  return [coords[0], coords[end]];
}

export function simplifyGeometry(geometry, tolerance = 0.0001) {
  if (!geometry || !geometry.type) return geometry;
  if (geometry.type === 'LineString') {
    return { ...geometry, coordinates: simplifyLineString(geometry.coordinates, tolerance) };
  }
  if (geometry.type === 'MultiLineString') {
    return { ...geometry, coordinates: geometry.coordinates.map((line) => simplifyLineString(line, tolerance)) };
  }
  if (geometry.type === 'Polygon') {
    return { ...geometry, coordinates: geometry.coordinates.map((ring) => simplifyLineString(ring, tolerance)) };
  }
  return geometry;
}
