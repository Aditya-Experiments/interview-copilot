import { AlertCircle, CheckCircle, Keyboard, RotateCcw, Save } from 'lucide-react'
import { useEffect, useState } from 'react'
import { DEFAULT_SHORTCUTS, ShortcutConfig } from '../../../../shared/types'

const LABELS: Array<{ key: keyof ShortcutConfig; title: string; desc: string }> = [
  { key: 'screenshotSolve', title: 'Screenshot & Solve', desc: 'Capture screen region or display and solve' },
  { key: 'stealthClear', title: 'Clear Active Session', desc: 'Wipe active overlay answers & conversation' },
  { key: 'toggleVisibility', title: 'Hide / Show Overlay', desc: 'Zero-focus-steal visibility toggle' },
  { key: 'opacityUp', title: 'Increase Opacity', desc: 'Make overlay 15% more opaque' },
  { key: 'opacityDown', title: 'Decrease Opacity', desc: 'Make overlay 15% more transparent' },
  { key: 'toggleClickThrough', title: 'Toggle Click-Through', desc: 'Forward mouse clicks through overlay' },
  { key: 'toggleCapture', title: 'Start / Stop Listening', desc: 'Toggle audio transcription pipeline' },
  { key: 'openDashboard', title: 'Open Dashboard', desc: 'Show the multi-tab Dashboard window' }
]

export function ShortcutsTab(): React.JSX.Element {
  const [config, setConfig] = useState<ShortcutConfig>({ ...DEFAULT_SHORTCUTS })
  const [status, setStatus] = useState<{ ok: boolean; msg: string } | null>(null)

  useEffect(() => {
    window.api.getShortcuts().then(setConfig)
  }, [])

  const handleSave = async (): Promise<void> => {
    const res = await window.api.updateShortcuts(config)
    setConfig(res.shortcuts)
    setStatus({
      ok: res.success,
      msg: res.success ? 'Shortcuts registered globally.' : res.error || 'Failed to register shortcuts.'
    })
    setTimeout(() => setStatus(null), 3000)
  }

  const handleReset = async (): Promise<void> => {
    const res = await window.api.resetShortcuts()
    setConfig(res.shortcuts)
    setStatus({ ok: true, msg: 'Reset to default shortcuts.' })
    setTimeout(() => setStatus(null), 2500)
  }

  return (
    <div className="h-full overflow-y-auto p-6 space-y-5 max-w-3xl custom-scrollbar">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <div>
          <h2 className="text-base font-semibold text-dark-100 flex items-center gap-2">
            <Keyboard size={18} className="text-blue-400" /> Global Shortcuts
          </h2>
          <p className="text-xs text-dark-400">
            Use Electron accelerator syntax (e.g. <code>CommandOrControl+Shift+S</code>). Conflicts are blocked automatically.
          </p>
        </div>
        <div className="flex gap-2">
          <button
            onClick={handleReset}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-dark-700 bg-dark-800 text-xs text-dark-200 hover:bg-dark-700"
          >
            <RotateCcw size={13} /> Reset Defaults
          </button>
          <button
            onClick={handleSave}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-medium text-white"
          >
            <Save size={13} /> Save Shortcuts
          </button>
        </div>
      </div>

      {status && (
        <div
          className={`p-3 rounded-lg border text-xs flex items-center gap-2 ${
            status.ok
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
              : 'bg-red-500/10 border-red-500/30 text-red-300'
          }`}
        >
          {status.ok ? <CheckCircle size={14} /> : <AlertCircle size={14} />}
          <span>{status.msg}</span>
        </div>
      )}

      <div className="rounded-xl border border-dark-700 bg-dark-800/40 divide-y divide-dark-700/60">
        {LABELS.map((item) => (
          <div key={item.key} className="p-4 flex items-center justify-between gap-4">
            <div>
              <div className="text-xs font-semibold text-dark-100">{item.title}</div>
              <div className="text-[11px] text-dark-400">{item.desc}</div>
            </div>
            <input
              type="text"
              value={config[item.key]}
              onChange={(e) => setConfig({ ...config, [item.key]: e.target.value })}
              className="w-64 px-3 py-1.5 rounded-lg bg-dark-900 border border-dark-600 font-mono text-xs text-dark-100 focus:outline-none focus:border-blue-500"
            />
          </div>
        ))}
      </div>
    </div>
  )
}
