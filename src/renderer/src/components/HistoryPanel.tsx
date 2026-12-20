import { Check, Clock, Copy, History, Search, Trash2, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { AnswerEntry } from '../store/interviewStore'
import { MarkdownRenderer } from './MarkdownRenderer'
import { ConfirmDialog } from './ui/ConfirmDialog'

const MAX_HISTORY_LENGTH = 100

interface HistoryPanelProps {
  onClose: () => void
}

export function HistoryPanel({ onClose }: HistoryPanelProps): React.JSX.Element {
  const [history, setHistory] = useState<AnswerEntry[]>([])
  const [loading, setLoading] = useState(true)
  const [searchQuery, setSearchQuery] = useState('')
  const [copiedId, setCopiedId] = useState<string | null>(null)
  const [confirmClearOpen, setConfirmClearOpen] = useState(false)
  const scrollRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    let isMounted = true
    window.api
      .getHistory()
      .then((saved) => {
        if (isMounted) setHistory(saved)
      })
      .catch((err) => console.error('Failed to load history:', err))
      .finally(() => {
        if (isMounted) setLoading(false)
      })
    return () => {
      isMounted = false
    }
  }, [])

  const filteredHistory = useMemo(() => {
    if (!searchQuery.trim()) return history
    const query = searchQuery.toLowerCase()
    return history.filter(
      (entry) =>
        entry.question.toLowerCase().includes(query) || entry.answer.toLowerCase().includes(query)
    )
  }, [history, searchQuery])

  const copyToClipboard = async (text: string, id: string): Promise<void> => {
    try {
      const res = await window.api.writeToClipboard(text)
      if (res.success) {
        setCopiedId(id)
        setTimeout(() => setCopiedId(null), 2000)
        return
      }
    } catch {
      // fallback
    }
    try {
      await navigator.clipboard.writeText(text)
      setCopiedId(id)
      setTimeout(() => setCopiedId(null), 2000)
    } catch (err) {
      console.error('Copy failed:', err)
    }
  }

  const deleteEntry = async (id: string): Promise<void> => {
    try {
      await window.api.deleteHistoryEntry(id)
      setHistory((prev) => prev.filter((e) => e.id !== id))
    } catch (err) {
      console.error('Failed to delete entry:', err)
    }
  }

  const clearAllHistory = async (): Promise<void> => {
    try {
      await window.api.clearSavedHistory()
      setHistory([])
    } catch (err) {
      console.error('Failed to clear history:', err)
    }
  }

  const formatDate = (timestamp: number): string => {
    const date = new Date(timestamp)
    const now = new Date()
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
    const entryDate = new Date(date.getFullYear(), date.getMonth(), date.getDate())

    if (entryDate.getTime() === today.getTime()) {
      return `Today at ${date.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })}`
    }
    const yesterday = new Date(today)
    yesterday.setDate(yesterday.getDate() - 1)
    if (entryDate.getTime() === yesterday.getTime()) {
      return `Yesterday at ${date.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })}`
    }
    return date.toLocaleString('en-US', {
      month: 'short',
      day: 'numeric',
      year: date.getFullYear() !== now.getFullYear() ? 'numeric' : undefined,
      hour: '2-digit',
      minute: '2-digit'
    })
  }

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-dark-900/30">
      <div className="flex items-center justify-between px-4 py-2 border-b border-dark-700/50">
        <div className="flex items-center gap-2">
          <History className="w-4 h-4 text-blue-400" />
          <span className="text-xs font-semibold text-dark-300 uppercase tracking-wide">
            History
          </span>
          {history.length > 0 && <span className="text-xs text-dark-500">({history.length})</span>}
          <span className="text-xs text-dark-500">Last {MAX_HISTORY_LENGTH} local answers</span>
        </div>
        <div className="flex items-center gap-2">
          {history.length > 0 && (
            <button
              onClick={() => setConfirmClearOpen(true)}
              className="flex items-center gap-1 px-2 py-1 text-xs text-dark-400 hover:text-red-400 hover:bg-red-500/10 rounded transition-colors"
            >
              <Trash2 className="w-3 h-3" />
              <span>Clear All</span>
            </button>
          )}
          <button
            onClick={onClose}
            className="p-1.5 rounded hover:bg-dark-700 transition-colors text-dark-400 hover:text-dark-200"
          >
            <X size={14} />
          </button>
        </div>
      </div>

      {history.length > 0 && (
        <div className="px-4 py-2 border-b border-dark-700/50">
          <div className="relative">
            <Search className="absolute left-2 top-1/2 -translate-y-1/2 w-4 h-4 text-dark-500" />
            <input
              type="text"
              placeholder="Search questions and answers..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-8 pr-8 py-1.5 bg-dark-800/50 border border-dark-700/50 rounded text-sm text-dark-100 placeholder-dark-500 focus:outline-none focus:border-blue-500/50"
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 p-1 hover:bg-dark-700 rounded"
              >
                <X size={12} className="text-dark-500" />
              </button>
            )}
          </div>
        </div>
      )}

      <div ref={scrollRef} className="flex-1 overflow-y-auto px-4 py-3 space-y-4 custom-scrollbar">
        {loading ? (
          <div className="flex items-center justify-center h-full py-8 text-sm text-dark-500">
            Loading history...
          </div>
        ) : filteredHistory.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-full text-center py-8">
            <History className="w-10 h-10 text-dark-600 mb-3" />
            <p className="text-sm text-dark-500">
              {searchQuery ? 'No results found' : 'No history yet'}
            </p>
          </div>
        ) : (
          filteredHistory.map((entry) => (
            <div
              key={entry.id}
              className="bg-dark-800/50 rounded-lg border border-dark-700/50 overflow-hidden"
            >
              <div className="px-3 py-2 bg-dark-700/30 border-b border-dark-700/50 flex items-start justify-between gap-2">
                <div className="flex-1">
                  <p className="text-xs text-dark-400 font-medium mb-1">Q: {entry.question}</p>
                  <div className="flex items-center gap-1 text-xs text-dark-500">
                    <Clock className="w-3 h-3" />
                    <span>{formatDate(entry.timestamp)}</span>
                  </div>
                </div>
                <button
                  onClick={() => deleteEntry(entry.id)}
                  className="p-1 hover:bg-red-500/10 rounded text-dark-500 hover:text-red-400"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
              <div className="p-3">
                <MarkdownRenderer content={entry.answer} />
                <div className="mt-2 flex justify-end">
                  <button
                    onClick={() => copyToClipboard(entry.answer, entry.id)}
                    className="flex items-center gap-1 px-2 py-1 text-xs text-dark-400 hover:text-blue-400 hover:bg-blue-500/10 rounded"
                  >
                    {copiedId === entry.id ? (
                      <>
                        <Check className="w-3 h-3" />
                        <span>Copied!</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3" />
                        <span>Copy</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>
          ))
        )}
      </div>

      <ConfirmDialog
        open={confirmClearOpen}
        onOpenChange={setConfirmClearOpen}
        title="Clear all saved history?"
        description="This deletes the quick local answer history. Structured session records in the Dashboard remain separate."
        confirmLabel="Clear History"
        onConfirm={clearAllHistory}
      />
    </div>
  )
}
