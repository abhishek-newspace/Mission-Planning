"""Geospatial helpers for route distance, slope, and geometry."""

from __future__ import annotations

import math
from typing import Sequence

from shapely.geometry import LineString

EARTH_RADIUS_M = 6_371_000.0


def haversine_m(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Great-circle distance between two WGS84 points, in meters."""
    phi1, phi2 = math.radians(lat1), math.radians(lat2)
    d_phi = math.radians(lat2 - lat1)
    d_lambda = math.radians(lon2 - lon1)

    a = (
        math.sin(d_phi / 2) ** 2
        + math.cos(phi1) * math.cos(phi2) * math.sin(d_lambda / 2) ** 2
    )
    return 2 * EARTH_RADIUS_M * math.asin(math.sqrt(a))


def segment_slope_deg(elev1: float, elev2: float, horiz_dist_m: float) -> float:
    """Slope angle in degrees; 90° when horizontal distance is zero."""
    if horiz_dist_m == 0:
        return 90.0 if elev1 != elev2 else 0.0
    return math.atan2(abs(elev2 - elev1), horiz_dist_m) * (180.0 / math.pi)


def compute_route_metrics(
    waypoints: Sequence,
) -> tuple[float, float, LineString]:
    """
    Compute total horizontal distance (m), max slope (deg), and a 3D LineString.

    Coordinates are stored as (lon, lat, elevation) for PostGIS/GeoJSON.
    Each waypoint must expose `.lat`, `.lon`, and `.elevation`.
    """
    if len(waypoints) < 2:
        raise ValueError("At least 2 waypoints are required")

    total_distance_m = 0.0
    max_slope_deg = 0.0

    for i in range(len(waypoints) - 1):
        a, b = waypoints[i], waypoints[i + 1]
        horiz = haversine_m(a.lat, a.lon, b.lat, b.lon)
        total_distance_m += horiz
        slope = segment_slope_deg(a.elevation, b.elevation, horiz)
        if slope > max_slope_deg:
            max_slope_deg = slope

    coords = [(wp.lon, wp.lat, wp.elevation) for wp in waypoints]
    geom = LineString(coords)

    return total_distance_m, max_slope_deg, geom
