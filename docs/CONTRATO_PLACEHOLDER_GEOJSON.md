# Placeholder de datos de RutApp

Los archivos de `services/gateway/data/placeholder/` son espacios independientes.
Se puede cambiar su contenido sin modificar el código, o apuntar a otro directorio
con `ROUTAPP_PLACEHOLDER_DATA_DIR`.

## 1. Transporte: `transporte.geojson`

`FeatureCollection` WGS84 (`crs` omitido o CRS84/EPSG:4326).

- `kind: "route"`: `LineString` o `MultiLineString`. Obligatorios `id`, `name`, `mode`; opcionales `code`, `color`, `description`.
- `kind: "stop"`: `Point`. Obligatorios `id`, `name`, `route_ids`; opcionales `order`, `address`.
- Cada `route_ids` debe referenciar una ruta existente del mismo archivo.

La API normalizada queda en `GET /api/placeholder/transporte`.

## 2. Publicidad: `publicidad.geojson`

Solo contiene sedes publicitarias (`kind: "ad_site"`, geometría `Point`).

- Obligatorios: `ad_id`, `site_id`, `name`.
- Opcionales de sede: `address`.
- Opcionales del anuncio, tomados de su primera sede: `title`, `subtitle`, `body`, `tag`, `cta`, `url`, `image`, `video`, `accent`, `ad_kind`.
- Las sedes con igual `ad_id` forman un anuncio con varias ubicaciones.

`GET /api/placeholder/publicidad` devuelve los anuncios agrupados.
`GET /api/placeholder/publicidad/:adId/ubicacion-cercana?lat=...&lng=...` compara
las sedes del anuncio desde la ubicación recibida (usuario o tótem): primero
menor tiempo de recorrido peatonal y después menor distancia. Si el origen o el
destino están fuera de la cobertura peatonal, devuelve un recorrido vehicular
marcado `mode: "drive"` e `is_fallback: true`.

## 3. Sitios de importancia sin publicidad: `sitios_importancia.geojson`

Solo contiene `kind: "important_site"` con geometría `Point`. Obligatorios:
`id`, `name`, `category`; opcional `address`. Se sirve en
`GET /api/placeholder/sitios-importancia`.

## 4. Horarios: `horarios.json`

Fuente separada del GeoJSON de transporte.

- `timezone`: zona IANA, por ejemplo `America/Caracas`.
- `routes.[id].departures`: horas exactas `HH:MM`; `days` opcional con enteros
  `0` (domingo) a `6` (sábado).
- `estimates.default`: `{ first, last, headway_min }`.
- `estimates.routes.[id]`: sobrescribe la estimación para una ruta sin horario exacto.

`GET /api/placeholder/horarios/:routeId` devuelve `source: "scheduled"` para una
ruta con horario explícito y `source: "estimated"` para las demás. Las horas se
calculan con la zona horaria indicada y la hora actual; no se usa GPS.

`GET /api/placeholder/estado` resume los cuatro espacios cargados.

Un archivo inválido (JSON, CRS, tipo geométrico, referencias o duplicados) se
rechaza con HTTP 422; no se reetiqueta silenciosamente.
