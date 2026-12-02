from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from geoalchemy2.shape import from_shape
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import Route
from app.schemas import HealthResponse, RouteCreate, RouteResponse
from app.utils.geo import compute_route_metrics

router = APIRouter()


@router.get("/health", response_model=HealthResponse)
def health_check(db: Session = Depends(get_db)) -> HealthResponse:
    try:
        db.execute(text("SELECT 1"))
        return HealthResponse(status="ok", database="connected")
    except Exception:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Database unavailable",
        )


@router.post(
    "/api/routes",
    response_model=RouteResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_route(payload: RouteCreate, db: Session = Depends(get_db)) -> Route:
    total_distance_m, max_slope_deg, line = compute_route_metrics(payload.waypoints)

    route = Route(
        name=payload.name,
        description=payload.description,
        total_distance_m=total_distance_m,
        max_slope_deg=max_slope_deg,
        waypoints=[wp.model_dump() for wp in payload.waypoints],
        geom=from_shape(line, srid=4326),
    )
    db.add(route)
    db.commit()
    db.refresh(route)
    return route


@router.get("/api/routes", response_model=list[RouteResponse])
def list_routes(db: Session = Depends(get_db)) -> list[Route]:
    return (
        db.query(Route)
        .order_by(Route.created_at.desc())
        .all()
    )


@router.get("/api/routes/{route_id}", response_model=RouteResponse)
def get_route(route_id: UUID, db: Session = Depends(get_db)) -> Route:
    route = db.get(Route, route_id)
    if route is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Route {route_id} not found",
        )
    return route


@router.delete("/api/routes/{route_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_route(route_id: UUID, db: Session = Depends(get_db)) -> None:
    route = db.get(Route, route_id)
    if route is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Route {route_id} not found",
        )
    db.delete(route)
    db.commit()
