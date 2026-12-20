import { Check, Copy, Download, FolderOpen, Play, Terminal, Trash2, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { AppLogEntry, useInterviewStore } from '../store/interviewStore'

export function DevLogsModal(): React.JSX.Element | null {
  const { showDevLogs, setShowDevLogs, logs, clearLogs } = useInterviewStore()
  const [filter, setFilter] = useState<'all' | 'stt' | 'ai' | 'audio' | 'error'>('all')
  const [copied, setCopied] = useState(false)
  const [autoScroll, setAutoScroll] = useState(true)
  const logContainerRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (autoScroll && logContainerRef.current) {
      logContainerRef.current.scrollTop = logContainerRef.current.scrollHeight
    }
  }, [logs, autoScroll, showDevLogs])

  if (!showDevLogs) return null

  // Fix #17: Match all AI/LLM/Vision/Failover/Turn sources under 'ai'
  const filteredLogs = logs.filter((log) => {
    const src = log.source.toLowerCase()
    if (filter === 'all') return true
    if (filter === 'error') return log.level === 'error'
    if (filter === 'stt') return src.includes('stt') || src.includes('deepgram') || src.includes('whisper')
    if (filter === 'ai') {
      return ['ai', 'gemini', 'groq', 'openai', 'vision', 'failover', 'turn', 'detector'].some((k) =>
        src.includes(k)
      )
    }
    if (filter === 'audio') {
      return src.includes('audio') || src.includes('system') || src.includes('candidate')
    }
    return true
  })

  const handleCopyLogs = async (): Promise<void> => {
    const text = logs
      .map(
        (l) =>
          `[${new Date(l.timestamp).toLocaleTimeString()}] [${l.level.toUpperCase()}] [${l.source}]: ${l.message}`
      )
      .join('\n')
    try {
      const res = await window.api.writeToClipboard(text)
      if (!res.success) await navigator.clipboard.writeText(text)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      // ignore
    }
  }

  const handleSimulateLog = (): void => {
    window.api.sendRendererLog({
      level: 'info',
      source: 'DevMode',
      message: 'Developer mode test ping verified (secrets are automatically redacted).'
    })
  }

  const handleClear = async (): Promise<void> => {
    await window.api.clearLogs()
    clearLogs()
  }

  const getLevelBadgeClass = (level: AppLogEntry['level']): string => {
    switch (level) {
      case 'error':
        return 'text-rose-400 bg-rose-500/10 border-rose-500/20'
      case 'warn':
        return 'text-amber-400 bg-amber-500/10 border-amber-500/20'
      case 'success':
        return 'text-emerald-400 bg-emerald-500/10 border-emerald-500/20'
      default:
        return 'text-sky-400 bg-sky-500/10 border-sky-500/20'
    }
  }

  return (
    <div
      data-interactive="true"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm modal-container"
    >
      <div className="w-full max-w-2xl mx-4 bg-dark-900 rounded-xl border border-dark-700 shadow-2xl flex flex-col max-h-[85vh]">
        <div className="flex items-center justify-between px-4 py-3 border-b border-dark-700">
          <div className="flex items-center gap-2.5">
            <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
              <Terminal className="h-4 w-4" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-semibold text-dark-100">Developer Logs (Key-Redacted)</h3>
                <span className="px-1.5 py-0.5 text-[10px] font-mono rounded bg-dark-800 text-dark-300 border border-dark-700">
                  {logs.length} events
                </span>
              </div>
              <p className="text-[11px] text-dark-400">Persisted to disk via electron-log</p>
            </div>
          </div>
          <button
            onClick={() => setShowDevLogs(false)}
            className="p-1.5 rounded hover:bg-dark-700 text-dark-400 hover:text-dark-200"
          >
            <X size={16} />
          </button>
        </div>

        <div className="flex items-center justify-between px-4 py-2 border-b border-dark-800 bg-dark-950/50 text-xs">
          <div className="flex items-center gap-1.5">
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'stt', label: 'STT' },
                { id: 'ai', label: 'AI / Vision' },
                { id: 'audio', label: 'Audio / System' },
                { id: 'error', label: 'Errors' }
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                onClick={() => setFilter(tab.id)}
                className={`px-2 py-1 rounded text-xs transition-colors ${
                  filter === tab.id
                    ? 'bg-primary text-primary-foreground font-medium'
                    : 'text-dark-400 hover:text-dark-200 hover:bg-dark-800'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <label className="flex items-center gap-1 cursor-pointer select-none text-[11px] text-dark-400">
            <input
              type="checkbox"
              checked={autoScroll}
              onChange={(e) => setAutoScroll(e.target.checked)}
              className="w-3 h-3"
            />
            <span>Auto-scroll</span>
          </label>
        </div>

        <div
          ref={logContainerRef}
          className="flex-1 p-3 overflow-y-auto font-mono text-xs space-y-1.5 bg-dark-950 min-h-[260px] max-h-[420px] custom-scrollbar"
        >
          {filteredLogs.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-48 text-dark-500 gap-2">
              <Terminal size={24} className="opacity-40" />
              <p>No logs captured for this filter.</p>
            </div>
          ) : (
            filteredLogs.map((log) => (
              <div
                key={log.id}
                className="flex items-start gap-2 py-0.5 px-1.5 rounded hover:bg-dark-900/60 leading-relaxed"
              >
                <span className="text-dark-500 flex-shrink-0 text-[10px] select-none pt-0.5">
                  {new Date(log.timestamp).toLocaleTimeString([], {
                    hour12: false,
                    hour: '2-digit',
                    minute: '2-digit',
                    second: '2-digit'
                  })}
                </span>
                <span
                  className={`text-[9px] px-1 py-0.5 rounded border uppercase font-semibold flex-shrink-0 ${getLevelBadgeClass(
                    log.level
                  )}`}
                >
                  {log.source}
                </span>
                <span
                  className={`break-all ${
                    log.level === 'error'
                      ? 'text-rose-300 font-semibold'
                      : log.level === 'warn'
                        ? 'text-amber-300'
                        : log.level === 'success'
                          ? 'text-emerald-300'
                          : 'text-dark-200'
                  }`}
                >
                  {log.message}
                </span>
              </div>
            ))
          )}
        </div>

        <div className="flex items-center justify-between px-4 py-2.5 border-t border-dark-700 bg-dark-900 gap-2 flex-wrap">
          <div className="flex items-center gap-1.5">
            <button
              onClick={handleClear}
              disabled={logs.length === 0}
              className="flex items-center gap-1 px-2.5 py-1 text-xs text-dark-400 hover:text-rose-400 hover:bg-rose-500/10 rounded border border-dark-700 disabled:opacity-40"
            >
              <Trash2 size={12} /> Clear
            </button>
            <button
              onClick={handleSimulateLog}
              className="flex items-center gap-1 px-2.5 py-1 text-xs text-dark-400 hover:text-emerald-400 hover:bg-emerald-500/10 rounded border border-dark-700"
            >
              <Play size={12} /> Test
            </button>
            <button
              onClick={() => window.api.openLogDirectory()}
              className="flex items-center gap-1 px-2.5 py-1 text-xs text-dark-400 hover:text-blue-400 hover:bg-blue-500/10 rounded border border-dark-700"
            >
              <FolderOpen size={12} /> Folder
            </button>
            <button
              onClick={() => window.api.exportDiagnosticsZip()}
              className="flex items-center gap-1 px-2.5 py-1 text-xs text-dark-300 hover:text-blue-300 hover:bg-blue-500/10 rounded border border-dark-700"
            >
              <Download size={12} /> Export ZIP
            </button>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={handleCopyLogs}
              disabled={logs.length === 0}
              className="flex items-center gap-1.5 px-3 py-1 text-xs bg-dark-800 hover:bg-dark-700 text-dark-200 rounded border border-dark-600 disabled:opacity-40"
            >
              {copied ? <Check size={12} className="text-emerald-400" /> : <Copy size={12} />}
              <span>{copied ? 'Copied!' : 'Copy'}</span>
            </button>
            <button
              onClick={() => setShowDevLogs(false)}
              className="px-3 py-1 text-xs bg-primary hover:bg-primary/90 text-primary-foreground font-medium rounded"
            >
              Close
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
