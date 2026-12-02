from typing import Any, Literal

from pydantic import BaseModel, Field


class LatLon(BaseModel):
    lat: float = Field(..., ge=-90, le=90)
    lon: float = Field(..., ge=-180, le=180)


class LegRouteRequest(BaseModel):
    start: LatLon
    end: LatLon
    mode: Literal["road", "direct"] = "direct"
    max_direct_distance_m: float = Field(default=500.0, gt=0)


class ObstacleViolation(BaseModel):
    osm_id: int
    category: str
    name: str | None = None
    geojson: dict[str, Any]


class LegRouteResponse(BaseModel):
    valid: bool
    mode: Literal["road", "direct"]
    distance_m: float
    path: list[LatLon]
    violations: list[ObstacleViolation] = Field(default_factory=list)
    error: str | None = None


class RoutingStatusResponse(BaseModel):
    postgis: dict[str, Any]
    valhalla: dict[str, Any]
