import {
  CallbackProperty,
  Cartesian2,
  Cartesian3,
  Cartographic,
  ClassificationType,
  Color,
  ColorMaterialProperty,
  ConstantProperty,
  GeoJsonDataSource,
  HeightReference,
  HorizontalOrigin,
  Ion,
  LabelStyle,
  Math as CesiumMath,
  Material,
  PolylineDashMaterialProperty,
  ScreenSpaceEventHandler,
  ScreenSpaceEventType,
  Terrain,
  VerticalOrigin,
  Viewer,
} from 'cesium'
import { useEffect, useRef } from 'react'
import { fetchObstacles, routeLeg } from '../lib/api'
import {
  computeMaxSlopeAlongPath,
  haversineM,
  isDistanceThresholdError,
  pathLengthM,
} from '../lib/geo'
import { createSlopeRampCanvas } from '../lib/slopeRamp'
import { samplePathTerrain } from '../lib/terrain'
import { useMissionStore } from '../store/useMissionStore'
import type { ObstacleViolation, RouteLeg } from '../types'

const WP_PREFIX = 'ugv-wp-'
const LEG_PREFIX = 'ugv-leg-'
const VIOLATION_PREFIX = 'ugv-violation-'
const PREVIEW_ID = 'ugv-preview-rubber'
const OBSTACLE_DS = 'ugv-obstacles-ds'

const COLOR_ROAD = Color.fromCssColorString('#38bdf8')
const COLOR_DIRECT = Color.fromCssColorString('#4ade80')
const COLOR_INVALID = Color.fromCssColorString('#ef4444')

function legColor(leg: RouteLeg): Color {
  if (!leg.valid) return COLOR_INVALID
  return leg.mode === 'road' ? COLOR_ROAD : COLOR_DIRECT
}

function clearByPrefix(viewer: Viewer, prefix: string) {
  const doomed = viewer.entities.values.filter(
    (e) => typeof e.id === 'string' && e.id.startsWith(prefix),
  )
  for (const e of doomed) viewer.entities.remove(e)
}

function extractExteriorRings(geom: ObstacleViolation['geojson']): number[][][] {
  if (geom.type === 'Polygon' && Array.isArray(geom.coordinates)) {
    return geom.coordinates as number[][][]
  }
  if (geom.type === 'MultiPolygon' && Array.isArray(geom.coordinates)) {
    const rings: number[][][] = []
    for (const poly of geom.coordinates as number[][][][]) {
      if (poly[0]) rings.push(poly[0])
    }
    return rings
  }
  return []
}

function addViolationPolygons(
  viewer: Viewer,
  legId: string,
  violations: ObstacleViolation[],
) {
  const seen = new Set<string>()
  for (const v of violations) {
    // Unique per leg — same building can block multiple legs
    const id = `${VIOLATION_PREFIX}${legId}-${v.osm_id}`
    if (seen.has(id) || viewer.entities.getById(id)) continue
    seen.add(id)

    const rings = extractExteriorRings(v.geojson)
    const exterior = rings[0]
    if (!exterior || exterior.length < 3) continue
    const hierarchy = exterior.map((coord) =>
      Cartesian3.fromDegrees(coord[0], coord[1]),
    )
    viewer.entities.add({
      id,
      polygon: {
        hierarchy,
        material: COLOR_INVALID.withAlpha(0.45),
        // Drape on terrain; avoid outline/heightReference (unsupported combo)
        classificationType: ClassificationType.TERRAIN,
        outline: false,
      },
    })
  }
}

function safeRequestRender(viewer: Viewer | null) {
  if (viewer && !viewer.isDestroyed()) {
    viewer.scene.requestRender()
  }
}

export function CesiumMap() {
  const containerRef = useRef<HTMLDivElement>(null)
  const badgeRef = useRef<HTMLDivElement>(null)
  const viewerRef = useRef<Viewer | null>(null)
  const handlerRef = useRef<ScreenSpaceEventHandler | null>(null)
  const previewEndRef = useRef<Cartesian3 | null>(null)
  const previewExceedsRef = useRef(false)
  const obstaclesDsRef = useRef<GeoJsonDataSource | null>(null)
  const routingLockRef = useRef(false)

  const drawingMode = useMissionStore((s) => s.drawingMode)
  const routingMode = useMissionStore((s) => s.routingMode)
  const maxDirectDistanceM = useMissionStore((s) => s.maxDirectDistanceM)
  const slopeOverlay = useMissionStore((s) => s.slopeOverlay)
  const showObstacles = useMissionStore((s) => s.showObstacles)
  const waypoints = useMissionStore((s) => s.waypoints)
  const legs = useMissionStore((s) => s.legs)
  const flyToNonce = useMissionStore((s) => s.flyToNonce)
  const jalahalliFlyNonce = useMissionStore((s) => s.jalahalliFlyNonce)
  const addFirstWaypoint = useMissionStore((s) => s.addFirstWaypoint)
  const commitWaypointWithLeg = useMissionStore((s) => s.commitWaypointWithLeg)
  const setStatus = useMissionStore((s) => s.setStatus)
  const setIsRouting = useMissionStore((s) => s.setIsRouting)

  // Keep latest values for event handlers without rebinding every render
  const latestRef = useRef({
    waypoints,
    routingMode,
    maxDirectDistanceM,
  })
  latestRef.current = { waypoints, routingMode, maxDirectDistanceM }

  // Create / destroy Viewer
  useEffect(() => {
    const el = containerRef.current
    if (!el) return

    const token = import.meta.env.VITE_CESIUM_ION_TOKEN
    if (token && token.trim().length > 0) {
      Ion.defaultAccessToken = token.trim()
    }

    const viewer = new Viewer(el, {
      animation: false,
      timeline: false,
      sceneModePicker: false,
      baseLayerPicker: true,
      geocoder: true,
      homeButton: true,
      navigationHelpButton: true,
      fullscreenButton: false,
      terrain: Terrain.fromWorldTerrain({ requestVertexNormals: true }),
      requestRenderMode: true,
      maximumRenderTimeChange: Infinity,
    })

    viewer.scene.globe.depthTestAgainstTerrain = true

    // Rubber-band preview entity (CallbackProperty — mouse coords stay in refs)
    viewer.entities.add({
      id: PREVIEW_ID,
      polyline: {
        positions: new CallbackProperty(() => {
          const wps = latestRef.current.waypoints
          if (wps.length === 0 || !previewEndRef.current) return []
          const last = wps[wps.length - 1]
          return [
            Cartesian3.fromDegrees(last.lon, last.lat, last.elevation),
            previewEndRef.current,
          ]
        }, false),
        width: 2.5,
        material: new PolylineDashMaterialProperty({
          color: new CallbackProperty(() => {
            return previewExceedsRef.current
              ? COLOR_INVALID
              : Color.fromCssColorString('#fbbf24')
          }, false) as unknown as Color,
          dashLength: 16,
        }),
        clampToGround: true,
      },
      show: false,
    })

    viewer.scene.requestRender()
    viewerRef.current = viewer

    return () => {
      handlerRef.current?.destroy()
      handlerRef.current = null
      if (obstaclesDsRef.current) {
        viewer.dataSources.remove(obstaclesDsRef.current, true)
        obstaclesDsRef.current = null
      }
      if (!viewer.isDestroyed()) viewer.destroy()
      viewerRef.current = null
    }
  }, [])

  // Draw mode: click + mouse-move preview
  useEffect(() => {
    const viewer = viewerRef.current
    if (!viewer || viewer.isDestroyed()) return

    handlerRef.current?.destroy()
    handlerRef.current = null

    const preview = viewer.entities.getById(PREVIEW_ID)
    if (!drawingMode) {
      viewer.canvas.style.cursor = 'default'
      if (preview) preview.show = false
      previewEndRef.current = null
      if (badgeRef.current) badgeRef.current.style.display = 'none'
      viewer.scene.requestRender()
      return
    }

    viewer.canvas.style.cursor = 'crosshair'
    const handler = new ScreenSpaceEventHandler(viewer.scene.canvas)
    handlerRef.current = handler

    const updateBadge = (
      screen: Cartesian2,
      text: string,
      exceeds: boolean,
    ) => {
      const badge = badgeRef.current
      if (!badge) return
      badge.style.display = 'block'
      badge.style.left = `${screen.x + 14}px`
      badge.style.top = `${screen.y + 14}px`
      badge.textContent = text
      badge.className = exceeds
        ? 'pointer-events-none absolute z-30 rounded-md border border-rose-500/50 bg-rose-950/90 px-2 py-1 text-xs font-semibold text-rose-100 shadow-lg'
        : 'pointer-events-none absolute z-30 rounded-md border border-amber-500/40 bg-slate-950/90 px-2 py-1 text-xs font-semibold text-amber-100 shadow-lg'
    }

    handler.setInputAction((movement: { endPosition: Cartesian2 }) => {
      if (viewer.isDestroyed()) return
      const wps = latestRef.current.waypoints
      if (wps.length === 0) {
        if (preview) preview.show = false
        if (badgeRef.current) badgeRef.current.style.display = 'none'
        return
      }

      const cartesian = viewer.scene.pickPosition(movement.endPosition)
      if (!cartesian) return

      previewEndRef.current = cartesian
      const carto = Cartographic.fromCartesian(cartesian)
      const lat = CesiumMath.toDegrees(carto.latitude)
      const lon = CesiumMath.toDegrees(carto.longitude)
      const last = wps[wps.length - 1]
      const dist = haversineM(last.lat, last.lon, lat, lon)

      const { routingMode: mode, maxDirectDistanceM: maxM } = latestRef.current
      const exceeds = mode === 'direct' && dist > maxM
      previewExceedsRef.current = exceeds

      if (preview) preview.show = true
      const label = exceeds
        ? `Exceeds ${maxM}m limit · ${dist.toFixed(0)} m`
        : `Leg: ${dist.toFixed(0)} m`
      updateBadge(movement.endPosition, label, exceeds)
      safeRequestRender(viewer)
    }, ScreenSpaceEventType.MOUSE_MOVE)

    handler.setInputAction((movement: { position: Cartesian2 }) => {
      void (async () => {
        if (routingLockRef.current) return
        if (viewer.isDestroyed()) return

        const cartesian = viewer.scene.pickPosition(movement.position)
        if (!cartesian) {
          setStatus('Could not pick terrain — zoom closer and try again', 'error')
          return
        }

        const carto = Cartographic.fromCartesian(cartesian)
        const point = {
          lat: CesiumMath.toDegrees(carto.latitude),
          lon: CesiumMath.toDegrees(carto.longitude),
          elevation: carto.height,
        }

        const { waypoints: wps, routingMode: mode, maxDirectDistanceM: maxM } =
          latestRef.current

        if (wps.length === 0) {
          addFirstWaypoint(point)
          safeRequestRender(viewer)
          return
        }

        const prev = wps[wps.length - 1]
        const straight = haversineM(prev.lat, prev.lon, point.lat, point.lon)

        if (mode === 'direct' && straight > maxM) {
          setStatus(
            `Direct leg exceeds max threshold of ${maxM}m. Place an intermediate waypoint or switch to Road Mode.`,
            'error',
          )
          return
        }

        routingLockRef.current = true
        setIsRouting(true)
        try {
          const result = await routeLeg({
            start: { lat: prev.lat, lon: prev.lon },
            end: { lat: point.lat, lon: point.lon },
            mode,
            max_direct_distance_m: maxM,
          })

          if (viewer.isDestroyed()) return

          if (
            !result.valid &&
            result.violations.length === 0 &&
            isDistanceThresholdError(result.error)
          ) {
            setStatus(
              result.error ??
                `Direct leg exceeds max threshold of ${maxM}m.`,
              'error',
            )
            return
          }

          const elevated = await samplePathTerrain(viewer, result.path, 150)
          if (viewer.isDestroyed()) return

          // Ensure endpoints match clicked elevations
          if (elevated.length > 0) {
            elevated[0] = {
              lat: prev.lat,
              lon: prev.lon,
              elevation: prev.elevation,
            }
            elevated[elevated.length - 1] = {
              lat: point.lat,
              lon: point.lon,
              elevation: point.elevation,
            }
          }

          const leg: RouteLeg = {
            id: `leg-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            mode: result.mode,
            path: elevated,
            distance_m: result.distance_m || pathLengthM(elevated),
            max_slope_deg: computeMaxSlopeAlongPath(elevated),
            valid: result.valid,
            error: result.error,
            violations: result.violations ?? [],
          }

          commitWaypointWithLeg(point, leg)

          if (!leg.valid) {
            setStatus(
              leg.error ?? 'Leg intersects obstacles (buildings/water)',
              'error',
            )
          } else {
            setStatus(
              `${mode === 'road' ? 'Road' : 'Direct'} leg · ${leg.distance_m.toFixed(0)} m`,
              'ok',
            )
          }
        } catch (err) {
          setStatus(
            err instanceof Error ? err.message : 'Routing failed',
            'error',
          )
        } finally {
          routingLockRef.current = false
          setIsRouting(false)
          safeRequestRender(viewer)
        }
      })()
    }, ScreenSpaceEventType.LEFT_CLICK)

    return () => {
      handler.destroy()
      if (handlerRef.current === handler) handlerRef.current = null
      if (!viewer.isDestroyed()) {
        viewer.canvas.style.cursor = 'default'
        const p = viewer.entities.getById(PREVIEW_ID)
        if (p) p.show = false
      }
      if (badgeRef.current) badgeRef.current.style.display = 'none'
    }
  }, [
    drawingMode,
    addFirstWaypoint,
    commitWaypointWithLeg,
    setStatus,
    setIsRouting,
  ])

  // Sync waypoints + legs → Cesium entities
  useEffect(() => {
    const viewer = viewerRef.current
    if (!viewer || viewer.isDestroyed()) return

    clearByPrefix(viewer, WP_PREFIX)
    clearByPrefix(viewer, LEG_PREFIX)
    clearByPrefix(viewer, VIOLATION_PREFIX)

    for (const wp of waypoints) {
      viewer.entities.add({
        id: `${WP_PREFIX}${wp.seq}`,
        position: Cartesian3.fromDegrees(wp.lon, wp.lat, wp.elevation),
        point: {
          pixelSize: 12,
          color: Color.fromCssColorString('#22d3ee'),
          outlineColor: Color.fromCssColorString('#0f172a'),
          outlineWidth: 2,
          heightReference: HeightReference.CLAMP_TO_GROUND,
          disableDepthTestDistance: Number.POSITIVE_INFINITY,
        },
        label: {
          text: `WP ${wp.seq + 1}`,
          font: '13px Segoe UI, sans-serif',
          fillColor: Color.WHITE,
          outlineColor: Color.fromCssColorString('#0f172a'),
          outlineWidth: 3,
          style: LabelStyle.FILL_AND_OUTLINE,
          verticalOrigin: VerticalOrigin.BOTTOM,
          horizontalOrigin: HorizontalOrigin.CENTER,
          pixelOffset: new Cartesian2(0, -18),
          heightReference: HeightReference.CLAMP_TO_GROUND,
          disableDepthTestDistance: Number.POSITIVE_INFINITY,
        },
      })
    }

    for (const leg of legs) {
      if (leg.path.length < 2) continue
      const positions = leg.path.map((p) =>
        Cartesian3.fromDegrees(p.lon, p.lat, p.elevation),
      )
      viewer.entities.add({
        id: `${LEG_PREFIX}${leg.id}`,
        polyline: {
          positions,
          width: 4,
          material: new ColorMaterialProperty(legColor(leg).withAlpha(0.95)),
          clampToGround: true,
        },
      })
      if (!leg.valid && leg.violations.length > 0) {
        addViolationPolygons(viewer, leg.id, leg.violations)
      }
    }

    safeRequestRender(viewer)
  }, [waypoints, legs])

  // Slope overlay
  useEffect(() => {
    const viewer = viewerRef.current
    if (!viewer || viewer.isDestroyed()) return
    if (slopeOverlay) {
      viewer.scene.globe.material = Material.fromType('SlopeRamp', {
        image: createSlopeRampCanvas(),
      })
    } else {
      viewer.scene.globe.material = undefined
    }
    viewer.scene.requestRender()
  }, [slopeOverlay])

  // Obstacles GeoJSON layer
  useEffect(() => {
    const viewer = viewerRef.current
    if (!viewer || viewer.isDestroyed()) return
    let cancelled = false

    const clearObstacles = () => {
      if (obstaclesDsRef.current) {
        viewer.dataSources.remove(obstaclesDsRef.current, true)
        obstaclesDsRef.current = null
        viewer.scene.requestRender()
      }
    }

    if (!showObstacles) {
      clearObstacles()
      return
    }

    void (async () => {
      try {
        const geojson = await fetchObstacles(2000)
        if (cancelled || viewer.isDestroyed()) return
        clearObstacles()

        const ds = await GeoJsonDataSource.load(geojson, {
          clampToGround: true,
        })
        ds.name = OBSTACLE_DS

        for (const entity of ds.entities.values) {
          const category = entity.properties?.category?.getValue?.(
            viewer.clock.currentTime,
          ) as string | undefined
          if (entity.polygon) {
            const fill =
              category === 'water'
                ? Color.fromCssColorString('#38bdf8').withAlpha(0.35)
                : Color.fromCssColorString('#a8a29e').withAlpha(0.4)
            entity.polygon.material = new ColorMaterialProperty(fill)
            // Outlines + terrain clamp are unsupported in Cesium
            entity.polygon.outline = new ConstantProperty(false)
            entity.polygon.classificationType = new ConstantProperty(
              ClassificationType.TERRAIN,
            )
          }
        }

        await viewer.dataSources.add(ds)
        obstaclesDsRef.current = ds
        viewer.scene.requestRender()
        setStatus(
          `Loaded ${geojson.features.length} Jalahalli obstacle polygons`,
          'info',
        )
      } catch (err) {
        setStatus(
          err instanceof Error ? err.message : 'Failed to load obstacles',
          'error',
        )
      }
    })()

    return () => {
      cancelled = true
    }
  }, [showObstacles, setStatus])

  // Fly to loaded route
  const prevFlyTo = useRef(0)
  useEffect(() => {
    const viewer = viewerRef.current
    if (!viewer || viewer.isDestroyed()) return
    if (flyToNonce === 0 || flyToNonce === prevFlyTo.current) return
    prevFlyTo.current = flyToNonce
    if (waypoints.length === 0) return

    const targets = viewer.entities.values.filter(
      (e) =>
        typeof e.id === 'string' &&
        (e.id.startsWith(WP_PREFIX) || e.id.startsWith(LEG_PREFIX)),
    )
    if (targets.length === 0) return
    void viewer.flyTo(targets, { duration: 1.6 }).then(() => {
      if (!viewer.isDestroyed()) viewer.scene.requestRender()
    })
  }, [flyToNonce, waypoints, legs])

  // Fly to Jalahalli
  const prevJalahalli = useRef(0)
  useEffect(() => {
    const viewer = viewerRef.current
    if (!viewer || viewer.isDestroyed()) return
    if (jalahalliFlyNonce === 0 || jalahalliFlyNonce === prevJalahalli.current)
      return
    prevJalahalli.current = jalahalliFlyNonce

    viewer.camera.flyTo({
      destination: Cartesian3.fromDegrees(77.5416, 13.0519, 2200),
      orientation: {
        heading: 0,
        pitch: CesiumMath.toRadians(-50),
        roll: 0,
      },
      duration: 2.2,
      complete: () => {
        if (!viewer.isDestroyed()) viewer.scene.requestRender()
      },
    })
  }, [jalahalliFlyNonce])

  return (
    <div className="absolute inset-0 h-full w-full">
      <div
        ref={containerRef}
        className="absolute inset-0 h-full w-full"
        aria-label="Cesium 3D map"
      />
      <div ref={badgeRef} style={{ display: 'none' }} />
    </div>
  )
}
