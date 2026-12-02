import type {
  GeoJsonFeatureCollection,
  LegRouteRequest,
  LegRouteResponse,
  RouteCreatePayload,
  RoutingStatus,
  SavedRoute,
} from '../types'

const API_URL = (import.meta.env.VITE_API_URL || 'http://localhost:8000').replace(
  /\/$/,
  '',
)

async function handleResponse<T>(res: Response): Promise<T> {
  if (!res.ok) {
    let detail = res.statusText
    try {
      const body: unknown = await res.json()
      if (
        body &&
        typeof body === 'object' &&
        'detail' in body &&
        body.detail !== undefined
      ) {
        detail = String(body.detail)
      }
    } catch {
      // ignore parse errors
    }
    throw new Error(detail || `Request failed (${res.status})`)
  }
  if (res.status === 204) {
    return undefined as T
  }
  return res.json() as Promise<T>
}

export async function fetchRoutes(): Promise<SavedRoute[]> {
  const res = await fetch(`${API_URL}/api/routes`)
  return handleResponse<SavedRoute[]>(res)
}

export async function createRoute(
  payload: RouteCreatePayload,
): Promise<SavedRoute> {
  const res = await fetch(`${API_URL}/api/routes`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
  return handleResponse<SavedRoute>(res)
}

export async function deleteRoute(id: string): Promise<void> {
  const res = await fetch(`${API_URL}/api/routes/${id}`, { method: 'DELETE' })
  return handleResponse<void>(res)
}

export async function routeLeg(
  payload: LegRouteRequest,
): Promise<LegRouteResponse> {
  const res = await fetch(`${API_URL}/api/routing/leg`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
  return handleResponse<LegRouteResponse>(res)
}

export async function fetchObstacles(limit = 2000): Promise<GeoJsonFeatureCollection> {
  const res = await fetch(`${API_URL}/api/routing/obstacles?limit=${limit}`)
  return handleResponse<GeoJsonFeatureCollection>(res)
}

export async function fetchRoutingStatus(): Promise<RoutingStatus> {
  const res = await fetch(`${API_URL}/api/routing/status`)
  return handleResponse<RoutingStatus>(res)
}

export { API_URL }
