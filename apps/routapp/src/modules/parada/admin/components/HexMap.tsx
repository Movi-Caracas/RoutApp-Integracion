export interface HexDest { id: string; nombre: string; lat: number; lng: number; visitas: number; usuarios?: number; rutas?: number; share?: number }

interface Props { destinos: HexDest[]; titulo?: string }

const R = 24; // radio del hexágono
const SQRT3 = Math.sqrt(3);

function hexPoints(cx: number, cy: number, r: number): string {
  const pts: string[] = [];
  for (let i = 0; i < 6; i++) {
    const a = (Math.PI / 180) * (60 * i - 30);
    pts.push(`${(cx + r * Math.cos(a)).toFixed(1)},${(cy + r * Math.sin(a)).toFixed(1)}`);
  }
  return pts.join(' ');
}

/** Análisis hexagonal: malla hexagonal + hexbin por área con intensidad. */
export function HexMap({ destinos, titulo = 'Análisis hexagonal · densidad por área' }: Props) {
  const W = 560, H = 340, pad = 46;
  if (!destinos.length) return <p className="muted">Sin datos todavía.</p>;

  const lats = destinos.map((d) => d.lat), lngs = destinos.map((d) => d.lng);
  const minLat = Math.min(...lats), maxLat = Math.max(...lats);
  const minLng = Math.min(...lngs), maxLng = Math.max(...lngs);
  const spanLat = (maxLat - minLat) || 0.01, spanLng = (maxLng - minLng) || 0.01;

  const proj = (d: HexDest) => ({
    x: pad + (d.lng - minLng) / spanLng * (W - 2 * pad),
    y: pad + (maxLat - d.lat) / spanLat * (H - 2 * pad)
  });

  // hexbin: agrupar puntos en celdas hexagonales
  const cells = new Map<string, { cx: number; cy: number; v: number; names: string[] }>();
  const cellW = R * 1.5, cellH = R * SQRT3;
  for (const d of destinos) {
    const { x, y } = proj(d);
    // coordenadas axiales (pointy-top)
    const col = Math.round(x / cellW);
    const row = Math.round((y - (col % 2 ? cellH / 2 : 0)) / cellH);
    const cx = col * cellW;
    const cy = row * cellH + (col % 2 ? cellH / 2 : 0);
    const key = `${col},${row}`;
    const cur = cells.get(key) ?? { cx, cy, v: 0, names: [] };
    cur.v += d.visitas;
    cur.names.push(d.nombre);
    cells.set(key, cur);
  }

  // malla hexagonal de fondo
  const grid: string[] = [];
  const cols = Math.ceil((W + 2 * pad) / cellW) + 1;
  const rows = Math.ceil((H + 2 * pad) / cellH) + 1;
  for (let col = -1; col < cols; col++) {
    for (let row = -1; row < rows; row++) {
      const cx = col * cellW;
      const cy = row * cellH + (col % 2 ? cellH / 2 : 0);
      grid.push(`<polygon points="${hexPoints(cx, cy, R - 1)}" fill="none" stroke="rgba(148,163,184,0.10)" stroke-width="1"/>`);
    }
  }

  const maxV = Math.max(1, ...[...cells.values()].map((c) => c.v));
  const maxDest = Math.max(1, ...destinos.map((d) => d.visitas));

  const cellSvg = [...cells.values()].map((c) => {
    const intensity = 0.15 + 0.55 * (c.v / maxV);
    return `<polygon points="${hexPoints(c.cx, c.cy, R - 2)}" fill="rgba(0,115,255,${intensity.toFixed(3)})" stroke="#0073FF" stroke-width="1.2"><title>${c.names.join(', ')}: ${c.v}</title></polygon>`;
  }).join('');

  // etiquetas de destino
  const labels = destinos.map((d) => {
    const { x, y } = proj(d);
    const size = 2 + 6 * Math.sqrt(d.visitas / maxDest);
    return `<g><polygon points="${hexPoints(x, y, size)}" fill="rgba(251,191,36,0.85)" stroke="#02060d" stroke-width="1"/><text x="${x.toFixed(1)}" y="${(y - size - 3).toFixed(1)}" text-anchor="middle" font-size="10" fill="#e2e8f0">${d.nombre}</text></g>`;
  }).join('');

  return (
    <div className="hex-analysis">
      <h2>{titulo}</h2>
      <div className="card">
        <svg className="mapa hex" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Malla hexagonal por área">
          <g dangerouslySetInnerHTML={{ __html: grid.join('') }} />
          <g dangerouslySetInnerHTML={{ __html: cellSvg }} />
          <g dangerouslySetInnerHTML={{ __html: labels }} />
        </svg>
        <div className="hex-legend muted">
          <span>Hexágono = celda de área · intensidad = visitas</span>
          <span>Punto ámbar = lugar · tamaño = visitas</span>
        </div>
      </div>
    </div>
  );
}
