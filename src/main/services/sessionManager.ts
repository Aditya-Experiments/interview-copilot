import { randomUUID } from 'crypto'
import { app, dialog } from 'electron'
import * as fs from 'fs'
import * as path from 'path'
import { AnswerEntry, SessionRecord, SessionSummary, TranscriptEntry } from '../../shared/types'

export class SessionManager {
  private sessionsDir: string
  private activeSession: SessionRecord | null = null

  constructor(customDir?: string) {
    this.sessionsDir = customDir || path.join(app.getPath('userData'), 'sessions')
    if (!fs.existsSync(this.sessionsDir)) {
      fs.mkdirSync(this.sessionsDir, { recursive: true })
    }
  }

  private getSessionPath(id: string): string {
    const safeId = id.replace(/[^a-zA-Z0-9_-]/g, '')
    return path.join(this.sessionsDir, `${safeId}.json`)
  }

  startSession(meta: {
    title?: string
    profileId?: string
    profileName?: string
    mode?: 'live' | 'practice'
  }): SessionRecord {
    const now = Date.now()
    const record: SessionRecord = {
      id: randomUUID(),
      title:
        meta.title?.trim() ||
        `Interview — ${new Date(now).toLocaleDateString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}`,
      profileId: meta.profileId,
      profileName: meta.profileName,
      startedAt: now,
      durationMs: 0,
      questionCount: 0,
      transcriptCount: 0,
      mode: meta.mode || 'live',
      transcripts: [],
      answers: []
    }
    this.activeSession = record
    this.saveRecord(record)
    return record
  }

  getActiveSession(): SessionRecord | null {
    return this.activeSession
  }

  addTranscript(entry: TranscriptEntry): void {
    if (!this.activeSession) {
      this.startSession({ mode: 'live' })
    }
    if (!this.activeSession) return
    this.activeSession.transcripts.push(entry)
    this.activeSession.transcriptCount = this.activeSession.transcripts.length
    this.activeSession.durationMs = Date.now() - this.activeSession.startedAt
    this.saveRecord(this.activeSession)
  }

  addAnswer(entry: AnswerEntry): void {
    if (!this.activeSession) {
      this.startSession({ mode: 'live' })
    }
    if (!this.activeSession) return
    this.activeSession.answers.push(entry)
    this.activeSession.questionCount = this.activeSession.answers.length
    this.activeSession.durationMs = Date.now() - this.activeSession.startedAt
    const latencies = this.activeSession.answers
      .map((a) => a.latencyMs)
      .filter((v): v is number => typeof v === 'number' && v > 0)
    if (latencies.length > 0) {
      this.activeSession.avgLatencyMs = Math.round(
        latencies.reduce((a, b) => a + b, 0) / latencies.length
      )
    }
    this.saveRecord(this.activeSession)
  }

  endSession(): SessionRecord | null {
    if (!this.activeSession) return null
    this.activeSession.endedAt = Date.now()
    this.activeSession.durationMs = this.activeSession.endedAt - this.activeSession.startedAt
    const finished = this.activeSession
    this.saveRecord(finished)
    this.activeSession = null
    return finished
  }

  private saveRecord(record: SessionRecord): void {
    try {
      fs.writeFileSync(this.getSessionPath(record.id), JSON.stringify(record, null, 2))
    } catch (err) {
      console.error('[SessionManager] Failed saving session:', err)
    }
  }

  listSessions(): SessionSummary[] {
    try {
      const files = fs.readdirSync(this.sessionsDir).filter((f) => f.endsWith('.json'))
      const summaries: SessionSummary[] = []
      for (const file of files) {
        try {
          const raw = fs.readFileSync(path.join(this.sessionsDir, file), 'utf-8')
          const rec = JSON.parse(raw) as SessionRecord
          summaries.push({
            id: rec.id,
            title: rec.title,
            profileId: rec.profileId,
            profileName: rec.profileName,
            startedAt: rec.startedAt,
            endedAt: rec.endedAt,
            durationMs: rec.durationMs || 0,
            questionCount: rec.answers?.length || rec.questionCount || 0,
            transcriptCount: rec.transcripts?.length || rec.transcriptCount || 0,
            mode: rec.mode || 'live'
          })
        } catch {
          // skip corrupt file
        }
      }
      return summaries.sort((a, b) => b.startedAt - a.startedAt)
    } catch {
      return []
    }
  }

  getSession(id: string): SessionRecord | null {
    try {
      const filePath = this.getSessionPath(id)
      if (!fs.existsSync(filePath)) return null
      return JSON.parse(fs.readFileSync(filePath, 'utf-8')) as SessionRecord
    } catch {
      return null
    }
  }

  deleteSession(id: string): boolean {
    try {
      const filePath = this.getSessionPath(id)
      if (fs.existsSync(filePath)) {
        fs.unlinkSync(filePath)
        if (this.activeSession?.id === id) {
          this.activeSession = null
        }
        return true
      }
    } catch {
      // ignore
    }
    return false
  }

  static toMarkdown(session: SessionRecord): string {
    const lines: string[] = [
      `# ${session.title}`,
      '',
      `- **Date:** ${new Date(session.startedAt).toLocaleString()}`,
      `- **Mode:** ${session.mode}`,
      `- **Duration:** ${Math.round((session.durationMs || 0) / 1000)}s`,
      `- **Questions:** ${session.answers.length}`
    ]
    if (session.profileName) {
      lines.push(`- **Profile:** ${session.profileName}`)
    }
    if (session.avgLatencyMs) {
      lines.push(`- **Avg Latency:** ${session.avgLatencyMs}ms`)
    }
    lines.push('', '## Q&A Summary', '')

    session.answers.forEach((a, idx) => {
      lines.push(`### ${idx + 1}. ${a.question}`)
      lines.push(
        `*Category:* \`${a.category || 'conceptual'}\` · *Source:* \`${a.source || 'audio'}\`${a.latencyMs ? ` · *Latency:* ${a.latencyMs}ms` : ''}`
      )
      lines.push('', a.answer, '')
    })

    if (session.transcripts.length > 0) {
      lines.push('## Transcript Timeline', '')
      for (const t of session.transcripts) {
        const speaker = t.speaker === 'candidate' ? 'Candidate' : 'Interviewer'
        const time = new Date(t.timestamp).toLocaleTimeString()
        lines.push(`- **[${time}] ${speaker}:** ${t.text}`)
      }
    }

    return lines.join('\n')
  }

  async exportSession(
    id: string,
    format: 'markdown' | 'json'
  ): Promise<{ success: boolean; filePath?: string; canceled?: boolean; error?: string }> {
    const session = this.getSession(id)
    if (!session) return { success: false, error: 'Session not found' }

    const ext = format === 'markdown' ? 'md' : 'json'
    const slug = session.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40)
    const { canceled, filePath } = await dialog.showSaveDialog({
      title: `Export Session as ${format.toUpperCase()}`,
      defaultPath: path.join(app.getPath('downloads'), `${slug || 'session'}.${ext}`),
      filters: [{ name: format.toUpperCase(), extensions: [ext] }]
    })

    if (canceled || !filePath) return { success: false, canceled: true }

    try {
      const content =
        format === 'markdown'
          ? SessionManager.toMarkdown(session)
          : JSON.stringify(session, null, 2)
      fs.writeFileSync(filePath, content, 'utf-8')
      return { success: true, filePath }
    } catch (err) {
      return { success: false, error: err instanceof Error ? err.message : 'Export failed' }
    }
  }
}
