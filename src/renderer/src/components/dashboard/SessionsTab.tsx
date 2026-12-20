import { Clock, Download, FileJson, FileText, History, MessageSquare, Search, Trash2 } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { SessionRecord, SessionSummary } from '../../../../shared/types'
import { MarkdownRenderer } from '../MarkdownRenderer'
import { ConfirmDialog } from '../ui/ConfirmDialog'

export function SessionsTab(): React.JSX.Element {
  const [sessions, setSessions] = useState<SessionSummary[]>([])
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [selected, setSelected] = useState<SessionRecord | null>(null)
  const [query, setQuery] = useState('')
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null)
  const [statusMsg, setStatusMsg] = useState<string | null>(null)

  const refresh = async (): Promise<void> => {
    const list = await window.api.listSessions()
    setSessions(list)
    if (selectedId && !list.some((s) => s.id === selectedId)) {
      setSelectedId(null)
      setSelected(null)
    } else if (!selectedId && list.length > 0) {
      setSelectedId(list[0].id)
    }
  }

  useEffect(() => {
    refresh()
    return window.api.onSessionsUpdated(() => {
      refresh()
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    if (!selectedId) {
      setSelected(null)
      return
    }
    window.api.getSession(selectedId).then(setSelected)
  }, [selectedId])

  const filtered = useMemo(() => {
    if (!query.trim()) return sessions
    const q = query.toLowerCase()
    return sessions.filter(
      (s) =>
        s.title.toLowerCase().includes(q) || (s.profileName || '').toLowerCase().includes(q)
    )
  }, [sessions, query])

  const handleExport = async (format: 'markdown' | 'json'): Promise<void> => {
    if (!selected) return
    const res = await window.api.exportSession(selected.id, format)
    if (res.success && res.filePath) {
      setStatusMsg(`Exported to ${res.filePath}`)
      setTimeout(() => setStatusMsg(null), 3000)
    } else if (res.error) {
      setStatusMsg(`Export error: ${res.error}`)
      setTimeout(() => setStatusMsg(null), 3000)
    }
  }

  const handleDelete = async (): Promise<void> => {
    if (!deleteTarget) return
    await window.api.deleteSession(deleteTarget)
    setDeleteTarget(null)
    await refresh()
  }

  return (
    <div className="flex h-full min-h-0">
      {/* Left list */}
      <div className="w-72 shrink-0 border-r border-dark-800 flex flex-col bg-dark-950/60">
        <div className="p-3 border-b border-dark-800">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-dark-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search sessions..."
              className="w-full pl-8 pr-2.5 py-1.5 rounded-lg bg-dark-900 border border-dark-700 text-xs text-dark-100 placeholder-dark-500 focus:outline-none focus:border-blue-500"
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-2 space-y-1 custom-scrollbar">
          {filtered.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12 text-center px-3">
              <History className="w-8 h-8 text-dark-600 mb-2" />
              <p className="text-xs text-dark-500">No recorded sessions yet.</p>
              <p className="text-[11px] text-dark-600 mt-1">
                Start listening in the overlay to capture structured timelines.
              </p>
            </div>
          ) : (
            filtered.map((s) => (
              <button
                key={s.id}
                onClick={() => setSelectedId(s.id)}
                className={`w-full text-left p-2.5 rounded-lg border transition-colors ${
                  selectedId === s.id
                    ? 'bg-blue-600/15 border-blue-500/40 text-dark-100'
                    : 'bg-dark-900/40 border-transparent hover:bg-dark-800/60 text-dark-300'
                }`}
              >
                <div className="text-xs font-medium truncate">{s.title}</div>
                <div className="mt-1 flex items-center gap-2 text-[10px] text-dark-500">
                  <span>{s.questionCount} Q&amp;A</span>
                  <span>·</span>
                  <span>{s.transcriptCount} lines</span>
                  <span>·</span>
                  <span>{Math.round((s.durationMs || 0) / 1000)}s</span>
                </div>
              </button>
            ))
          )}
        </div>
      </div>

      {/* Right detail */}
      <div className="flex-1 flex flex-col min-w-0 min-h-0">
        {!selected ? (
          <div className="flex-1 flex items-center justify-center text-sm text-dark-500">
            Select a session to view Q&amp;A and transcript timeline.
          </div>
        ) : (
          <>
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-dark-800 bg-dark-900/50 gap-3 flex-wrap">
              <div>
                <h2 className="text-sm font-semibold text-dark-100">{selected.title}</h2>
                <div className="flex items-center gap-3 mt-0.5 text-[11px] text-dark-400">
                  <span className="flex items-center gap-1">
                    <Clock size={11} /> {new Date(selected.startedAt).toLocaleString()}
                  </span>
                  {selected.profileName && <span>Profile: {selected.profileName}</span>}
                  {selected.avgLatencyMs && <span>Avg Latency: {selected.avgLatencyMs}ms</span>}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => handleExport('markdown')}
                  className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-dark-700 bg-dark-800 text-xs text-dark-200 hover:bg-dark-700"
                >
                  <FileText size={13} /> Export MD
                </button>
                <button
                  onClick={() => handleExport('json')}
                  className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-dark-700 bg-dark-800 text-xs text-dark-200 hover:bg-dark-700"
                >
                  <FileJson size={13} /> Export JSON
                </button>
                <button
                  onClick={() => setDeleteTarget(selected.id)}
                  className="p-1.5 rounded-lg border border-dark-700 text-dark-400 hover:text-red-400 hover:bg-red-500/10"
                  title="Delete session"
                >
                  <Trash2 size={14} />
                </button>
              </div>
            </div>

            {statusMsg && (
              <div className="px-5 py-1.5 bg-emerald-500/10 border-b border-emerald-500/20 text-xs text-emerald-300 flex items-center gap-1.5">
                <Download size={12} /> {statusMsg}
              </div>
            )}

            <div className="flex-1 overflow-y-auto p-5 space-y-6 custom-scrollbar">
              <section className="space-y-3">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-dark-400 flex items-center gap-1.5">
                  <MessageSquare size={13} /> Answers ({selected.answers.length})
                </h3>
                {selected.answers.length === 0 ? (
                  <p className="text-xs text-dark-500">No answers saved in this session.</p>
                ) : (
                  selected.answers.map((a, idx) => (
                    <div
                      key={a.id}
                      className="rounded-xl border border-dark-700 bg-dark-800/40 overflow-hidden"
                    >
                      <div className="px-4 py-2 bg-dark-800/80 border-b border-dark-700 flex items-center justify-between gap-2">
                        <span className="text-xs font-medium text-dark-200">
                          {idx + 1}. {a.question}
                        </span>
                        <span className="text-[10px] font-mono text-dark-400">
                          {a.category || 'conceptual'}
                          {a.latencyMs ? ` · ${a.latencyMs}ms` : ''}
                        </span>
                      </div>
                      <div className="p-4">
                        <MarkdownRenderer content={a.answer} />
                      </div>
                    </div>
                  ))
                )}
              </section>

              {selected.transcripts.length > 0 && (
                <section className="space-y-2">
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-dark-400">
                    Transcript Timeline ({selected.transcripts.length})
                  </h3>
                  <div className="rounded-xl border border-dark-700 bg-dark-950/60 divide-y divide-dark-800">
                    {selected.transcripts.map((t) => (
                      <div key={t.id} className="px-4 py-2 flex items-start gap-3 text-xs">
                        <span className="font-mono text-[10px] text-dark-500 shrink-0 pt-0.5">
                          {new Date(t.timestamp).toLocaleTimeString()}
                        </span>
                        <span
                          className={`text-[10px] font-semibold uppercase shrink-0 pt-0.5 ${
                            t.speaker === 'candidate' ? 'text-amber-400' : 'text-blue-400'
                          }`}
                        >
                          {t.speaker === 'candidate' ? 'You' : 'Int.'}
                        </span>
                        <span className="text-dark-200">{t.text}</span>
                      </div>
                    ))}
                  </div>
                </section>
              )}
            </div>
          </>
        )}
      </div>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
        title="Delete session record?"
        description="This permanently removes the session JSON, transcript timeline, and answers from disk."
        confirmLabel="Delete Session"
        onConfirm={handleDelete}
      />
    </div>
  )
}
