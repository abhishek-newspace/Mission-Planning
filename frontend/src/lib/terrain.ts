import { Cartographic, sampleTerrainMostDetailed, type Viewer } from 'cesium'
import { downsamplePath } from './geo'
import type { LatLon, PathPoint } from '../types'

export async function samplePathTerrain(
  viewer: Viewer,
  path: LatLon[],
  maxPoints = 150,
): Promise<PathPoint[]> {
  const sparse = downsamplePath(path, maxPoints)
  const cartos = sparse.map((p) => Cartographic.fromDegrees(p.lon, p.lat))
  const sampled = await sampleTerrainMostDetailed(viewer.terrainProvider, cartos)
  return sampled.map((c, i) => ({
    lat: sparse[i].lat,
    lon: sparse[i].lon,
    elevation: Number.isFinite(c.height) ? c.height : 0,
  }))
}
