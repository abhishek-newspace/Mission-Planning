import type { EChartsOption } from 'echarts'
import ReactECharts from 'echarts-for-react'
import { ChevronDown, ChevronUp, LineChart } from 'lucide-react'
import { useMemo } from 'react'
import {
  cumulativeDistances,
  densePathFromLegs,
  haversineM,
  segmentSlopeDeg,
} from '../lib/geo'
import { useMissionStore } from '../store/useMissionStore'

export function ElevationChart() {
  const legs = useMissionStore((s) => s.legs)
  const chartCollapsed = useMissionStore((s) => s.chartCollapsed)
  const toggleChartCollapsed = useMissionStore((s) => s.toggleChartCollapsed)

  const { option, hasData } = useMemo(() => {
    const path = densePathFromLegs(legs)
    if (path.length < 2) {
      return { option: emptyOption(), hasData: false }
    }

    // Chart can be dense — thin display samples for readability while keeping
    // true undulations (cap ~250 points for ECharts).
    const step = Math.max(1, Math.ceil(path.length / 250))
    const display = path.filter((_, i) => i % step === 0 || i === path.length - 1)
    const distances = cumulativeDistances(display)
    const elevs = display.map((p) => p.elevation)

    const gradeAt = display.map((_, i) => {
      if (i === 0) return 0
      const a = display[i - 1]
      const b = display[i]
      const horiz = haversineM(a.lat, a.lon, b.lat, b.lon)
      if (horiz === 0) return 0
      return ((b.elevation - a.elevation) / horiz) * 100
    })

    const slopeAt = display.map((_, i) => {
      if (i === 0) return 0
      const a = display[i - 1]
      const b = display[i]
      const horiz = haversineM(a.lat, a.lon, b.lat, b.lon)
      return segmentSlopeDeg(a.elevation, b.elevation, horiz)
    })

    const option: EChartsOption = {
      backgroundColor: 'transparent',
      animation: true,
      grid: { left: 48, right: 24, top: 28, bottom: 36 },
      tooltip: {
        trigger: 'axis',
        backgroundColor: 'rgba(15, 23, 42, 0.95)',
        borderColor: '#334155',
        textStyle: { color: '#e2e8f0', fontSize: 12 },
        formatter: (params) => {
          const items = Array.isArray(params) ? params : [params]
          const p = items[0] as { dataIndex: number }
          const idx = p.dataIndex
          const grade = gradeAt[idx]
          return [
            `<strong>Sample ${idx + 1}</strong>`,
            `Distance: ${distances[idx].toFixed(1)} m`,
            `Elevation: ${elevs[idx].toFixed(1)} m`,
            `Grade: ${grade >= 0 ? '+' : ''}${grade.toFixed(1)}%`,
            `Slope: ${slopeAt[idx].toFixed(1)}°`,
          ].join('<br/>')
        },
      },
      xAxis: {
        type: 'category',
        data: distances.map((d) => d.toFixed(0)),
        name: 'Distance (m)',
        nameLocation: 'middle',
        nameGap: 22,
        nameTextStyle: { color: '#94a3b8', fontSize: 11 },
        axisLabel: { color: '#64748b', fontSize: 10 },
        axisLine: { lineStyle: { color: '#334155' } },
        axisTick: { show: false },
      },
      yAxis: {
        type: 'value',
        name: 'Elevation (m)',
        nameTextStyle: { color: '#94a3b8', fontSize: 11 },
        axisLabel: { color: '#64748b', fontSize: 10 },
        splitLine: { lineStyle: { color: '#1e293b' } },
        axisLine: { show: false },
      },
      series: [
        {
          type: 'line',
          data: elevs,
          smooth: true,
          showSymbol: display.length <= 40,
          symbol: 'circle',
          symbolSize: 5,
          lineStyle: { color: '#38bdf8', width: 2.5 },
          itemStyle: {
            color: '#38bdf8',
            borderColor: '#0f172a',
            borderWidth: 1,
          },
          areaStyle: {
            color: {
              type: 'linear',
              x: 0,
              y: 0,
              x2: 0,
              y2: 1,
              colorStops: [
                { offset: 0, color: 'rgba(56, 189, 248, 0.35)' },
                { offset: 1, color: 'rgba(56, 189, 248, 0.02)' },
              ],
            },
          },
        },
      ],
    }

    return { option, hasData: true }
  }, [legs])

  return (
    <div className="pointer-events-auto absolute right-3 bottom-3 left-[364px] z-20 max-w-[calc(100vw-1.5rem)] overflow-hidden rounded-xl border border-slate-700/70 bg-slate-950/88 shadow-2xl shadow-black/40 backdrop-blur-md max-md:left-3">
      <button
        type="button"
        onClick={toggleChartCollapsed}
        className="flex w-full items-center justify-between px-4 py-2.5 text-left transition hover:bg-slate-900/50"
      >
        <span className="flex items-center gap-2 text-sm font-medium text-slate-200">
          <LineChart size={16} className="text-cyan-400" />
          Elevation Profile
          {!hasData && (
            <span className="text-xs font-normal text-slate-500">
              — draw a routed path to plot terrain
            </span>
          )}
        </span>
        {chartCollapsed ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
      </button>

      {!chartCollapsed && (
        <div className="border-t border-slate-800 px-2 pb-2">
          <ReactECharts
            option={option}
            style={{ height: 180, width: '100%' }}
            opts={{ renderer: 'canvas' }}
            notMerge
          />
        </div>
      )}
    </div>
  )
}

function emptyOption(): EChartsOption {
  return {
    backgroundColor: 'transparent',
    grid: { left: 48, right: 24, top: 28, bottom: 36 },
    xAxis: {
      type: 'category',
      data: [],
      axisLabel: { color: '#64748b' },
      axisLine: { lineStyle: { color: '#334155' } },
    },
    yAxis: {
      type: 'value',
      splitLine: { lineStyle: { color: '#1e293b' } },
    },
    series: [{ type: 'line', data: [] }],
    graphic: {
      type: 'text',
      left: 'center',
      top: 'middle',
      style: {
        text: 'No route data',
        fill: '#475569',
        fontSize: 13,
      },
    },
  }
}
