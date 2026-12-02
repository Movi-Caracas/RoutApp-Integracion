# Gestor de datos

Python queda como gestor de datos del proyecto. No sirve la interfaz ni la API
principal; esas tareas son del backend Go.

## Dolar

`actualizar_dolar.py` consulta `https://ve.dolarapi.com/v1/dolares` y escribe
un cache atomico en `data/dolar/dolares.json`.

El frontend nunca llama a DolarAPI. Go lee el cache y lo publica en:

- `GET /api/dolar`
- `GET /api/dolar/oficial`

Uso:

```bash
.venv/bin/python data_manager/actualizar_dolar.py
```

Si la red falla, el cache anterior se conserva y Go sigue sirviendo la ultima
cotizacion disponible.
