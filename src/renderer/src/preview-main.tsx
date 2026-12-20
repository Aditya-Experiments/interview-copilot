import './assets/main.css'

import { Sparkles, X } from 'lucide-react'
import { StrictMode, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { ScreenPreviewData } from '../../shared/types'

function ScreenPreviewApp(): React.JSX.Element {
  const [data, setData] = useState<ScreenPreviewData | null>(null)

  useEffect(() => {
    window.api.getScreenPreviewPayload().then(setData).catch(() => window.api.dismissScreenPreview())
  }, [])

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') window.api.dismissScreenPreview()
      if (e.key === 'Enter' && data) window.api.confirmScreenPreview(data)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [data])

  return (
    <div className="flex h-screen flex-col bg-dark-900 border border-dark-700 text-dark-100 select-none overflow-hidden">
      <div className="flex items-center justify-between px-3 py-2 border-b border-dark-700 bg-dark-950">
        <span className="text-xs font-semibold text-dark-200">Screenshot Preview</span>
        <button
          onClick={() => window.api.dismissScreenPreview()}
          className="p-1 rounded hover:bg-dark-800 text-dark-400 hover:text-dark-100"
        >
          <X size={14} />
        </button>
      </div>

      <div className="flex-1 min-h-0 p-2 bg-dark-950/60 flex items-center justify-center overflow-hidden">
        {data ? (
          <img
            src={data.imageData}
            alt="Captured preview"
            className="max-h-full max-w-full rounded border border-dark-700 object-contain"
          />
        ) : (
          <span className="text-xs text-dark-500">Loading preview...</span>
        )}
      </div>

      <div className="flex items-center justify-end gap-2 px-3 py-2 border-t border-dark-700 bg-dark-900">
        <button
          onClick={() => window.api.dismissScreenPreview()}
          className="px-3 py-1 rounded-md border border-dark-700 bg-dark-800 text-xs text-dark-300 hover:bg-dark-700"
        >
          Dismiss
        </button>
        <button
          disabled={!data}
          onClick={() => data && window.api.confirmScreenPreview(data)}
          className="flex items-center gap-1.5 px-3 py-1 rounded-md bg-blue-600 hover:bg-blue-500 text-xs font-medium text-white disabled:opacity-50"
        >
          <Sparkles size={12} />
          <span>Solve Question</span>
        </button>
      </div>
    </div>
  )
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ScreenPreviewApp />
  </StrictMode>
)
