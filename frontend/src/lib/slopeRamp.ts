/**
 * Build a 1×N canvas color ramp for Cesium Material.fromType('SlopeRamp').
 */
export function createSlopeRampCanvas(): HTMLCanvasElement {
  const width = 256
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = 1
  const ctx = canvas.getContext('2d')
  if (!ctx) return canvas

  const stop = (deg: number) => deg / 90
  const gradient = ctx.createLinearGradient(0, 0, width, 0)

  gradient.addColorStop(0, 'rgba(34, 197, 94, 0.55)')
  gradient.addColorStop(stop(15), 'rgba(34, 197, 94, 0.55)')
  gradient.addColorStop(stop(18), 'rgba(234, 179, 8, 0.6)')
  gradient.addColorStop(stop(25), 'rgba(249, 115, 22, 0.65)')
  gradient.addColorStop(stop(35), 'rgba(239, 68, 68, 0.7)')
  gradient.addColorStop(1, 'rgba(185, 28, 28, 0.8)')

  ctx.fillStyle = gradient
  ctx.fillRect(0, 0, width, 1)
  return canvas
}
