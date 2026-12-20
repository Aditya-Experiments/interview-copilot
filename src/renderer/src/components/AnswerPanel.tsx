import {
  Bot,
  Check,
  ChevronsDown,
  Clock,
  Copy,
  Layers,
  MessageSquare,
  Mic,
  Server,
  Sparkles,
  Terminal,
  Zap
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useInterview } from '../hooks/useInterview'
import { MarkdownRenderer } from './MarkdownRenderer'

export function AnswerPanel(): React.JSX.Element {
  const {
    answers,
    currentAnswer,
    currentQuestion,
    currentQuestionCategory,
    isGenerating,
    autoScrollChat,
    setAutoScrollChat
  } = useInterview()
  const scrollRef = useRef<HTMLDivElement>(null)
  const isAutoScrollingRef = useRef(false)
  const [copiedId, setCopiedId] = useState<string | null>(null)

  useEffect(() => {
    if (!scrollRef.current || !autoScrollChat) return
    isAutoScrollingRef.current = true
    scrollRef.current.scrollTop = scrollRef.current.scrollHeight
    requestAnimationFrame(() => {
      isAutoScrollingRef.current = false
    })
  }, [answers, currentAnswer, autoScrollChat])

  const handleScroll = (): void => {
    if (!scrollRef.current || isAutoScrollingRef.current) return
    const { scrollTop, scrollHeight, clientHeight } = scrollRef.current
    const distance = scrollHeight - scrollTop - clientHeight
    if (distance > 80 && autoScrollChat) setAutoScrollChat(false)
    else if (distance <= 20 && !autoScrollChat) setAutoScrollChat(true)
  }

  const handleToggleAutoScroll = (): void => {
    const next = !autoScrollChat
    setAutoScrollChat(next)
    if (next && scrollRef.current) {
      scrollRef.current.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' })
    }
  }

  const copyToClipboard = async (text: string, id: string): Promise<void> => {
    try {
      const result = await window.api.writeToClipboard(text)
      if (result.success) {
        setCopiedId(id)
        setTimeout(() => setCopiedId(null), 2000)
        return
      }
    } catch {
      // fall through to browser clipboard
    }
    try {
      await navigator.clipboard.writeText(text)
      setCopiedId(id)
      setTimeout(() => setCopiedId(null), 2000)
    } catch (err) {
      console.error('Copy failed:', err)
    }
  }

  // Fix #18: Match engine ONLY from explicit metadata or trailing footer signature line
  const renderEngineBadge = (text?: string, explicitEngine?: string) => {
    let engine = (explicitEngine || '').toLowerCase()
    if (!engine && text) {
      const match = text.match(/\n+_—\s*by\s+(groq|chatgpt|openai|gemini|custom)_\s*$/i)
      if (match) engine = match[1].toLowerCase()
    }
    if (!engine) return null

    if (engine.includes('groq')) {
      return (
        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold bg-amber-500/15 text-amber-300 border border-amber-500/30">
          <Zap className="w-2.5 h-2.5 text-amber-400" /> Groq
        </span>
      )
    }
    if (engine.includes('chatgpt') || engine.includes('openai')) {
      return (
        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
          <Bot className="w-2.5 h-2.5 text-emerald-400" /> ChatGPT
        </span>
      )
    }
    if (engine.includes('custom')) {
      return (
        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold bg-purple-500/15 text-purple-300 border border-purple-500/30">
          <Server className="w-2.5 h-2.5 text-purple-400" /> Custom
        </span>
      )
    }
    if (engine.includes('gemini')) {
      return (
        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold bg-blue-500/15 text-blue-300 border border-blue-500/30">
          <Sparkles className="w-2.5 h-2.5 text-blue-400" /> Gemini
        </span>
      )
    }
    return null
  }

  const renderCategoryBadge = (category?: string) => {
    if (category === 'architecture_project') {
      return (
        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
          <Layers className="w-3 h-3" /> Architecture
        </span>
      )
    }
    if (category === 'behavioral') {
      return (
        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold bg-amber-500/15 text-amber-300 border border-amber-500/30">
          <MessageSquare className="w-3 h-3" /> STAR
        </span>
      )
    }
    if (category === 'coding') {
      return (
        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold bg-blue-500/15 text-blue-300 border border-blue-500/30">
          <Terminal className="w-3 h-3" /> Coding
        </span>
      )
    }
    return (
      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold bg-purple-500/15 text-purple-300 border border-purple-500/30">
        <Sparkles className="w-3 h-3" /> Concept
      </span>
    )
  }

  // Fix #18: Remove artificial 60s upper clamp so longer coding answers report realistic talk time
  const getEstimatedTalkTime = (text: string): string => {
    const words = text.trim().split(/\s+/).filter(Boolean).length
    const seconds = Math.max(10, Math.round(words / 2.3))
    return seconds >= 60
      ? `~${Math.floor(seconds / 60)}m ${seconds % 60}s`
      : `~${seconds}s talk`
  }

  const hasContent = answers.length > 0 || currentAnswer

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-dark-900/30 relative">
      <div className="absolute top-2 left-1/2 -translate-x-1/2 z-20 pointer-events-auto">
        <button
          type="button"
          data-interactive="true"
          onClick={handleToggleAutoScroll}
          className={`group flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-medium transition-all duration-200 backdrop-blur-md shadow-lg select-none cursor-pointer border ${
            autoScrollChat
              ? 'bg-dark-900/85 hover:bg-dark-800/95 text-emerald-300 border-emerald-500/30'
              : 'bg-amber-950/90 hover:bg-amber-900/95 text-amber-200 border-amber-500/50'
          }`}
        >
          {autoScrollChat ? (
            <>
              <span className="relative flex h-2 w-2">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500" />
              </span>
              <span className="font-semibold tracking-wide">Auto-Scroll ON</span>
              <ChevronsDown size={13} className="text-emerald-400" />
            </>
          ) : (
            <>
              <span className="h-2 w-2 rounded-full bg-amber-400" />
              <span className="font-semibold tracking-wide text-amber-300">Auto-Scroll PAUSED</span>
              <span className="text-[10px] font-bold text-amber-100 bg-amber-500/30 px-1.5 rounded-full">
                Jump ↓
              </span>
            </>
          )}
        </button>
      </div>

      <div
        ref={scrollRef}
        onScroll={handleScroll}
        className="flex-1 overflow-y-auto pt-9 px-4 pb-3 space-y-4 custom-scrollbar"
      >
        {!hasContent ? (
          <div className="flex flex-col items-center justify-center h-full text-center py-8">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary mb-3 shadow-md shadow-blue-500/20">
              <Mic className="h-6 w-6 text-primary-foreground" />
            </div>
            <p className="text-sm text-dark-300 font-medium">
              Glance Mode ready &amp; listening for questions
            </p>
            <p className="text-xs text-dark-500 mt-1">
              Turn window persists across pauses • GFM tables &amp; LaTeX math supported
            </p>
            <div className="mt-4 flex flex-wrap justify-center gap-2 text-[11px] text-dark-400">
              <span className="px-2 py-0.5 rounded bg-dark-800 border border-dark-700">
                <kbd className="text-dark-200">⌘⇧S</kbd> Region Solve
              </span>
              <span className="px-2 py-0.5 rounded bg-dark-800 border border-dark-700">
                <kbd className="text-dark-200">⌘⇧D</kbd> Dashboard
              </span>
              <span className="px-2 py-0.5 rounded bg-dark-800 border border-dark-700">
                <kbd className="text-dark-200">⌘⇧H</kbd> Hide/Show
              </span>
            </div>
          </div>
        ) : (
          <>
            {answers.map((answer) => (
              <div
                key={answer.id}
                className="bg-dark-800/50 rounded-lg border border-dark-700/50 overflow-hidden animate-fade-in"
              >
                <div className="px-3 py-2 bg-dark-700/30 border-b border-dark-700/50 flex items-center justify-between gap-2">
                  <p className="text-xs text-dark-300 font-medium truncate flex-1">
                    Q: {answer.question}
                  </p>
                  <div className="flex items-center gap-1.5 flex-shrink-0">
                    {renderEngineBadge(answer.answer, answer.engine)}
                    {renderCategoryBadge(answer.category)}
                    {typeof answer.latencyMs === 'number' && answer.latencyMs > 0 && (
                      <span className="text-[10px] text-dark-400 font-mono px-1.5 py-0.5 rounded bg-dark-800/60 border border-dark-700/40">
                        {(answer.latencyMs / 1000).toFixed(1)}s
                      </span>
                    )}
                    <span className="flex items-center gap-0.5 text-[10px] text-dark-400 font-medium px-1.5 py-0.5 rounded bg-dark-800/60 border border-dark-700/40">
                      <Clock className="w-2.5 h-2.5" />
                      {getEstimatedTalkTime(answer.answer)}
                    </span>
                  </div>
                </div>
                <div className="p-3">
                  <MarkdownRenderer content={answer.answer} />
                  <div className="mt-2 flex justify-end">
                    <button
                      onClick={() => copyToClipboard(answer.answer, answer.id)}
                      className="flex items-center gap-1 px-2 py-1 text-xs text-dark-400 hover:text-blue-400 hover:bg-blue-500/10 rounded transition-colors"
                    >
                      {copiedId === answer.id ? (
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
            ))}

            {(currentAnswer || isGenerating) && (
              <div className="bg-gradient-to-br from-purple-900/20 to-blue-900/20 rounded-lg border border-purple-500/30 overflow-hidden animate-fade-in">
                {currentQuestion && (
                  <div className="px-3 py-2 bg-purple-900/20 border-b border-purple-500/20 flex items-center justify-between gap-2">
                    <p className="text-xs text-purple-200 font-medium truncate flex-1">
                      Q: {currentQuestion}
                    </p>
                    <div className="flex items-center gap-1.5 flex-shrink-0">
                      {renderEngineBadge(currentAnswer)}
                      {renderCategoryBadge(currentQuestionCategory)}
                    </div>
                  </div>
                )}
                <div className="p-3">
                  {currentAnswer ? (
                    <div>
                      <MarkdownRenderer content={currentAnswer} />
                      <span className="inline-block w-0.5 h-4 bg-purple-400 ml-1 animate-pulse" />
                    </div>
                  ) : (
                    <div className="flex items-center gap-2 text-sm text-purple-400">
                      <div className="flex gap-1">
                        <span className="w-1.5 h-1.5 bg-purple-400 rounded-full animate-bounce" />
                        <span
                          className="w-1.5 h-1.5 bg-purple-400 rounded-full animate-bounce"
                          style={{ animationDelay: '150ms' }}
                        />
                        <span
                          className="w-1.5 h-1.5 bg-purple-400 rounded-full animate-bounce"
                          style={{ animationDelay: '300ms' }}
                        />
                      </div>
                      <span>Generating Glance Mode answer...</span>
                    </div>
                  )}
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  )
}
