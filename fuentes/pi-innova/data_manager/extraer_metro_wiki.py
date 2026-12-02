#!/usr/bin/env python3
"""Extrae estaciones del Metro de Caracas desde Wikipedia usando BeautifulSoup4.

Uso:
  .venv/bin/python data_manager/extraer_metro_wiki.py
  .venv/bin/python data_manager/extraer_metro_wiki.py --salida data/maps/metro_wiki.json

Fuente: https://es.wikipedia.org/wiki/Metro_de_Caracas (tabla "Lista de estaciones").
El script es de preparación offline: descarga, parsea con bs4 y guarda JSON local.
"""

from __future__ import annotations

import argparse
import json
import re
import unicodedata
from datetime import datetime, timezone
from pathlib import Path

import bs4
import requests

RAIZ = Path(__file__).resolve().parents[1]
URL = "https://es.wikipedia.org/wiki/Metro_de_Caracas"
UA = "TotemDataManager/1.0 (+https://github.com/PIINNOVA/P4NT4LL4S)"


def norm(texto: str) -> str:
    base = unicodedata.normalize("NFKD", texto or "")
    base = "".join(c for c in base if not unicodedata.combining(c))
    base = re.sub(r"[^a-z0-9]+", " ", base.lower()).strip()
    return base


def cargar_coordenadas_locales() -> dict[str, dict]:
    """Índice nombre normalizado -> {lat,lng,tipo} desde paradas OSM locales."""
    ruta = RAIZ / "data/maps/caracas.json"
    if not ruta.exists():
        return {}
    data = json.loads(ruta.read_text(encoding="utf-8"))
    idx: dict[str, dict] = {}
    for p in data.get("paradas", []):
        nombre = str(p.get("nombre") or "").strip()
        if not nombre:
            continue
        clave = norm(nombre)
        item = {
            "lat": p.get("lat"),
            "lng": p.get("lng"),
            "tipo_osm": p.get("tipo"),
            "nombre_osm": nombre,
        }
        # preferir station/subway_entrance sobre bus_stop
        prev = idx.get(clave)
        prioridad = {"station": 3, "subway_entrance": 2, "stop": 1, "stop_position": 1, "bus_stop": 0}
        if prev is None or prioridad.get(str(item["tipo_osm"]), -1) > prioridad.get(str(prev.get("tipo_osm")), -1):
            idx[clave] = item
    return idx


def parsear_estaciones(html: str) -> list[dict]:
    soup = bs4.BeautifulSoup(html, "html.parser")
    h = soup.find(id="Lista_de_estaciones")
    if not h:
        span = soup.find("span", string=re.compile(r"Lista de estaciones", re.I))
        h = span.parent if span else None
    if not h:
        raise RuntimeError("No se encontró la sección 'Lista de estaciones' en Wikipedia")

    node = h.parent if getattr(h, "name", "") == "span" else h
    lineas: list[dict] = []
    for el in node.find_all_next():
        if el.name == "h2":
            break
        if el.name != "table":
            continue
        for row in el.find_all("tr"):
            celdas = row.find_all(["th", "td"])
            if len(celdas) < 2:
                continue
            linea_txt = celdas[0].get_text(" ", strip=True)
            m = re.search(r"Línea\s*(\d+)", linea_txt, re.I)
            if not m:
                continue
            linea = m.group(1)
            estaciones_raw = celdas[1].get_text(" • ", strip=True)
            # separar por bullets; Wikipedia usa •
            partes = [p.strip() for p in re.split(r"\s*[•·]\s*", estaciones_raw) if p.strip()]
            estaciones = []
            for p in partes:
                # ramas tipo "Zoológico / Ruiz Pineda / Las Adjuntas"
                alternativas = [a.strip() for a in re.split(r"\s*/\s*", p) if a.strip()]
                for nombre in alternativas:
                    limpio = re.sub(r"\s+", " ", nombre).strip()
                    if not limpio:
                        continue
                    estaciones.append({
                        "nombre": limpio,
                        "transferencia": bool(celdas[1].find("strong", string=re.compile(re.escape(limpio)))),
                    })
            # dedupe preservando orden
            vista = set()
            dedup = []
            for e in estaciones:
                k = norm(e["nombre"])
                if not k or k in vista:
                    continue
                vista.add(k)
                dedup.append(e)
            lineas.append({"linea": linea, "nombre": linea_txt, "estaciones": dedup})
    if not lineas:
        raise RuntimeError("No se pudieron extraer líneas/estaciones")
    return lineas


def enriquecer(lineas: list[dict], coords: dict[str, dict]) -> list[dict]:
    for linea in lineas:
        for est in linea["estaciones"]:
            clave = norm(est["nombre"])
            hit = coords.get(clave)
            # probar sin acentos/variantes simples
            if not hit:
                for alias in [clave.replace("metro ", ""), clave.replace(" estacion ", " ")]:
                    hit = coords.get(alias.strip())
                    if hit:
                        break
            if hit and hit.get("lat") is not None and hit.get("lng") is not None:
                est["lat"] = hit["lat"]
                est["lng"] = hit["lng"]
                est["fuente_coords"] = "osm-local"
                est["tipo_osm"] = hit.get("tipo_osm")
            else:
                est["lat"] = None
                est["lng"] = None
                est["fuente_coords"] = "sin-coordenadas"
    return lineas


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--salida", default=str(RAIZ / "data/maps/metro_wiki.json"))
    parser.add_argument("--url", default=URL)
    args = parser.parse_args()

    resp = requests.get(args.url, timeout=30, headers={"User-Agent": UA})
    resp.raise_for_status()

    lineas = parsear_estaciones(resp.text)
    coords = cargar_coordenadas_locales()
    lineas = enriquecer(lineas, coords)

    total = sum(len(l["estaciones"]) for l in lineas)
    con_coords = sum(1 for l in lineas for e in l["estaciones"] if e.get("lat") is not None)
    salida = {
        "fuente": args.url,
        "metodo": "beautifulsoup4+requests",
        "generado_en": datetime.now(timezone.utc).isoformat(),
        "lineas": lineas,
        "resumen": {
            "lineas": len(lineas),
            "estaciones": total,
            "con_coordenadas_osm_local": con_coords,
            "sin_coordenadas": total - con_coords,
        },
    }

    ruta = Path(args.salida)
    ruta.parent.mkdir(parents=True, exist_ok=True)
    ruta.write_text(json.dumps(salida, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"OK: {ruta} ({len(lineas)} líneas, {total} estaciones, {con_coords} con coords OSM local)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
