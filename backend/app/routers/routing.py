import json
import os
from typing import Any

import httpx
import polyline
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.database import get_db
from app.schemas_routing import (
    LatLon,
    LegRouteRequest,
    LegRouteResponse,
    ObstacleViolation,
    RoutingStatusResponse,
)
from app.utils.geo import haversine_m

router = APIRouter(prefix="/api/routing", tags=["routing"])

VALHALLA_URL = os.getenv("VALHALLA_URL", "http://localhost:8002").rstrip("/")

DEFAULT_MIN_LON = 77.510
DEFAULT_MIN_LAT = 13.025
DEFAULT_MAX_LON = 77.570
DEFAULT_MAX_LAT = 13.075


def _valhalla_route(start: LatLon, end: LatLon) -> tuple[float, list[LatLon]]:
    """Call Valhalla /route and return (distance_m, path points)."""
    payload = {
        "locations": [
            {"lat": start.lat, "lon": start.lon},
            {"lat": end.lat, "lon": end.lon},
        ],
        "costing": "auto",
        "costing_options": {
            "auto": {
                "use_tracks": 0.8,
                "use_tolls": 0.0,
                "use_highways": 0.3,
            }
        },
        "units": "kilometers",
    }

    try:
        with httpx.Client(timeout=30.0) as client:
            res = client.post(f"{VALHALLA_URL}/route", json=payload)
    except httpx.RequestError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"Valhalla routing service unavailable: {exc}",
        ) from exc

    if res.status_code >= 400:
        detail: Any
        try:
            body = res.json()
            detail = body.get("error") or body.get("detail") or body
        except Exception:
            detail = res.text or "Valhalla could not find a route"
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=f"Valhalla route failed: {detail}",
        )

    data = res.json()
    try:
        trip = data["trip"]
        leg = trip["legs"][0]
        shape = leg["shape"]
        decoded = polyline.decode(shape, 6)
        path = [LatLon(lat=lat, lon=lon) for lat, lon in decoded]
        distance_m = float(trip["summary"]["length"]) * 1000.0
    except (KeyError, IndexError, TypeError, ValueError) as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=f"Unexpected Valhalla response shape: {exc}",
        ) from exc

    if len(path) < 2:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Valhalla returned an empty path",
        )

    return distance_m, path


def _find_intersecting_obstacles(
    db: Session, start: LatLon, end: LatLon
) -> list[ObstacleViolation]:
    rows = db.execute(
        text(
            """
            SELECT osm_id, category, name, ST_AsGeoJSON(geom) AS geojson
            FROM obstacles
            WHERE ST_Intersects(
                geom,
                ST_SetSRID(
                    ST_MakeLine(
                        ST_Point(:start_lon, :start_lat),
                        ST_Point(:end_lon, :end_lat)
                    ),
                    4326
                )
            )
            """
        ),
        {
            "start_lon": start.lon,
            "start_lat": start.lat,
            "end_lon": end.lon,
            "end_lat": end.lat,
        },
    ).mappings().all()

    violations: list[ObstacleViolation] = []
    for row in rows:
        geojson = row["geojson"]
        if isinstance(geojson, str):
            geojson = json.loads(geojson)
        violations.append(
            ObstacleViolation(
                osm_id=int(row["osm_id"]),
                category=str(row["category"]),
                name=row["name"],
                geojson=geojson,
            )
        )
    return violations


@router.post("/leg", response_model=LegRouteResponse)
def route_leg(
    payload: LegRouteRequest, db: Session = Depends(get_db)
) -> LegRouteResponse:
    dist = haversine_m(
        payload.start.lat,
        payload.start.lon,
        payload.end.lat,
        payload.end.lon,
    )
    direct_path = [payload.start, payload.end]

    if payload.mode == "road":
        distance_m, path = _valhalla_route(payload.start, payload.end)
        return LegRouteResponse(
            valid=True,
            mode="road",
            distance_m=distance_m,
            path=path,
            violations=[],
            error=None,
        )

    max_m = payload.max_direct_distance_m
    if dist > max_m:
        return LegRouteResponse(
            valid=False,
            mode="direct",
            distance_m=dist,
            path=direct_path,
            violations=[],
            error=(
                f"Direct leg exceeds max threshold of {max_m:g}m. "
                "Place an intermediate waypoint or switch to Road Mode."
            ),
        )

    violations = _find_intersecting_obstacles(db, payload.start, payload.end)
    valid = len(violations) == 0
    error = None
    if not valid:
        error = f"Path intersects {len(violations)} obstacle(s) (buildings/water)"

    return LegRouteResponse(
        valid=valid,
        mode="direct",
        distance_m=dist,
        path=direct_path,
        violations=violations,
        error=error,
    )


@router.get("/obstacles")
def list_obstacles(
    min_lon: float = Query(DEFAULT_MIN_LON),
    min_lat: float = Query(DEFAULT_MIN_LAT),
    max_lon: float = Query(DEFAULT_MAX_LON),
    max_lat: float = Query(DEFAULT_MAX_LAT),
    limit: int = Query(2000, ge=1, le=10000),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    rows = db.execute(
        text(
            """
            SELECT osm_id, category, name, ST_AsGeoJSON(geom) AS geojson
            FROM obstacles
            WHERE ST_Intersects(
                geom,
                ST_MakeEnvelope(:min_lon, :min_lat, :max_lon, :max_lat, 4326)
            )
            LIMIT :limit
            """
        ),
        {
            "min_lon": min_lon,
            "min_lat": min_lat,
            "max_lon": max_lon,
            "max_lat": max_lat,
            "limit": limit,
        },
    ).mappings().all()

    features: list[dict[str, Any]] = []
    for row in rows:
        geom = row["geojson"]
        if isinstance(geom, str):
            geom = json.loads(geom)
        features.append(
            {
                "type": "Feature",
                "geometry": geom,
                "properties": {
                    "osm_id": int(row["osm_id"]),
                    "category": row["category"],
                    "name": row["name"],
                },
            }
        )

    return {"type": "FeatureCollection", "features": features}


@router.get("/status", response_model=RoutingStatusResponse)
def routing_status(db: Session = Depends(get_db)) -> RoutingStatusResponse:
    counts = db.execute(
        text(
            """
            SELECT
              COUNT(*)::int AS total,
              COUNT(*) FILTER (WHERE category = 'building')::int AS buildings,
              COUNT(*) FILTER (WHERE category = 'water')::int AS water
            FROM obstacles
            """
        )
    ).mappings().one()

    postgis_info: dict[str, Any] = {
        "ok": True,
        "obstacles_total": counts["total"],
        "buildings": counts["buildings"],
        "water": counts["water"],
    }

    valhalla_info: dict[str, Any] = {
        "ok": False,
        "url": VALHALLA_URL,
        "detail": None,
    }
    try:
        with httpx.Client(timeout=5.0) as client:
            res = client.get(f"{VALHALLA_URL}/status")
        if res.status_code == 200:
            try:
                body = res.json()
            except Exception:
                body = {"raw": res.text}
            valhalla_info = {"ok": True, "url": VALHALLA_URL, "detail": body}
        else:
            valhalla_info["detail"] = f"HTTP {res.status_code}: {res.text[:200]}"
    except httpx.RequestError as exc:
        valhalla_info["detail"] = str(exc)

    return RoutingStatusResponse(postgis=postgis_info, valhalla=valhalla_info)
