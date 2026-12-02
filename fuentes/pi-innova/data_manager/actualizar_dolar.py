#!/usr/bin/env python3
"""Actualiza la cotizacion del dolar desde DolarAPI y deja un cache local.

El frontend nunca consulta DolarAPI directamente. Este gestor de datos es el
unico componente que sale a la red y escribe data/dolar/dolares.json. El
backend Go sirve ese cache por /api/dolar y /api/dolar/oficial.
"""

from __future__ import annotations

import json
import os
import sys
from datetime import datetime, timezone
from pathlib import Path

import httpx

RAIZ = Path(__file__).resolve().parents[1]
DESTINO = RAIZ / "data" / "dolar" / "dolares.json"
URL = os.getenv("DOLARAPI_URL", "https://ve.dolarapi.com/v1/dolares")
TIMEOUT = float(os.getenv("DOLARAPI_TIMEOUT", "15"))


#----------------- VALIDAR (COMPROBAR RESPUESTA DE DOLARAPI - INICIO) ------------------#
def validar(datos: object) -> list[dict]:
    if not isinstance(datos, list) or not datos:
        raise ValueError("DolarAPI no devolvio una lista de cotizaciones")
    cotizaciones: list[dict] = []
    for item in datos:
        if not isinstance(item, dict):
            continue
        moneda = str(item.get("moneda", "")).upper()
        fuente = str(item.get("fuente", "")).lower()
        if moneda != "USD" or not fuente:
            continue
        promedio = item.get("promedio")
        if promedio is None:
            compra = item.get("compra")
            venta = item.get("venta")
            if compra is not None and venta is not None:
                promedio = (float(compra) + float(venta)) / 2
        if promedio is None:
            continue
        cotizaciones.append(
            {
                "moneda": moneda,
                "fuente": fuente,
                "nombre": item.get("nombre") or fuente,
                "compra": item.get("compra"),
                "venta": item.get("venta"),
                "promedio": float(promedio),
                "fechaActualizacion": item.get("fechaActualizacion"),
            }
        )
    if not cotizaciones:
        raise ValueError("DolarAPI no devolvio cotizaciones USD validas")
    return cotizaciones


#----------------- VALIDAR (COMPROBAR RESPUESTA DE DOLARAPI - FIN) ------------------#


#----------------- GUARDAR (ESCRITURA ATOMICA DEL CACHE - INICIO) ------------------#
def guardar(cotizaciones: list[dict]) -> None:
    DESTINO.parent.mkdir(parents=True, exist_ok=True)
    salida = {
        "actualizado_en": datetime.now(timezone.utc).isoformat(),
        "fuente": "dolarapi.com",
        "url": URL,
        "dolares": cotizaciones,
    }
    temporal = DESTINO.with_suffix(".tmp")
    temporal.write_text(json.dumps(salida, ensure_ascii=False, indent=2), encoding="utf-8")
    temporal.replace(DESTINO)
#----------------- GUARDAR (ESCRITURA ATOMICA DEL CACHE - FIN) ------------------#


#----------------- MAIN (CONSULTAR DOLARAPI Y GUARDAR - INICIO) ------------------#
def main() -> int:
    try:
        with httpx.Client(
            timeout=TIMEOUT,
            headers={
                "Accept": "application/json",
                "User-Agent": "Totem-ParadaInteligente/0.6",
            },
        ) as cliente:
            respuesta = cliente.get(URL)
            respuesta.raise_for_status()
            cotizaciones = validar(respuesta.json())
        guardar(cotizaciones)
        oficial = next((c for c in cotizaciones if c["fuente"] == "oficial"), None)
        if oficial:
            print(f"USD oficial: {oficial['promedio']:.4f} Bs")
        print(f"Cache actualizado en {DESTINO}")
        return 0
    except Exception as exc:  # noqa: BLE001
        print(f"No se pudo actualizar el dolar: {exc}", file=sys.stderr)
        return 1
#----------------- MAIN (CONSULTAR DOLARAPI Y GUARDAR - FIN) ------------------#


if __name__ == "__main__":
    raise SystemExit(main())
