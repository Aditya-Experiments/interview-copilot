import {
  Award,
  CheckCircle,
  Loader2,
  Play,
  RotateCcw,
  Send,
  Volume2
} from 'lucide-react'
import { useEffect, useState } from 'react'
import {
  CodingLanguage,
  KnowledgeProfile,
  PracticeConfig,
  PracticeDifficulty,
  PracticeInterviewType,
  PracticeSession
} from '../../../../shared/types'
import { MarkdownRenderer } from '../MarkdownRenderer'

export function PracticeTab(): React.JSX.Element {
  const [profiles, setProfiles] = useState<KnowledgeProfile[]>([])
  const [recovery, setRecovery] = useState<PracticeSession | null>(null)
  const [session, setSession] = useState<PracticeSession | null>(null)
  const [completed, setCompleted] = useState<PracticeSession[]>([])

  const [config, setConfig] = useState<PracticeConfig>({
    profileId: '',
    interviewType: 'mixed',
    difficulty: 'senior',
    questionCount: 4,
    codingLanguage: 'cpp',
    useTts: false
  })

  const [answerDraft, setAnswerDraft] = useState('')
  const [turnStartTime, setTurnStartTime] = useState<number>(Date.now())
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const refresh = async (): Promise<void> => {
    const [p, rec, hist] = await Promise.all([
      window.api.listProfiles(),
      window.api.getPracticeRecovery(),
      window.api.listCompletedPractice()
    ])
    setProfiles(p)
    setRecovery(rec)
    setCompleted(hist)
  }

  useEffect(() => {
    refresh()
  }, [])

  const speak = (text: string): void => {
    if (!config.useTts || typeof window.speechSynthesis === 'undefined') return
    try {
      window.speechSynthesis.cancel()
      const utt = new SpeechSynthesisUtterance(text)
      utt.rate = 1.0
      window.speechSynthesis.speak(utt)
    } catch {
      // ignore TTS errors
    }
  }

  const handleStart = async (): Promise<void> => {
    setBusy(true)
    setError(null)
    try {
      const started = await window.api.startPractice(config)
      setSession(started)
      setRecovery(null)
      setAnswerDraft('')
      setTurnStartTime(Date.now())
      if (started.turns[0]) speak(started.turns[0].question)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to start practice session')
    } finally {
      setBusy(false)
    }
  }

  const handleResume = (): void => {
    if (!recovery) return
    setSession(recovery)
    setRecovery(null)
    setTurnStartTime(Date.now())
  }

  const handleAbandon = async (): Promise<void> => {
    await window.api.abandonPracticeRecovery()
    setRecovery(null)
    setSession(null)
  }

  const handleSubmit = async (): Promise<void> => {
    if (!session || !answerDraft.trim()) return
    setBusy(true)
    setError(null)
    try {
      const updated = await window.api.submitPracticeAnswer(
        answerDraft.trim(),
        Date.now() - turnStartTime
      )
      setSession(updated)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to evaluate answer')
    } finally {
      setBusy(false)
    }
  }

  const handleAdvance = async (): Promise<void> => {
    if (!session) return
    setBusy(true)
    setError(null)
    try {
      const updated = await window.api.advancePractice()
      setSession(updated)
      setAnswerDraft('')
      setTurnStartTime(Date.now())
      if (updated.status === 'active') {
        const nextTurn = updated.turns[updated.currentIndex]
        if (nextTurn) speak(nextTurn.question)
      } else {
        await refresh()
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to advance practice')
    } finally {
      setBusy(false)
    }
  }

  const currentTurn =
    session && session.status === 'active' ? session.turns[session.currentIndex] : null

  return (
    <div className="h-full overflow-y-auto p-6 space-y-6 max-w-4xl custom-scrollbar">
      <div>
        <h2 className="text-base font-semibold text-dark-100">Mock Interview Practice</h2>
        <p className="text-xs text-dark-400">
          Reuses your BYOK models &amp; Knowledge Base with checkpoint recovery after every turn.
        </p>
      </div>

      {error && (
        <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/30 text-xs text-red-300">
          {error}
        </div>
      )}

      {/* Crash-recovery banner */}
      {!session && recovery && (
        <div className="p-4 rounded-xl bg-amber-950/40 border border-amber-500/40 flex items-center justify-between gap-4">
          <div>
            <div className="text-xs font-semibold text-amber-200">
              Unfinished Mock Session Found ({recovery.currentIndex + 1}/{recovery.turns.length})
            </div>
            <div className="text-[11px] text-amber-300/80 mt-0.5">
              Resume where you left off from your saved local checkpoint.
            </div>
          </div>
          <div className="flex gap-2">
            <button
              onClick={handleAbandon}
              className="px-3 py-1.5 rounded-lg border border-dark-700 bg-dark-900 text-xs text-dark-300 hover:bg-dark-800"
            >
              Discard
            </button>
            <button
              onClick={handleResume}
              className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-xs font-medium text-dark-950"
            >
              <RotateCcw size={12} /> Resume
            </button>
          </div>
        </div>
      )}

      {/* Setup view */}
      {!session && (
        <div className="p-5 rounded-xl border border-dark-700 bg-dark-800/40 space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            <div className="space-y-1">
              <label className="text-xs font-medium text-dark-300">Role Profile (Optional)</label>
              <select
                value={config.profileId || ''}
                onChange={(e) => setConfig({ ...config, profileId: e.target.value })}
                className="w-full px-3 py-2 rounded-lg bg-dark-900 border border-dark-600 text-xs text-dark-100"
              >
                <option value="">General / Default Resume</option>
                {profiles.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium text-dark-300">Interview Type</label>
              <select
                value={config.interviewType}
                onChange={(e) =>
                  setConfig({ ...config, interviewType: e.target.value as PracticeInterviewType })
                }
                className="w-full px-3 py-2 rounded-lg bg-dark-900 border border-dark-600 text-xs text-dark-100"
              >
                <option value="mixed">Mixed</option>
                <option value="behavioral">Behavioral (STAR)</option>
                <option value="system-design">System Design</option>
                <option value="coding">Coding / DSA</option>
              </select>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium text-dark-300">Difficulty</label>
              <select
                value={config.difficulty}
                onChange={(e) =>
                  setConfig({ ...config, difficulty: e.target.value as PracticeDifficulty })
                }
                className="w-full px-3 py-2 rounded-lg bg-dark-900 border border-dark-600 text-xs text-dark-100"
              >
                <option value="junior">Junior</option>
                <option value="mid">Mid-level</option>
                <option value="senior">Senior</option>
                <option value="staff">Staff / Principal</option>
              </select>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium text-dark-300">Questions</label>
              <select
                value={config.questionCount}
                onChange={(e) => setConfig({ ...config, questionCount: Number(e.target.value) })}
                className="w-full px-3 py-2 rounded-lg bg-dark-900 border border-dark-600 text-xs text-dark-100"
              >
                {[3, 4, 5, 6, 8].map((n) => (
                  <option key={n} value={n}>
                    {n} Questions
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium text-dark-300">Coding Language</label>
              <select
                value={config.codingLanguage}
                onChange={(e) =>
                  setConfig({ ...config, codingLanguage: e.target.value as CodingLanguage })
                }
                className="w-full px-3 py-2 rounded-lg bg-dark-900 border border-dark-600 text-xs text-dark-100"
              >
                <option value="cpp">C++</option>
                <option value="python">Python</option>
                <option value="java">Java</option>
              </select>
            </div>

            <label className="flex items-center gap-2 text-xs text-dark-200 pt-5 cursor-pointer">
              <input
                type="checkbox"
                checked={config.useTts}
                onChange={(e) => setConfig({ ...config, useTts: e.target.checked })}
              />
              <span>Read questions aloud (local TTS)</span>
            </label>
          </div>

          <button
            onClick={handleStart}
            disabled={busy}
            className="flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-medium text-white disabled:opacity-50"
          >
            {busy ? <Loader2 size={14} className="animate-spin" /> : <Play size={14} />}
            <span>{busy ? 'Generating Questions...' : 'Start Mock Interview'}</span>
          </button>
        </div>
      )}

      {/* Active turn runner */}
      {session && currentTurn && (
        <div className="space-y-4">
          <div className="p-5 rounded-xl border border-blue-500/30 bg-dark-800/60 space-y-3">
            <div className="flex items-center justify-between text-xs text-dark-400">
              <span className="font-semibold text-blue-300">
                Question {session.currentIndex + 1} of {session.turns.length} · {currentTurn.category}
              </span>
              <button
                onClick={() => speak(currentTurn.question)}
                className="flex items-center gap-1 px-2 py-1 rounded bg-dark-900 border border-dark-700 hover:bg-dark-700 text-dark-200"
              >
                <Volume2 size={12} /> Speak
              </button>
            </div>
            <p className="text-sm font-medium text-dark-100 leading-relaxed">
              {currentTurn.question}
            </p>
          </div>

          {!currentTurn.feedback ? (
            <div className="space-y-3">
              <textarea
                value={answerDraft}
                onChange={(e) => setAnswerDraft(e.target.value)}
                rows={7}
                placeholder="Type your spoken response or solution here..."
                className="w-full p-3 rounded-xl bg-dark-900 border border-dark-700 text-sm text-dark-100 custom-scrollbar focus:outline-none focus:border-blue-500"
              />
              <div className="flex justify-between">
                <button
                  onClick={handleAbandon}
                  className="px-3 py-1.5 rounded-lg border border-dark-700 text-xs text-dark-400 hover:text-red-400"
                >
                  End Session
                </button>
                <button
                  onClick={handleSubmit}
                  disabled={busy || !answerDraft.trim()}
                  className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-medium text-white disabled:opacity-50"
                >
                  {busy ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
                  <span>{busy ? 'Evaluating...' : 'Submit for Feedback'}</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="p-5 rounded-xl border border-emerald-500/30 bg-emerald-950/20 space-y-4">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-sm font-semibold text-emerald-300">
                  <CheckCircle size={15} /> Score: {currentTurn.score}/10
                </span>
                <button
                  onClick={handleAdvance}
                  disabled={busy}
                  className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-medium text-white disabled:opacity-50"
                >
                  {busy
                    ? 'Finishing...'
                    : session.currentIndex + 1 < session.turns.length
                      ? 'Next Question →'
                      : 'Finish & Generate Report'}
                </button>
              </div>
              <p className="text-xs text-dark-200 leading-relaxed">{currentTurn.feedback}</p>
              {currentTurn.suggestedAnswer && (
                <div className="p-3.5 rounded-lg bg-dark-900/70 border border-dark-700 space-y-1.5">
                  <div className="text-[11px] font-semibold text-blue-300 uppercase">
                    Suggested Strong Answer
                  </div>
                  <MarkdownRenderer content={currentTurn.suggestedAnswer} />
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Completed debrief report */}
      {session && session.status === 'completed' && session.report && (
        <div className="p-6 rounded-xl border border-emerald-500/30 bg-dark-800/60 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Award size={20} className="text-amber-400" />
              <h3 className="text-base font-semibold text-dark-100">
                Interview Debrief — {session.report.overallScore}/10
              </h3>
            </div>
            <button
              onClick={() => setSession(null)}
              className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-medium text-white"
            >
              New Practice
            </button>
          </div>
          <p className="text-xs text-dark-200 leading-relaxed">{session.report.summary}</p>
          <div className="flex gap-4 text-[11px] text-dark-400">
            <span>Avg words/answer: <strong className="text-dark-200">{session.report.avgWordsPerAnswer}</strong></span>
            <span>Filler words detected: <strong className="text-dark-200">{session.report.fillerWordCount}</strong></span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <div className="p-3.5 rounded-lg bg-emerald-950/30 border border-emerald-500/20 space-y-1.5">
              <div className="font-semibold text-emerald-300">Strengths</div>
              <ul className="list-disc list-inside space-y-1 text-dark-200">
                {session.report.strengths.map((s, i) => (
                  <li key={i}>{s}</li>
                ))}
              </ul>
            </div>
            <div className="p-3.5 rounded-lg bg-amber-950/30 border border-amber-500/20 space-y-1.5">
              <div className="font-semibold text-amber-300">Areas to Improve</div>
              <ul className="list-disc list-inside space-y-1 text-dark-200">
                {session.report.improvements.map((s, i) => (
                  <li key={i}>{s}</li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      )}

      {/* Past completed practice sessions */}
      {!session && completed.length > 0 && (
        <div className="space-y-2.5">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-dark-400">
            Past Practice Runs ({completed.length})
          </h3>
          <div className="divide-y divide-dark-800 rounded-xl border border-dark-700 bg-dark-800/30">
            {completed.slice(0, 10).map((run) => (
              <div
                key={run.id}
                className="px-4 py-3 flex items-center justify-between text-xs"
              >
                <div>
                  <span className="font-medium text-dark-200 capitalize">
                    {run.config.difficulty} {run.config.interviewType}
                  </span>
                  <span className="ml-2 text-dark-500">
                    {new Date(run.completedAt || run.startedAt).toLocaleString()}
                  </span>
                </div>
                <div className="flex items-center gap-3">
                  <span className="font-mono text-emerald-300">
                    {run.report?.overallScore ?? '—'}/10
                  </span>
                  <button
                    onClick={() => setSession(run)}
                    className="text-blue-400 hover:underline"
                  >
                    View Report
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
