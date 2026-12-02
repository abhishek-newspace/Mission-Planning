import { useEffect } from 'react'
import { useMissionStore } from '../store/useMissionStore'

export function StatusToast() {
  const statusMessage = useMissionStore((s) => s.statusMessage)
  const statusTone = useMissionStore((s) => s.statusTone)
  const setStatus = useMissionStore((s) => s.setStatus)

  useEffect(() => {
    if (!statusMessage) return
    const timer = window.setTimeout(() => setStatus(null), 3500)
    return () => window.clearTimeout(timer)
  }, [statusMessage, setStatus])

  if (!statusMessage) return null

  const toneClass =
    statusTone === 'ok'
      ? 'border-emerald-500/40 bg-emerald-950/90 text-emerald-100'
      : statusTone === 'error'
        ? 'border-rose-500/40 bg-rose-950/90 text-rose-100'
        : 'border-slate-600 bg-slate-900/95 text-slate-100'

  return (
    <div
      role="status"
      className={`pointer-events-none absolute top-3 right-16 z-30 max-w-sm rounded-lg border px-3 py-2 text-sm shadow-lg backdrop-blur ${toneClass}`}
    >
      {statusMessage}
    </div>
  )
}
