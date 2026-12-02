import {
  AlertTriangle,
  Building2,
  Eraser,
  Loader2,
  MapPin,
  Mountain,
  Navigation,
  Pencil,
  Route,
  Save,
  Square,
  Trash2,
  Undo2,
} from 'lucide-react'
import { useMemo } from 'react'
import {
  formatDistance,
  maxLegsSlopeDeg,
  totalLegsDistanceM,
} from '../lib/geo'
import { useMissionStore } from '../store/useMissionStore'
import type { RoutingMode } from '../types'

function ValhallaPill({
  status,
}: {
  status: ReturnType<typeof useMissionStore.getState>['routingStatus']
}) {
  let label = 'Offline'
  let tone = 'bg-slate-800 text-slate-400 border-slate-700'

  if (status?.valhalla.ok) {
    label = 'Ready'
    tone = 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
  } else if (status) {
    const detail = JSON.stringify(status.valhalla.detail ?? '').toLowerCase()
    if (
      detail.includes('build') ||
      detail.includes('download') ||
      detail.includes('disconnected') ||
      detail.includes('unreachable')
    ) {
      label = 'Building Tiles'
      tone = 'bg-amber-500/15 text-amber-300 border-amber-500/40'
    }
  }

  return (
    <div className={`rounded-lg border px-2.5 py-1.5 text-[11px] ${tone}`}>
      <div className="font-semibold uppercase tracking-wide opacity-80">
        Valhalla Router
      </div>
      <div className="mt-0.5 text-sm font-medium">{label}</div>
    </div>
  )
}

export function Sidebar() {
  const drawingMode = useMissionStore((s) => s.drawingMode)
  const routingMode = useMissionStore((s) => s.routingMode)
  const maxDirectDistanceM = useMissionStore((s) => s.maxDirectDistanceM)
  const slopeOverlay = useMissionStore((s) => s.slopeOverlay)
  const showObstacles = useMissionStore((s) => s.showObstacles)
  const waypoints = useMissionStore((s) => s.waypoints)
  const legs = useMissionStore((s) => s.legs)
  const savedRoutes = useMissionStore((s) => s.savedRoutes)
  const routeName = useMissionStore((s) => s.routeName)
  const routeDescription = useMissionStore((s) => s.routeDescription)
  const isSaving = useMissionStore((s) => s.isSaving)
  const isLoadingRoutes = useMissionStore((s) => s.isLoadingRoutes)
  const isRouting = useMissionStore((s) => s.isRouting)
  const routingStatus = useMissionStore((s) => s.routingStatus)

  const toggleDrawingMode = useMissionStore((s) => s.toggleDrawingMode)
  const setRoutingMode = useMissionStore((s) => s.setRoutingMode)
  const setMaxDirectDistanceM = useMissionStore((s) => s.setMaxDirectDistanceM)
  const toggleSlopeOverlay = useMissionStore((s) => s.toggleSlopeOverlay)
  const toggleShowObstacles = useMissionStore((s) => s.toggleShowObstacles)
  const undoLastWaypoint = useMissionStore((s) => s.undoLastWaypoint)
  const clearRoute = useMissionStore((s) => s.clearRoute)
  const setRouteName = useMissionStore((s) => s.setRouteName)
  const setRouteDescription = useMissionStore((s) => s.setRouteDescription)
  const saveActiveRoute = useMissionStore((s) => s.saveActiveRoute)
  const loadRoute = useMissionStore((s) => s.loadRoute)
  const removeSavedRoute = useMissionStore((s) => s.removeSavedRoute)
  const requestJalahalliFly = useMissionStore((s) => s.requestJalahalliFly)

  const totalDist = useMemo(() => totalLegsDistanceM(legs), [legs])
  const maxSlope = useMemo(() => maxLegsSlopeDeg(legs), [legs])
  const hasInvalidLeg = legs.some((l) => !l.valid)
  const canSave =
    waypoints.length >= 2 &&
    legs.length > 0 &&
    !hasInvalidLeg &&
    routeName.trim().length > 0 &&
    !isRouting

  const obstacleCount = routingStatus?.postgis.obstacles_total ?? 0

  const setMode = (mode: RoutingMode) => setRoutingMode(mode)

  return (
    <aside className="pointer-events-auto absolute top-3 bottom-3 left-3 z-20 flex w-[340px] max-w-[calc(100vw-1.5rem)] flex-col overflow-hidden rounded-xl border border-slate-700/70 bg-slate-950/88 shadow-2xl shadow-black/50 backdrop-blur-md">
      <header className="border-b border-slate-800 px-4 py-3">
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-cyan-500/15 text-cyan-300">
            <Route size={18} />
          </div>
          <div>
            <h1 className="text-sm font-semibold tracking-wide text-slate-100">
              UGV Mission Planner
            </h1>
            <p className="text-[11px] text-slate-400">
              Jalahalli · Bengaluru GCS
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={requestJalahalliFly}
          className="mt-3 flex w-full items-center justify-center gap-2 rounded-lg bg-cyan-500 px-3 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-cyan-400"
        >
          <Navigation size={16} />
          Go to Jalahalli, BLR
        </button>

        <div className="mt-3 grid grid-cols-2 gap-2">
          <ValhallaPill status={routingStatus} />
          <div className="rounded-lg border border-slate-700 bg-slate-900/70 px-2.5 py-1.5 text-[11px] text-slate-300">
            <div className="font-semibold uppercase tracking-wide text-slate-500">
              Jalahalli Obstacles
            </div>
            <div className="mt-0.5 text-sm font-medium text-slate-100">
              {obstacleCount.toLocaleString()} polygons loaded
            </div>
          </div>
        </div>
      </header>

      <div className="flex-1 space-y-4 overflow-y-auto px-4 py-4">
        {/* Routing mode */}
        <section className="space-y-2">
          <h2 className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            Routing Mode
          </h2>
          <div className="grid grid-cols-2 gap-1 rounded-lg border border-slate-700 bg-slate-900/80 p-1">
            <button
              type="button"
              onClick={() => setMode('road')}
              className={`rounded-md px-2 py-2 text-xs font-semibold transition ${
                routingMode === 'road'
                  ? 'bg-sky-500 text-slate-950'
                  : 'text-slate-300 hover:bg-slate-800'
              }`}
            >
              Road / Trail Snap
            </button>
            <button
              type="button"
              onClick={() => setMode('direct')}
              className={`rounded-md px-2 py-2 text-xs font-semibold transition ${
                routingMode === 'direct'
                  ? 'bg-emerald-500 text-slate-950'
                  : 'text-slate-300 hover:bg-slate-800'
              }`}
            >
              Direct Manual
            </button>
          </div>

          {routingMode === 'direct' && (
            <div className="rounded-lg border border-slate-800 bg-slate-900/60 px-3 py-2">
              <div className="mb-1 flex items-center justify-between text-[11px] text-slate-400">
                <span>Max direct leg</span>
                <span className="font-semibold text-amber-300">
                  {maxDirectDistanceM} m
                </span>
              </div>
              <input
                type="range"
                min={100}
                max={1000}
                step={25}
                value={maxDirectDistanceM}
                onChange={(e) =>
                  setMaxDirectDistanceM(Number(e.target.value))
                }
                className="w-full accent-amber-400"
              />
            </div>
          )}
        </section>

        {/* Drawing controls */}
        <section className="space-y-2">
          <h2 className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            Route Drawing
          </h2>
          <button
            type="button"
            onClick={toggleDrawingMode}
            disabled={isRouting}
            className={`flex w-full items-center justify-center gap-2 rounded-lg px-3 py-2.5 text-sm font-semibold transition disabled:opacity-50 ${
              drawingMode
                ? 'bg-amber-500 text-slate-950 hover:bg-amber-400'
                : 'bg-cyan-500 text-slate-950 hover:bg-cyan-400'
            }`}
          >
            {isRouting ? (
              <Loader2 size={16} className="animate-spin" />
            ) : drawingMode ? (
              <Square size={16} />
            ) : (
              <Pencil size={16} />
            )}
            {isRouting
              ? 'Routing leg…'
              : drawingMode
                ? 'Stop Drawing'
                : 'Start Drawing Route'}
          </button>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={undoLastWaypoint}
              disabled={waypoints.length === 0 || isRouting}
              className="flex items-center justify-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900/80 px-2 py-2 text-xs text-slate-200 transition hover:border-slate-500 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Undo2 size={14} />
              Undo Last
            </button>
            <button
              type="button"
              onClick={clearRoute}
              disabled={waypoints.length === 0 || isRouting}
              className="flex items-center justify-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900/80 px-2 py-2 text-xs text-slate-200 transition hover:border-rose-500/60 hover:text-rose-300 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Eraser size={14} />
              Clear Route
            </button>
          </div>

          <div className="grid grid-cols-3 gap-2 rounded-lg border border-slate-800 bg-slate-900/60 p-2.5 text-center">
            <div>
              <div className="text-[10px] uppercase text-slate-500">WPs</div>
              <div className="text-sm font-semibold text-cyan-300">
                {waypoints.length}
              </div>
            </div>
            <div>
              <div className="text-[10px] uppercase text-slate-500">Distance</div>
              <div className="text-sm font-semibold text-slate-100">
                {formatDistance(totalDist)}
              </div>
            </div>
            <div>
              <div className="text-[10px] uppercase text-slate-500">Max Slope</div>
              <div className="text-sm font-semibold text-amber-300">
                {maxSlope.toFixed(1)}°
              </div>
            </div>
          </div>
        </section>

        {/* Overlays */}
        <section className="space-y-2">
          <h2 className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            Terrain & Obstacles
          </h2>
          <button
            type="button"
            onClick={toggleSlopeOverlay}
            className={`flex w-full items-center justify-between rounded-lg border px-3 py-2.5 text-sm transition ${
              slopeOverlay
                ? 'border-emerald-500/50 bg-emerald-500/10 text-emerald-200'
                : 'border-slate-700 bg-slate-900/80 text-slate-200 hover:border-slate-500'
            }`}
          >
            <span className="flex items-center gap-2">
              <Mountain size={16} />
              Terrain Slope Overlay
            </span>
            <span className="rounded-full bg-slate-800 px-2 py-0.5 text-[10px] font-bold uppercase text-slate-400">
              {slopeOverlay ? 'On' : 'Off'}
            </span>
          </button>

          <label
            className={`flex w-full cursor-pointer items-center justify-between rounded-lg border px-3 py-2.5 text-sm transition ${
              showObstacles
                ? 'border-amber-500/40 bg-amber-500/10 text-amber-100'
                : 'border-slate-700 bg-slate-900/80 text-slate-200 hover:border-slate-500'
            }`}
          >
            <span className="flex items-center gap-2">
              <Building2 size={16} />
              Show Buildings &amp; Lakes (PostGIS)
            </span>
            <input
              type="checkbox"
              checked={showObstacles}
              onChange={toggleShowObstacles}
              className="h-4 w-4 accent-amber-400"
            />
          </label>
        </section>

        {/* Save form */}
        <section className="space-y-2">
          <h2 className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            Save Route
          </h2>

          {hasInvalidLeg && (
            <div className="flex items-start gap-2 rounded-lg border border-rose-500/40 bg-rose-950/50 px-3 py-2 text-xs text-rose-100">
              <AlertTriangle size={14} className="mt-0.5 shrink-0" />
              Resolve red obstacle collisions before saving.
            </div>
          )}

          <input
            type="text"
            value={routeName}
            onChange={(e) => setRouteName(e.target.value)}
            placeholder="Route name"
            className="w-full rounded-lg border border-slate-700 bg-slate-900/80 px-3 py-2 text-sm text-slate-100 outline-none placeholder:text-slate-600 focus:border-cyan-500/60"
          />
          <textarea
            value={routeDescription}
            onChange={(e) => setRouteDescription(e.target.value)}
            placeholder="Description (optional)"
            rows={2}
            className="w-full resize-none rounded-lg border border-slate-700 bg-slate-900/80 px-3 py-2 text-sm text-slate-100 outline-none placeholder:text-slate-600 focus:border-cyan-500/60"
          />
          <button
            type="button"
            onClick={() => void saveActiveRoute()}
            disabled={!canSave || isSaving}
            className="flex w-full items-center justify-center gap-2 rounded-lg bg-slate-100 px-3 py-2.5 text-sm font-semibold text-slate-900 transition hover:bg-white disabled:cursor-not-allowed disabled:opacity-40"
          >
            {isSaving ? (
              <Loader2 size={16} className="animate-spin" />
            ) : (
              <Save size={16} />
            )}
            Save Route
          </button>
        </section>

        {/* Saved routes */}
        <section className="space-y-2 pb-2">
          <div className="flex items-center justify-between">
            <h2 className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Saved Routes
            </h2>
            {isLoadingRoutes && (
              <Loader2 size={12} className="animate-spin text-slate-500" />
            )}
          </div>

          {savedRoutes.length === 0 ? (
            <p className="rounded-lg border border-dashed border-slate-800 px-3 py-4 text-center text-xs text-slate-500">
              No saved routes yet
            </p>
          ) : (
            <ul className="space-y-2">
              {savedRoutes.map((route) => (
                <li
                  key={route.id}
                  className="group flex items-start gap-1 rounded-lg border border-slate-800 bg-slate-900/70 transition hover:border-cyan-500/40"
                >
                  <button
                    type="button"
                    onClick={() => loadRoute(route)}
                    className="min-w-0 flex-1 px-3 py-2.5 text-left"
                  >
                    <div className="truncate text-sm font-medium text-slate-100">
                      {route.name}
                    </div>
                    <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-slate-400">
                      <span className="inline-flex items-center gap-1">
                        <MapPin size={10} />
                        {route.waypoints.length} pts
                      </span>
                      <span>{formatDistance(route.total_distance_m)}</span>
                      <span className="text-amber-400/90">
                        {route.max_slope_deg.toFixed(1)}°
                      </span>
                    </div>
                  </button>
                  <button
                    type="button"
                    title="Delete route"
                    onClick={() => void removeSavedRoute(route.id)}
                    className="mr-2 mt-2 shrink-0 rounded-md p-1.5 text-slate-500 opacity-70 transition hover:bg-rose-500/15 hover:text-rose-400 group-hover:opacity-100"
                  >
                    <Trash2 size={14} />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </aside>
  )
}
