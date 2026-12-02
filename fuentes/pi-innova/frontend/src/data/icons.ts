// Datos base migrados del HTML de referencia.
// Las coordenadas x/y son esquematicas del mapa original; lat/lng son reales.

export const ICON_PATHS = {
  "pin": "<path d=\"M12 21s-7-6.2-7-11a7 7 0 0114 0c0 4.8-7 11-7 11z\"/><circle cx=\"12\" cy=\"10\" r=\"2.5\"/>",
  "walk": "<circle cx=\"12\" cy=\"5\" r=\"1.2\"/><path d=\"m9 21 3-7 3 7M6 9l6 2 6-2M12 11v3\"/>",
  "bus": "<path d=\"M8 6v6M15 6v6M2 12h19.6\"/><path d=\"M18 18h3s.5-1.7.8-2.8c.1-.4.2-.8.2-1.2 0-.4-.1-.8-.2-1.2l-1.4-5C20.1 6.8 19.1 6 18 6H4a2 2 0 0 0-2 2v10h3\"/><circle cx=\"7\" cy=\"18\" r=\"2\"/><path d=\"M9 18h5\"/><circle cx=\"16\" cy=\"18\" r=\"2\"/>",
  "map": "<polygon points=\"3 6 9 3 15 6 21 3 21 18 15 21 9 18 3 21\"/><path d=\"M9 3v15M15 6v15\"/>",
  "stop": "<rect x=\"5\" y=\"3\" width=\"14\" height=\"9\" rx=\"1.5\"/><path d=\"M12 12v9M8 21h8M9 7.5h6\"/>",
  "bag": "<path d=\"M6 2 3 6v14a2 2 0 002 2h14a2 2 0 002-2V6l-3-4z\"/><path d=\"M3 6h18M16 10a4 4 0 01-8 0\"/>",
  "radio": "<circle cx=\"12\" cy=\"12\" r=\"2\"/><path d=\"M16.2 7.8a6 6 0 010 8.5m-8.5 0a6 6 0 010-8.5m11.3-2.8a10 10 0 010 14.1m-14.1 0a10 10 0 010-14.1\"/>",
  "building": "<rect x=\"4\" y=\"3\" width=\"16\" height=\"18\" rx=\"1\"/><path d=\"M9 21v-5h6v5M8 8h2M14 8h2M8 12h2M14 12h2\"/>",
  "close": "<path d=\"M6 6l12 12M18 6 6 18\"/>",
  "back": "<path d=\"M19 12H5M11 6l-6 6 6 6\"/>",
  "car": "<path d=\"M4 13l1.6-5.2A2 2 0 0 1 7.5 6.5h9a2 2 0 0 1 1.9 1.3L20 13v4H4z\"/><path d=\"M4 13h16M6 17v2M18 17v2\"/><circle cx=\"7.5\" cy=\"15\" r=\"1\"/><circle cx=\"16.5\" cy=\"15\" r=\"1\"/>",
  "health": "<rect x=\"9\" y=\"3\" width=\"6\" height=\"18\" rx=\"1\"/><rect x=\"3\" y=\"9\" width=\"18\" height=\"6\" rx=\"1\"/>"
} as const;
