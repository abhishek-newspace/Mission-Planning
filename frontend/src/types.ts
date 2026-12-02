export type RoutingMode = 'road' | 'direct'

export interface Waypoint {
  seq: number
  lat: number
  lon: number
  elevation: number
}

export interface PathPoint {
  lat: number
  lon: number
  elevation: number
}

export type GeoJsonGeometry =
  | {
      type: 'Polygon'
      coordinates: number[][][]
    }
  | {
      type: 'MultiPolygon'
      coordinates: number[][][][]
    }
  | {
      type: 'Point'
      coordinates: number[]
    }
  | {
      type: 'LineString'
      coordinates: number[][]
    }
  | {
      type: string
      coordinates: unknown
    }

export interface ObstacleViolation {
  osm_id: number
  category: string
  name: string | null
  geojson: GeoJsonGeometry
}

export interface RouteLeg {
  id: string
  mode: RoutingMode
  path: PathPoint[]
  distance_m: number
  max_slope_deg: number
  valid: boolean
  error: string | null
  violations: ObstacleViolation[]
}

export interface LatLon {
  lat: number
  lon: number
}

export interface LegRouteRequest {
  start: LatLon
  end: LatLon
  mode: RoutingMode
  max_direct_distance_m: number
}

export interface LegRouteResponse {
  valid: boolean
  mode: RoutingMode
  distance_m: number
  path: LatLon[]
  violations: ObstacleViolation[]
  error: string | null
}

export interface RoutingStatus {
  postgis: {
    ok: boolean
    obstacles_total: number
    buildings: number
    water: number
  }
  valhalla: {
    ok: boolean
    url: string
    detail: unknown
  }
}

export interface RouteCreatePayload {
  name: string
  description?: string | null
  waypoints: Waypoint[]
}

export interface SavedRoute {
  id: string
  name: string
  description: string | null
  total_distance_m: number
  max_slope_deg: number
  waypoints: Waypoint[]
  created_at: string
}

export interface RouteMetrics {
  totalDistanceM: number
  maxSlopeDeg: number
  segments: Array<{
    fromSeq: number
    toSeq: number
    distanceM: number
    slopeDeg: number
    gradePct: number
  }>
}

export type GeoJsonFeatureCollection = {
  type: 'FeatureCollection'
  features: Array<{
    type: 'Feature'
    geometry: GeoJsonGeometry
    properties: {
      osm_id: number
      category: string
      name: string | null
    }
  }>
}
