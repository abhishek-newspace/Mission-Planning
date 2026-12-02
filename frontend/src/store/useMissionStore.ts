import { create } from 'zustand'
import { createRoute, deleteRoute, fetchRoutes, fetchRoutingStatus } from '../lib/api'
import {
  flattenLegsToWaypoints,
  maxLegsSlopeDeg,
  totalLegsDistanceM,
} from '../lib/geo'
import type {
  RouteLeg,
  RoutingMode,
  RoutingStatus,
  SavedRoute,
  Waypoint,
} from '../types'

interface MissionState {
  drawingMode: boolean
  routingMode: RoutingMode
  maxDirectDistanceM: number
  slopeOverlay: boolean
  showObstacles: boolean
  chartCollapsed: boolean
  waypoints: Waypoint[]
  legs: RouteLeg[]
  savedRoutes: SavedRoute[]
  routeName: string
  routeDescription: string
  statusMessage: string | null
  statusTone: 'ok' | 'error' | 'info'
  isSaving: boolean
  isLoadingRoutes: boolean
  isRouting: boolean
  routingStatus: RoutingStatus | null
  flyToNonce: number
  jalahalliFlyNonce: number

  setDrawingMode: (value: boolean) => void
  toggleDrawingMode: () => void
  setRoutingMode: (mode: RoutingMode) => void
  setMaxDirectDistanceM: (value: number) => void
  setSlopeOverlay: (value: boolean) => void
  toggleSlopeOverlay: () => void
  setShowObstacles: (value: boolean) => void
  toggleShowObstacles: () => void
  setChartCollapsed: (value: boolean) => void
  toggleChartCollapsed: () => void
  setRouteName: (value: string) => void
  setRouteDescription: (value: string) => void
  setStatus: (message: string | null, tone?: 'ok' | 'error' | 'info') => void
  setIsRouting: (value: boolean) => void

  addFirstWaypoint: (point: Omit<Waypoint, 'seq'>) => void
  commitWaypointWithLeg: (point: Omit<Waypoint, 'seq'>, leg: RouteLeg) => void
  undoLastWaypoint: () => void
  clearRoute: () => void
  loadRoute: (route: SavedRoute) => void
  requestJalahalliFly: () => void

  refreshSavedRoutes: () => Promise<void>
  refreshRoutingStatus: () => Promise<void>
  saveActiveRoute: () => Promise<void>
  removeSavedRoute: (id: string) => Promise<void>
}

function newLegId(): string {
  return `leg-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
}

export const useMissionStore = create<MissionState>((set, get) => ({
  drawingMode: false,
  routingMode: 'road',
  maxDirectDistanceM: 500,
  slopeOverlay: false,
  showObstacles: false,
  chartCollapsed: false,
  waypoints: [],
  legs: [],
  savedRoutes: [],
  routeName: '',
  routeDescription: '',
  statusMessage: null,
  statusTone: 'info',
  isSaving: false,
  isLoadingRoutes: false,
  isRouting: false,
  routingStatus: null,
  flyToNonce: 0,
  jalahalliFlyNonce: 0,

  setDrawingMode: (value) => set({ drawingMode: value }),
  toggleDrawingMode: () => set((s) => ({ drawingMode: !s.drawingMode })),
  setRoutingMode: (mode) => set({ routingMode: mode }),
  setMaxDirectDistanceM: (value) =>
    set({ maxDirectDistanceM: Math.min(1000, Math.max(100, value)) }),
  setSlopeOverlay: (value) => set({ slopeOverlay: value }),
  toggleSlopeOverlay: () => set((s) => ({ slopeOverlay: !s.slopeOverlay })),
  setShowObstacles: (value) => set({ showObstacles: value }),
  toggleShowObstacles: () => set((s) => ({ showObstacles: !s.showObstacles })),
  setChartCollapsed: (value) => set({ chartCollapsed: value }),
  toggleChartCollapsed: () =>
    set((s) => ({ chartCollapsed: !s.chartCollapsed })),
  setRouteName: (value) => set({ routeName: value }),
  setRouteDescription: (value) => set({ routeDescription: value }),
  setStatus: (message, tone = 'info') =>
    set({ statusMessage: message, statusTone: tone }),
  setIsRouting: (value) => set({ isRouting: value }),

  addFirstWaypoint: (point) =>
    set({
      waypoints: [{ ...point, seq: 0 }],
      legs: [],
    }),

  commitWaypointWithLeg: (point, leg) =>
    set((s) => ({
      waypoints: [...s.waypoints, { ...point, seq: s.waypoints.length }],
      legs: [...s.legs, { ...leg, id: leg.id || newLegId() }],
    })),

  undoLastWaypoint: () =>
    set((s) => {
      if (s.waypoints.length === 0) return s
      if (s.waypoints.length === 1) {
        return { waypoints: [], legs: [] }
      }
      return {
        waypoints: s.waypoints.slice(0, -1),
        legs: s.legs.slice(0, -1),
      }
    }),

  clearRoute: () =>
    set({
      waypoints: [],
      legs: [],
      drawingMode: false,
    }),

  loadRoute: (route) => {
    const path = route.waypoints.map((wp) => ({
      lat: wp.lat,
      lon: wp.lon,
      elevation: wp.elevation,
    }))
    if (path.length === 0) return

    const start = path[0]
    const end = path[path.length - 1]
    const waypoints: Waypoint[] =
      path.length === 1
        ? [{ seq: 0, ...start }]
        : [
            { seq: 0, ...start },
            { seq: 1, ...end },
          ]

    const legs: RouteLeg[] =
      path.length >= 2
        ? [
            {
              id: newLegId(),
              mode: 'road',
              path,
              distance_m: route.total_distance_m,
              max_slope_deg: route.max_slope_deg,
              valid: true,
              error: null,
              violations: [],
            },
          ]
        : []

    set((s) => ({
      waypoints,
      legs,
      routeName: route.name,
      routeDescription: route.description ?? '',
      drawingMode: false,
      flyToNonce: s.flyToNonce + 1,
      statusMessage: `Loaded "${route.name}"`,
      statusTone: 'ok',
    }))
  },

  requestJalahalliFly: () =>
    set((s) => ({ jalahalliFlyNonce: s.jalahalliFlyNonce + 1 })),

  refreshSavedRoutes: async () => {
    set({ isLoadingRoutes: true })
    try {
      const routes = await fetchRoutes()
      set({ savedRoutes: routes, isLoadingRoutes: false })
    } catch (err) {
      set({
        isLoadingRoutes: false,
        statusMessage:
          err instanceof Error ? err.message : 'Failed to load routes',
        statusTone: 'error',
      })
    }
  },

  refreshRoutingStatus: async () => {
    try {
      const routingStatus = await fetchRoutingStatus()
      set({ routingStatus })
    } catch {
      set({
        routingStatus: {
          postgis: {
            ok: false,
            obstacles_total: 0,
            buildings: 0,
            water: 0,
          },
          valhalla: {
            ok: false,
            url: '',
            detail: 'unreachable',
          },
        },
      })
    }
  },

  saveActiveRoute: async () => {
    const { waypoints, legs, routeName, routeDescription } = get()
    if (waypoints.length < 2 || legs.length === 0) {
      set({
        statusMessage: 'Need at least 2 waypoints to save',
        statusTone: 'error',
      })
      return
    }
    if (legs.some((l) => !l.valid)) {
      set({
        statusMessage: 'Resolve red obstacle collisions before saving',
        statusTone: 'error',
      })
      return
    }
    const name = routeName.trim()
    if (!name) {
      set({ statusMessage: 'Enter a route name', statusTone: 'error' })
      return
    }

    const denseWaypoints = flattenLegsToWaypoints(legs)
    set({ isSaving: true })
    try {
      const created = await createRoute({
        name,
        description: routeDescription.trim() || null,
        waypoints: denseWaypoints,
      })
      await get().refreshSavedRoutes()
      set({
        isSaving: false,
        statusMessage: `Saved "${created.name}" (${totalLegsDistanceM(legs).toFixed(0)} m, max slope ${maxLegsSlopeDeg(legs).toFixed(1)}°)`,
        statusTone: 'ok',
      })
    } catch (err) {
      set({
        isSaving: false,
        statusMessage: err instanceof Error ? err.message : 'Save failed',
        statusTone: 'error',
      })
    }
  },

  removeSavedRoute: async (id) => {
    try {
      await deleteRoute(id)
      await get().refreshSavedRoutes()
      set({ statusMessage: 'Route deleted', statusTone: 'ok' })
    } catch (err) {
      set({
        statusMessage: err instanceof Error ? err.message : 'Delete failed',
        statusTone: 'error',
      })
    }
  },
}))
