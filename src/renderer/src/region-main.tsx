import './assets/main.css'

import { StrictMode, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'

interface Rect {
  x: number
  y: number
  width: number
  height: number
}

function RegionSelectorApp(): React.JSX.Element {
  const [payload, setPayload] = useState<{
    imageData: string
    displayId: string
    scaleFactor: number
  } | null>(null)
  const [start, setStart] = useState<{ x: number; y: number } | null>(null)
  const [current, setCurrent] = useState<{ x: number; y: number } | null>(null)

  useEffect(() => {
    window.api.getRegionPayload().then(setPayload).catch(() => window.api.cancelRegionSelection())
  }, [])

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        window.api.cancelRegionSelection()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  const rect: Rect | null =
    start && current
      ? {
          x: Math.min(start.x, current.x),
          y: Math.min(start.y, current.y),
          width: Math.abs(current.x - start.x),
          height: Math.abs(current.y - start.y)
        }
      : null

  const handleMouseUp = (): void => {
    if (!start || !current || !payload) {
      setStart(null)
      setCurrent(null)
      return
    }
    const r: Rect = {
      x: Math.min(start.x, current.x),
      y: Math.min(start.y, current.y),
      width: Math.abs(current.x - start.x),
      height: Math.abs(current.y - start.y)
    }
    if (r.width < 12 || r.height < 12) {
      setStart(null)
      setCurrent(null)
      return
    }
    window.api.completeRegionSelection({
      ...r,
      displayId: payload.displayId,
      scaleFactor: payload.scaleFactor
    })
  }

  return (
    <div
      className="fixed inset-0 cursor-crosshair select-none overflow-hidden"
      onMouseDown={(e) => {
        if (e.button !== 0) return
        setStart({ x: e.clientX, y: e.clientY })
        setCurrent({ x: e.clientX, y: e.clientY })
      }}
      onMouseMove={(e) => {
        if (!start) return
        setCurrent({ x: e.clientX, y: e.clientY })
      }}
      onMouseUp={handleMouseUp}
    >
      {payload && (
        <img
          src={payload.imageData}
          alt=""
          draggable={false}
          className="fixed inset-0 h-full w-full object-fill pointer-events-none"
        />
      )}

      {/* Dim overlay */}
      <div className="fixed inset-0 bg-black/45 pointer-events-none" />

      {/* Top instruction pill */}
      <div className="fixed top-6 left-1/2 -translate-x-1/2 z-20 rounded-full border border-white/20 bg-dark-950/90 px-4 py-1.5 text-xs font-medium text-white shadow-xl backdrop-blur-md pointer-events-none">
        Drag to select interview question region · Press <kbd className="rounded bg-white/10 px-1.5 py-0.5">Esc</kbd> to cancel
      </div>

      {/* Selected cutout rectangle */}
      {rect && rect.width > 2 && rect.height > 2 && (
        <div
          className="fixed border-2 border-blue-400 bg-blue-500/10 shadow-[0_0_0_9999px_rgba(0,0,0,0.45)] pointer-events-none"
          style={{
            left: rect.x,
            top: rect.y,
            width: rect.width,
            height: rect.height
          }}
        >
          <span className="absolute -bottom-6 right-0 rounded bg-dark-950/90 px-1.5 py-0.5 font-mono text-[10px] text-blue-300 border border-blue-400/30">
            {Math.round(rect.width)} × {Math.round(rect.height)}
          </span>
        </div>
      )}
    </div>
  )
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <RegionSelectorApp />
  </StrictMode>
)
