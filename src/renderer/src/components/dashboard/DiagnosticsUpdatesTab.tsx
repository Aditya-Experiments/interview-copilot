import {
  CheckCircle,
  Download,
  ExternalLink,
  FolderOpen,
  Loader2,
  RefreshCw,
  Terminal,
  Trash2
} from 'lucide-react'
import { useEffect, useState } from 'react'
import { AppLogEntry, UpdateState } from '../../../../shared/types'

export function DiagnosticsUpdatesTab(): React.JSX.Element {
  const [logs, setLogs] = useState<AppLogEntry[]>([])
  const [update, setUpdate] = useState<UpdateState | null>(null)
  const [exportMsg, setExportMsg] = useState<string | null>(null)

  useEffect(() => {
    window.api.getRecentLogs().then(setLogs)
    window.api.getUpdateState().then(setUpdate)
    const u1 = window.api.onAppLog((entry) => setLogs((prev) => [...prev.slice(-499), entry]))
    const u2 = window.api.onUpdateState(setUpdate)
    return () => {
      u1()
      u2()
    }
  }, [])

  const handleExport = async (): Promise<void> => {
    const res = await window.api.exportDiagnosticsZip()
    if (res.success && res.filePath) {
      setExportMsg(`Exported redacted bundle to ${res.filePath}`)
      setTimeout(() => setExportMsg(null), 4000)
    } else if (res.error) {
      setExportMsg(`Export error: ${res.error}`)
      setTimeout(() => setExportMsg(null), 4000)
    }
  }

  return (
    <div className="h-full overflow-y-auto p-6 space-y-6 max-w-4xl custom-scrollbar">
      {/* Updates card */}
      <div className="p-5 rounded-xl border border-dark-700 bg-dark-800/40 space-y-3">
        <div className="flex items-center justify-between flex-wrap gap-3">
          <div>
            <h2 className="text-sm font-semibold text-dark-100">
              Updates (Current: v{update?.currentVersion || '—'})
            </h2>
            <p className="text-xs text-dark-400">
              {update?.canAutoInstall
                ? 'Native auto-update enabled via electron-updater.'
                : 'Unsigned/macOS mode: checks GitHub Releases and opens the latest installer cleanly.'}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => window.api.checkForUpdates()}
              disabled={update?.status === 'checking'}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-dark-700 bg-dark-900 hover:bg-dark-700 text-xs text-dark-200 disabled:opacity-50"
            >
              {update?.status === 'checking' ? (
                <Loader2 size={13} className="animate-spin" />
              ) : (
                <RefreshCw size={13} />
              )}
              <span>Check for Updates</span>
            </button>
            {update?.status === 'available' && (
              <button
                onClick={() => window.api.downloadUpdate()}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-medium text-white"
              >
                {update.canAutoInstall ? <Download size={13} /> : <ExternalLink size={13} />}
                <span>
                  {update.canAutoInstall
                    ? `Download v${update.latestVersion}`
                    : `Get v${update.latestVersion}`}
                </span>
              </button>
            )}
            {update?.status === 'downloaded' && (
              <button
                onClick={() => window.api.installUpdate()}
                className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-medium text-white"
              >
                Restart &amp; Install
              </button>
            )}
          </div>
        </div>

        {update?.status === 'not-available' && (
          <div className="flex items-center gap-1.5 text-xs text-emerald-300">
            <CheckCircle size={13} /> You are on the latest version.
          </div>
        )}
        {update?.status === 'downloading' && (
          <div className="text-xs text-blue-300">
            Downloading update... {update.progressPercent ?? 0}%
          </div>
        )}
        {update?.status === 'error' && (
          <div className="text-xs text-amber-300">{update.error}</div>
        )}
        {update?.releaseNotes && update.status === 'available' && (
          <pre className="p-3 rounded-lg bg-dark-950 border border-dark-700 text-[11px] text-dark-300 whitespace-pre-wrap max-h-40 overflow-y-auto">
            {update.releaseNotes}
          </pre>
        )}
      </div>

      {/* Diagnostics & Logs */}
      <div className="p-5 rounded-xl border border-dark-700 bg-dark-800/40 space-y-4">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div>
            <h2 className="text-sm font-semibold text-dark-100 flex items-center gap-2">
              <Terminal size={15} className="text-emerald-400" /> Diagnostic Logs (Key-Redacted)
            </h2>
            <p className="text-xs text-dark-400">
              API keys and bearer tokens are scrubbed before writing to disk or exporting ZIP bundles.
            </p>
          </div>
          <div className="flex gap-2">
            <button
              onClick={() => window.api.openLogDirectory()}
              className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-dark-700 bg-dark-900 hover:bg-dark-700 text-xs text-dark-200"
            >
              <FolderOpen size={12} /> Open Folder
            </button>
            <button
              onClick={handleExport}
              className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-medium text-white"
            >
              <Download size={12} /> Export ZIP
            </button>
            <button
              onClick={async () => {
                await window.api.clearLogs()
                setLogs([])
              }}
              className="p-1.5 rounded-lg border border-dark-700 text-dark-400 hover:text-red-400"
              title="Clear memory logs"
            >
              <Trash2 size={13} />
            </button>
          </div>
        </div>

        {exportMsg && (
          <div className="text-xs text-emerald-300 bg-emerald-500/10 border border-emerald-500/20 px-3 py-1.5 rounded-lg">
            {exportMsg}
          </div>
        )}

        <div className="rounded-lg border border-dark-800 bg-dark-950 p-3 font-mono text-[11px] space-y-1 max-h-96 overflow-y-auto custom-scrollbar">
          {logs.length === 0 ? (
            <div className="text-dark-500 py-8 text-center">No logs recorded yet.</div>
          ) : (
            logs.map((l) => (
              <div key={l.id} className="flex gap-2">
                <span className="text-dark-500 shrink-0">
                  {new Date(l.timestamp).toLocaleTimeString()}
                </span>
                <span className="uppercase text-[10px] font-semibold text-blue-300 shrink-0">
                  [{l.source}]
                </span>
                <span className={l.level === 'error' ? 'text-rose-300' : l.level === 'warn' ? 'text-amber-300' : 'text-dark-200'}>
                  {l.message}
                </span>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  )
}
