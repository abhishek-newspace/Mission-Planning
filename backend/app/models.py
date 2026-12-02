import uuid
from datetime import datetime, timezone

from geoalchemy2 import Geometry
from sqlalchemy import BigInteger, DateTime, Float, Integer, String, Text
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.database import Base


def _utc_now() -> datetime:
    return datetime.now(timezone.utc)


class Route(Base):
    __tablename__ = "routes"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    name: Mapped[str] = mapped_column(String(255), nullable=False)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    total_distance_m: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    max_slope_deg: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    waypoints: Mapped[list] = mapped_column(JSONB, nullable=False)
    geom = mapped_column(
        Geometry(geometry_type="LINESTRINGZ", srid=4326), nullable=False
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=_utc_now
    )


class Obstacle(Base):
    __tablename__ = "obstacles"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    osm_id: Mapped[int] = mapped_column(BigInteger, unique=True, index=True, nullable=False)
    category: Mapped[str] = mapped_column(String(32), nullable=False)
    name: Mapped[str | None] = mapped_column(String(255), nullable=True)
    geom = mapped_column(
        Geometry(geometry_type="GEOMETRY", srid=4326, spatial_index=True),
        nullable=False,
    )
