"""
Seed PostGIS `obstacles` with OSM buildings and water for Jalahalli, Bengaluru.

Usage (from backend/ with venv active):
    python scripts/seed_jalahalli_obstacles.py
"""

from __future__ import annotations

import os
import sys
from pathlib import Path
from typing import Any

import httpx
from dotenv import load_dotenv
from geoalchemy2.shape import from_shape
from shapely import make_valid
from shapely.geometry import MultiPolygon, Polygon, shape
from sqlalchemy import create_engine, select, text
from sqlalchemy.orm import sessionmaker

BACKEND_ROOT = Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

load_dotenv(BACKEND_ROOT / ".env")

from app.models import Obstacle  # noqa: E402

OVERPASS_URLS = [
    "https://overpass-api.de/api/interpreter",
    "https://overpass.kumi.systems/api/interpreter",
]
OVERPASS_HEADERS = {
    "User-Agent": "UGV-Mission-Planner-POC/0.2 (jalahalli-obstacle-seeder)",
    "Accept": "application/json",
}

SOUTH, WEST, NORTH, EAST = 13.025, 77.510, 13.075, 77.570

DATABASE_URL = os.getenv(
    "DATABASE_URL",
    "postgresql+psycopg2://ugv_user:ugv_password@localhost:55432/ugv_planner",
)


def build_overpass_query() -> str:
    bbox = f"{SOUTH},{WEST},{NORTH},{EAST}"
    return f"""
[out:json][timeout:180];
(
  way["building"]({bbox});
  way["natural"="water"]({bbox});
  relation["natural"="water"]({bbox});
  way["landuse"="reservoir"]({bbox});
);
out body;
>;
out skel qt;
"""


def classify(tags: dict[str, Any]) -> str | None:
    if tags.get("building"):
        return "building"
    if tags.get("natural") == "water" or tags.get("landuse") == "reservoir":
        return "water"
    return None


def ring_from_nodes(node_ids: list[int], nodes: dict[int, tuple[float, float]]) -> list[tuple[float, float]] | None:
    coords: list[tuple[float, float]] = []
    for nid in node_ids:
        if nid not in nodes:
            return None
        lat, lon = nodes[nid]
        coords.append((lon, lat))
    if len(coords) < 3:
        return None
    if coords[0] != coords[-1]:
        coords.append(coords[0])
    if len(coords) < 4:
        return None
    return coords


def polygon_from_coords(coords: list[tuple[float, float]]) -> Polygon | None:
    try:
        poly = Polygon(coords)
    except Exception:
        return None
    if not poly.is_valid:
        poly = make_valid(poly)
    if poly.is_empty:
        return None
    if isinstance(poly, MultiPolygon):
        poly = max(poly.geoms, key=lambda g: g.area)
    if not isinstance(poly, Polygon):
        try:
            geom = shape(poly.__geo_interface__)
            if isinstance(geom, MultiPolygon):
                poly = max(geom.geoms, key=lambda g: g.area)
            elif isinstance(geom, Polygon):
                poly = geom
            else:
                return None
        except Exception:
            return None
    if len(poly.exterior.coords) < 4:
        return None
    return poly


def parse_overpass(data: dict[str, Any]) -> list[tuple[int, str, str | None, Polygon]]:
    elements = data.get("elements", [])
    nodes: dict[int, tuple[float, float]] = {}
    ways: dict[int, dict[str, Any]] = {}
    relations: list[dict[str, Any]] = []

    for el in elements:
        etype = el.get("type")
        if etype == "node":
            nodes[el["id"]] = (float(el["lat"]), float(el["lon"]))
        elif etype == "way":
            ways[el["id"]] = el
        elif etype == "relation":
            relations.append(el)

    results: list[tuple[int, str, str | None, Polygon]] = []
    seen_osm: set[int] = set()

    for way_id, way in ways.items():
        tags = way.get("tags") or {}
        category = classify(tags)
        if category is None:
            continue
        ring = ring_from_nodes(way.get("nodes") or [], nodes)
        if ring is None:
            continue
        poly = polygon_from_coords(ring)
        if poly is None:
            continue
        name = tags.get("name")
        results.append((way_id, category, name, poly))
        seen_osm.add(way_id)

    for rel in relations:
        tags = rel.get("tags") or {}
        category = classify(tags)
        if category is None:
            continue
        outer_rings: list[list[tuple[float, float]]] = []
        inner_rings: list[list[tuple[float, float]]] = []
        for member in rel.get("members") or []:
            if member.get("type") != "way":
                continue
            way = ways.get(member.get("ref"))
            if not way:
                continue
            ring = ring_from_nodes(way.get("nodes") or [], nodes)
            if ring is None:
                continue
            role = member.get("role") or "outer"
            if role == "inner":
                inner_rings.append(ring)
            else:
                outer_rings.append(ring)

        if not outer_rings:
            continue

        for outer in outer_rings:
            holes = [
                inner
                for inner in inner_rings
                if Polygon(outer).contains(Polygon(inner).representative_point())
            ]
            try:
                poly = Polygon(outer, holes=holes or None)
            except Exception:
                poly = polygon_from_coords(outer)
                if poly is None:
                    continue
            else:
                if not poly.is_valid:
                    repaired = make_valid(poly)
                    if isinstance(repaired, MultiPolygon):
                        poly = max(repaired.geoms, key=lambda g: g.area)
                    elif isinstance(repaired, Polygon):
                        poly = repaired
                    else:
                        continue
            if not isinstance(poly, Polygon) or len(poly.exterior.coords) < 4:
                continue
            osm_id = -int(rel["id"])
            if osm_id in seen_osm:
                continue
            name = tags.get("name")
            results.append((osm_id, category, name, poly))
            seen_osm.add(osm_id)

    return results


def ensure_schema(engine) -> None:
    with engine.begin() as conn:
        conn.execute(text("CREATE EXTENSION IF NOT EXISTS postgis"))
    from app.database import Base

    Base.metadata.create_all(bind=engine)


def main() -> None:
    print("Fetching OSM buildings/water for Jalahalli via Overpass…")
    query = build_overpass_query()
    data: dict[str, Any] | None = None
    last_error: Exception | None = None
    with httpx.Client(timeout=200.0, headers=OVERPASS_HEADERS) as client:
        for url in OVERPASS_URLS:
            try:
                print(f"  Trying {url} …")
                res = client.post(url, data={"data": query})
                res.raise_for_status()
                data = res.json()
                print(f"  OK from {url}")
                break
            except Exception as exc:
                last_error = exc
                print(f"  Failed: {exc}")
    if data is None:
        print(f"Overpass request failed: {last_error}", file=sys.stderr)
        sys.exit(1)

    features = parse_overpass(data)
    print(f"Parsed {len(features)} valid polygons from Overpass response.")

    engine = create_engine(DATABASE_URL, pool_pre_ping=True)
    ensure_schema(engine)
    SessionLocal = sessionmaker(bind=engine)

    buildings_inserted = 0
    water_inserted = 0
    skipped = 0

    with SessionLocal() as db:
        existing: set[int] = set(db.scalars(select(Obstacle.osm_id)).all())
        print(f"Existing obstacles in DB: {len(existing)}")

        batch: list[Obstacle] = []
        for osm_id, category, name, poly in features:
            if osm_id in existing:
                skipped += 1
                continue
            batch.append(
                Obstacle(
                    osm_id=osm_id,
                    category=category,
                    name=name,
                    geom=from_shape(poly, srid=4326),
                )
            )
            existing.add(osm_id)
            if category == "building":
                buildings_inserted += 1
            else:
                water_inserted += 1

            if len(batch) >= 500:
                db.add_all(batch)
                db.commit()
                batch.clear()
                print(
                    f"  …progress buildings={buildings_inserted} water={water_inserted}"
                )

        if batch:
            db.add_all(batch)
            db.commit()

    print(
        f"Done. Inserted buildings={buildings_inserted}, "
        f"water={water_inserted}, skipped_existing={skipped}."
    )


if __name__ == "__main__":
    main()
