import { useEffect } from 'react'
import { CesiumMap } from './components/CesiumMap'
import { ElevationChart } from './components/ElevationChart'
import { Sidebar } from './components/Sidebar'
import { StatusToast } from './components/StatusToast'
import { useMissionStore } from './store/useMissionStore'

export default function App() {
  const refreshSavedRoutes = useMissionStore((s) => s.refreshSavedRoutes)
  const refreshRoutingStatus = useMissionStore((s) => s.refreshRoutingStatus)

  useEffect(() => {
    void refreshSavedRoutes()
    void refreshRoutingStatus()
    const id = window.setInterval(() => {
      void refreshRoutingStatus()
    }, 8000)
    return () => window.clearInterval(id)
  }, [refreshSavedRoutes, refreshRoutingStatus])

  return (
    <div className="relative h-full w-full overflow-hidden bg-slate-950">
      <CesiumMap />
      <Sidebar />
      <ElevationChart />
      <StatusToast />
    </div>
  )
}
