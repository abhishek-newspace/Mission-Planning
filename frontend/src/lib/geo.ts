import type { PathPoint, RouteLeg, RouteMetrics, Waypoint } from '../types'

const EARTH_RADIUS_M = 6_371_000

export function haversineM(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
): number {
  const toRad = (d: number) => (d * Math.PI) / 180
  const phi1 = toRad(lat1)
  const phi2 = toRad(lat2)
  const dPhi = toRad(lat2 - lat1)
  const dLambda = toRad(lon2 - lon1)
  const a =
    Math.sin(dPhi / 2) ** 2 +
    Math.cos(phi1) * Math.cos(phi2) * Math.sin(dLambda / 2) ** 2
  return 2 * EARTH_RADIUS_M * Math.asin(Math.sqrt(a))
}

export function segmentSlopeDeg(
  elev1: number,
  elev2: number,
  horizDistM: number,
): number {
  if (horizDistM === 0) {
    return elev1 !== elev2 ? 90 : 0
  }
  return (Math.atan2(Math.abs(elev2 - elev1), horizDistM) * 180) / Math.PI
}

export function computeRouteMetrics(waypoints: Waypoint[]): RouteMetrics {
  if (waypoints.length < 2) {
    return { totalDistanceM: 0, maxSlopeDeg: 0, segments: [] }
  }

  let totalDistanceM = 0
  let maxSlopeDeg = 0
  const segments: RouteMetrics['segments'] = []

  for (let i = 0; i < waypoints.length - 1; i++) {
    const a = waypoints[i]
    const b = waypoints[i + 1]
    const distanceM = haversineM(a.lat, a.lon, b.lat, b.lon)
    const slopeDeg = segmentSlopeDeg(a.elevation, b.elevation, distanceM)
    const gradePct =
      distanceM === 0 ? 0 : ((b.elevation - a.elevation) / distanceM) * 100

    totalDistanceM += distanceM
    if (slopeDeg > maxSlopeDeg) maxSlopeDeg = slopeDeg

    segments.push({
      fromSeq: a.seq,
      toSeq: b.seq,
      distanceM,
      slopeDeg,
      gradePct,
    })
  }

  return { totalDistanceM, maxSlopeDeg, segments }
}

export function downsamplePath<T>(points: T[], maxPoints = 150): T[] {
  if (points.length <= maxPoints) return points
  if (maxPoints < 2) return points.slice(0, 1)

  const out: T[] = []
  const last = points.length - 1
  for (let i = 0; i < maxPoints; i++) {
    const idx = Math.round((i * last) / (maxPoints - 1))
    out.push(points[idx])
  }
  out[0] = points[0]
  out[out.length - 1] = points[last]
  return out
}

export function computeMaxSlopeAlongPath(path: PathPoint[]): number {
  let maxSlope = 0
  for (let i = 0; i < path.length - 1; i++) {
    const a = path[i]
    const b = path[i + 1]
    const horiz = haversineM(a.lat, a.lon, b.lat, b.lon)
    const slope = segmentSlopeDeg(a.elevation, b.elevation, horiz)
    if (slope > maxSlope) maxSlope = slope
  }
  return maxSlope
}

export function pathLengthM(path: PathPoint[]): number {
  let total = 0
  for (let i = 0; i < path.length - 1; i++) {
    total += haversineM(
      path[i].lat,
      path[i].lon,
      path[i + 1].lat,
      path[i + 1].lon,
    )
  }
  return total
}

export function flattenLegsToWaypoints(legs: RouteLeg[]): Waypoint[] {
  if (legs.length === 0) return []
  const out: Waypoint[] = []
  for (let i = 0; i < legs.length; i++) {
    const path = legs[i].path
    const startIdx = i === 0 ? 0 : 1
    for (let j = startIdx; j < path.length; j++) {
      out.push({
        seq: out.length,
        lat: path[j].lat,
        lon: path[j].lon,
        elevation: path[j].elevation,
      })
    }
  }
  return out
}

export function densePathFromLegs(legs: RouteLeg[]): PathPoint[] {
  if (legs.length === 0) return []
  const out: PathPoint[] = []
  for (let i = 0; i < legs.length; i++) {
    const path = legs[i].path
    const startIdx = i === 0 ? 0 : 1
    for (let j = startIdx; j < path.length; j++) {
      out.push(path[j])
    }
  }
  return out
}

export function cumulativeDistances(points: PathPoint[]): number[] {
  if (points.length === 0) return []
  const distances = [0]
  for (let i = 1; i < points.length; i++) {
    const prev = points[i - 1]
    const cur = points[i]
    distances.push(
      distances[i - 1] + haversineM(prev.lat, prev.lon, cur.lat, cur.lon),
    )
  }
  return distances
}

export function totalLegsDistanceM(legs: RouteLeg[]): number {
  return legs.reduce((sum, leg) => sum + leg.distance_m, 0)
}

export function maxLegsSlopeDeg(legs: RouteLeg[]): number {
  return legs.reduce((max, leg) => Math.max(max, leg.max_slope_deg), 0)
}

export function formatDistance(meters: number): string {
  if (meters >= 1000) return `${(meters / 1000).toFixed(2)} km`
  return `${meters.toFixed(1)} m`
}

export function isDistanceThresholdError(error: string | null | undefined): boolean {
  if (!error) return false
  return /exceeds max threshold/i.test(error)
}
