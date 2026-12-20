import { randomUUID } from 'crypto'
import { app } from 'electron'
import * as fs from 'fs'
import * as path from 'path'
import {
  PracticeConfig,
  PracticeFeedbackReport,
  PracticeSession,
  PracticeTurn,
  QuestionCategory
} from '../../shared/types'

const FILLER_REGEX = /\b(um+|uh+|like|basically|actually|you know|sort of|kind of|literally)\b/gi

export function countFillerWords(text: string): number {
  const matches = text.match(FILLER_REGEX)
  return matches ? matches.length : 0
}

export interface LlmRunner {
  complete(systemPrompt: string, userPrompt: string): Promise<string>
}

export class PracticeService {
  private practiceDir: string
  private activePath: string
  private historyPath: string
  private activeSession: PracticeSession | null = null

  constructor(customDir?: string) {
    this.practiceDir = customDir || path.join(app.getPath('userData'), 'practice')
    if (!fs.existsSync(this.practiceDir)) {
      fs.mkdirSync(this.practiceDir, { recursive: true })
    }
    this.activePath = path.join(this.practiceDir, 'checkpoint.json')
    this.historyPath = path.join(this.practiceDir, 'history.json')
    this.activeSession = this.loadCheckpoint()
  }

  private loadCheckpoint(): PracticeSession | null {
    try {
      if (fs.existsSync(this.activePath)) {
        const parsed = JSON.parse(fs.readFileSync(this.activePath, 'utf-8')) as PracticeSession
        if (parsed && parsed.status === 'active') {
          return parsed
        }
      }
    } catch {
      // ignore corrupted checkpoint
    }
    return null
  }

  private saveCheckpoint(): void {
    try {
      if (this.activeSession && this.activeSession.status === 'active') {
        fs.writeFileSync(this.activePath, JSON.stringify(this.activeSession, null, 2))
      } else if (fs.existsSync(this.activePath)) {
        fs.unlinkSync(this.activePath)
      }
    } catch (err) {
      console.error('[PracticeService] Failed saving checkpoint:', err)
    }
  }

  private saveToHistory(session: PracticeSession): void {
    try {
      const list = this.listCompleted()
      const filtered = list.filter((s) => s.id !== session.id)
      filtered.unshift(session)
      fs.writeFileSync(this.historyPath, JSON.stringify(filtered.slice(0, 50), null, 2))
    } catch (err) {
      console.error('[PracticeService] Failed saving practice history:', err)
    }
  }

  listCompleted(): PracticeSession[] {
    try {
      if (fs.existsSync(this.historyPath)) {
        const parsed = JSON.parse(fs.readFileSync(this.historyPath, 'utf-8'))
        return Array.isArray(parsed) ? parsed : []
      }
    } catch {
      // ignore
    }
    return []
  }

  getRecovery(): PracticeSession | null {
    return this.activeSession ? { ...this.activeSession } : null
  }

  abandonRecovery(): void {
    if (this.activeSession) {
      this.activeSession.status = 'abandoned'
      this.activeSession.updatedAt = Date.now()
      this.activeSession = null
    }
    this.saveCheckpoint()
  }

  async start(
    config: PracticeConfig,
    contextSummary: string,
    llm: LlmRunner
  ): Promise<PracticeSession> {
    const count = Math.max(2, Math.min(10, config.questionCount || 5))
    const systemPrompt =
      'You are an experienced technical interviewer. Generate realistic interview questions as strict JSON only.'
    const userPrompt = `Generate ${count} ${config.difficulty}-level ${config.interviewType} interview questions.
${contextSummary ? `Candidate & Role Context:\n${contextSummary}\n` : ''}
Coding language (if coding questions appear): ${config.codingLanguage}.
Respond ONLY with a valid JSON array of objects:
[{"question":"...","category":"behavioral|architecture_project|coding|conceptual"}]`

    let turns: PracticeTurn[] = []
    try {
      const raw = await llm.complete(systemPrompt, userPrompt)
      const cleaned = raw.trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/i, '')
      const parsed = JSON.parse(cleaned) as Array<{ question: string; category?: string }>
      turns = parsed
        .filter((item) => item && typeof item.question === 'string' && item.question.trim())
        .slice(0, count)
        .map((item, idx) => ({
          id: randomUUID(),
          index: idx,
          question: item.question.trim(),
          category: normalizeCategory(item.category),
          userAnswer: ''
        }))
    } catch {
      // Fallback curated questions if LLM JSON fails
      const fallbacks = [
        { q: 'Tell me about a challenging technical problem you owned end-to-end and its outcome.', c: 'behavioral' as const },
        { q: 'How would you design a rate-limited notification service handling traffic spikes?', c: 'architecture_project' as const },
        { q: 'Explain the trade-offs between eventual consistency and strong consistency in distributed systems.', c: 'conceptual' as const },
        { q: 'Given a stream of events, how would you efficiently compute the top K frequent items?', c: 'coding' as const },
        { q: 'Describe a disagreement you had with a teammate about an architecture choice and how you resolved it.', c: 'behavioral' as const }
      ]
      turns = fallbacks.slice(0, count).map((f, idx) => ({
        id: randomUUID(),
        index: idx,
        question: f.q,
        category: f.c,
        userAnswer: ''
      }))
    }

    const now = Date.now()
    const session: PracticeSession = {
      id: randomUUID(),
      config: { ...config, questionCount: turns.length },
      status: 'active',
      currentIndex: 0,
      turns,
      startedAt: now,
      updatedAt: now
    }
    this.activeSession = session
    this.saveCheckpoint()
    return { ...session }
  }

  async submitAnswer(
    userAnswer: string,
    durationMs: number,
    contextSummary: string,
    llm: LlmRunner
  ): Promise<PracticeSession> {
    if (!this.activeSession) {
      throw new Error('No active practice session')
    }

    const turn = this.activeSession.turns[this.activeSession.currentIndex]
    if (!turn) {
      throw new Error('Current practice question not found')
    }

    turn.userAnswer = userAnswer.trim()
    turn.answeredAt = Date.now()
    turn.durationMs = durationMs

    const systemPrompt =
      'You are a strict, constructive interview coach. Evaluate the candidate response and reply ONLY in JSON.'
    const userPrompt = `Question (${turn.category}): ${turn.question}
Candidate Answer: ${turn.userAnswer || '(no answer provided)'}
${contextSummary ? `Role/Resume Context:\n${contextSummary.slice(0, 1200)}\n` : ''}
Respond strictly as JSON:
{"score": 1-10, "feedback": "2-4 concise sentences covering structure, depth, and specifics", "suggestedAnswer": "concise 75-120 word ideal first-person answer"}`

    try {
      const raw = await llm.complete(systemPrompt, userPrompt)
      const cleaned = raw.trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/i, '')
      const parsed = JSON.parse(cleaned) as {
        score?: number
        feedback?: string
        suggestedAnswer?: string
      }
      turn.score = Math.max(1, Math.min(10, Math.round(parsed.score || 5)))
      turn.feedback = parsed.feedback || 'Feedback unavailable.'
      turn.suggestedAnswer = parsed.suggestedAnswer || ''
    } catch {
      turn.score = 6
      turn.feedback =
        'Your response was recorded. Try structuring it clearly with context, concrete technical decisions, and measurable results.'
    }

    this.activeSession.updatedAt = Date.now()
    this.saveCheckpoint()
    return { ...this.activeSession }
  }

  async advance(llm: LlmRunner): Promise<PracticeSession> {
    if (!this.activeSession) {
      throw new Error('No active practice session')
    }

    if (this.activeSession.currentIndex + 1 < this.activeSession.turns.length) {
      this.activeSession.currentIndex += 1
      this.activeSession.updatedAt = Date.now()
      this.saveCheckpoint()
      return { ...this.activeSession }
    }

    return this.finish(llm)
  }

  async finish(llm: LlmRunner): Promise<PracticeSession> {
    if (!this.activeSession) {
      throw new Error('No active practice session')
    }

    const turns = this.activeSession.turns
    const answered = turns.filter((t) => t.userAnswer.trim().length > 0)
    const fillerWordCount = answered.reduce((sum, t) => sum + countFillerWords(t.userAnswer), 0)
    const totalWords = answered.reduce(
      (sum, t) => sum + t.userAnswer.trim().split(/\s+/).filter(Boolean).length,
      0
    )
    const avgWordsPerAnswer = answered.length > 0 ? Math.round(totalWords / answered.length) : 0
    const avgScore =
      turns.length > 0
        ? Math.round(
            (turns.reduce((sum, t) => sum + (t.score || 0), 0) / Math.max(1, answered.length)) * 10
          ) / 10
        : 0

    let report: PracticeFeedbackReport = {
      overallScore: avgScore,
      summary: `Completed ${answered.length}/${turns.length} questions with an average score of ${avgScore}/10.`,
      strengths: ['Completed the mock interview flow with recorded responses.'],
      improvements: [
        fillerWordCount > 5
          ? `Reduce filler words (${fillerWordCount} detected).`
          : 'Add more concrete metrics and trade-off comparisons to your answers.'
      ],
      fillerWordCount,
      avgWordsPerAnswer,
      generatedAt: Date.now()
    }

    try {
      const digest = turns
        .map(
          (t, i) =>
            `Q${i + 1} (${t.category}, score ${t.score ?? 'N/A'}): ${t.question}\nFeedback: ${t.feedback || 'N/A'}`
        )
        .join('\n\n')
      const raw = await llm.complete(
        'You are a senior hiring manager writing a mock interview debrief. Respond ONLY in JSON.',
        `${digest}\n\nRespond strictly as JSON:\n{"summary":"2 sentences","strengths":["...","..."],"improvements":["...","..."]}`
      )
      const cleaned = raw.trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/i, '')
      const parsed = JSON.parse(cleaned) as {
        summary?: string
        strengths?: string[]
        improvements?: string[]
      }
      report = {
        ...report,
        summary: parsed.summary || report.summary,
        strengths: Array.isArray(parsed.strengths) && parsed.strengths.length > 0 ? parsed.strengths : report.strengths,
        improvements:
          Array.isArray(parsed.improvements) && parsed.improvements.length > 0
            ? parsed.improvements
            : report.improvements
      }
    } catch {
      // keep computed report
    }

    this.activeSession.report = report
    this.activeSession.status = 'completed'
    this.activeSession.completedAt = Date.now()
    this.activeSession.updatedAt = Date.now()
    const completed = { ...this.activeSession }
    this.saveToHistory(completed)
    this.activeSession = null
    this.saveCheckpoint()
    return completed
  }
}

function normalizeCategory(raw?: string): QuestionCategory {
  const val = (raw || '').toLowerCase()
  if (val === 'architecture_project' || val === 'behavioral' || val === 'coding' || val === 'conceptual') {
    return val
  }
  return 'conceptual'
}
