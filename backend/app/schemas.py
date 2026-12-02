from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, Field, field_validator


class Waypoint(BaseModel):
    seq: int = Field(..., ge=0)
    lat: float = Field(..., ge=-90, le=90)
    lon: float = Field(..., ge=-180, le=180)
    elevation: float


class RouteCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=255)
    description: str | None = None
    waypoints: list[Waypoint]

    @field_validator("waypoints")
    @classmethod
    def require_min_waypoints(cls, v: list[Waypoint]) -> list[Waypoint]:
        if len(v) < 2:
            raise ValueError("A route requires at least 2 waypoints")
        return v


class RouteResponse(BaseModel):
    id: UUID
    name: str
    description: str | None
    total_distance_m: float
    max_slope_deg: float
    waypoints: list[Waypoint]
    created_at: datetime

    model_config = {"from_attributes": True}


class HealthResponse(BaseModel):
    status: str
    database: str
