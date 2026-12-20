import { randomUUID } from 'crypto'
import { app, dialog } from 'electron'
import * as fs from 'fs'
import * as mammoth from 'mammoth'
import * as path from 'path'
import {
  DocumentKind,
  KnowledgeChunk,
  KnowledgeDocument,
  KnowledgeProfile,
  KnowledgeSearchResult
} from '../../shared/types'

// CommonJS modules loaded safely under electron-vite bundling
// Use pdf-parse/lib/pdf-parse.js directly to avoid its !module.parent test-PDF read bug in bundlers
// eslint-disable-next-line @typescript-eslint/no-require-imports
const pdfParse = require('pdf-parse/lib/pdf-parse.js') as (
  dataBuffer: Buffer
) => Promise<{ text: string }>
// eslint-disable-next-line @typescript-eslint/no-require-imports
const winkBM25 = require('wink-bm25-text-search')
// eslint-disable-next-line @typescript-eslint/no-require-imports
const nlp = require('wink-nlp-utils')

interface KbStoreData {
  profiles: KnowledgeProfile[]
  documents: KnowledgeDocument[]
  chunks: KnowledgeChunk[]
}

const DEFAULT_CHUNK_WORDS = 450
const DEFAULT_OVERLAP_WORDS = 50
const MAX_IMPORT_BYTES = 15 * 1024 * 1024

export function chunkText(
  text: string,
  meta: { profileId: string; documentId: string; documentTitle: string; kind: DocumentKind },
  chunkWords = DEFAULT_CHUNK_WORDS,
  overlapWords = DEFAULT_OVERLAP_WORDS
): KnowledgeChunk[] {
  const cleaned = text.replace(/\s+/g, ' ').trim()
  if (!cleaned) return []

  const words = cleaned.split(' ')
  const results: KnowledgeChunk[] = []
  const step = Math.max(1, chunkWords - overlapWords)

  for (let i = 0; i < words.length; i += step) {
    const slice = words.slice(i, i + chunkWords).join(' ').trim()
    if (slice.length > 0) {
      results.push({
        id: `${meta.documentId}_${results.length}`,
        profileId: meta.profileId,
        documentId: meta.documentId,
        documentTitle: meta.documentTitle,
        kind: meta.kind,
        content: slice
      })
    }
    if (i + chunkWords >= words.length) break
  }

  return results
}

const KEYTERM_STOPWORDS = new Set([
  'THE', 'AND', 'FOR', 'WITH', 'FROM', 'THIS', 'THAT', 'WILL', 'HAVE', 'YOUR',
  'YOU', 'ARE', 'WAS', 'WERE', 'NOT', 'BUT', 'ALL', 'CAN', 'HAS', 'HAD', 'OUR',
  'OUT', 'JOB', 'ROLE', 'TEAM', 'WORK', 'DATA', 'CODE', 'API', 'HTTP', 'JSON',
  'REST', 'CSS', 'HTML', 'PDF', 'TXT', 'DOC', 'EXPERIENCE', 'SENIOR', 'ENGINEER',
  'SOFTWARE', 'DEVELOPER', 'PROJECT', 'SYSTEM', 'DESIGN', 'INTERVIEW', 'RESUME'
])

/**
 * Extracts high-signal technical vocabulary (acronyms, camelCase, PascalCase, hyphenated stack terms)
 * for Whisper prompt hints and Deepgram Nova-3 keyterm prompting.
 * Plain terms only (strips ':' weights required by Nova-3).
 */
export function extractKeytermsFromText(text: string, limit = 30): string[] {
  if (!text) return []
  const seen = new Map<string, string>()
  const add = (raw: string): void => {
    const cleaned = raw.replace(/[:;,()[\]{}"'<>]+/g, '').trim()
    if (cleaned.length < 2 || cleaned.length > 36) return
    const upper = cleaned.toUpperCase()
    if (KEYTERM_STOPWORDS.has(upper)) return
    if (/^\d+$/.test(cleaned)) return
    if (!seen.has(upper)) seen.set(upper, cleaned)
  }

  // Match camelCase / PascalCase / acronyms / dotted & symbol tech names (e.g., PostgreSQL, FastAPI, Node.js, C++, C#, .NET, gRPC)
  const techPattern =
    /(?:^|[\s,;/()[\]{}])([A-Za-z]*[a-z][A-Z][A-Za-z0-9]*|[A-Z]{2,8}|[A-Za-z]+\.[JjTt][Ss]|C\+\+|C#|\.NET|K8s)(?=$|[\s,.;:!?/()[\]{}])/g
  for (const m of text.matchAll(techPattern)) {
    if (m[1]) add(m[1])
    if (seen.size >= limit) break
  }
  return Array.from(seen.values()).slice(0, limit)
}

// Standard wink-nlp-utils prep pipeline: lowerCase -> tokenize0 -> removeWords -> stem
const bm25PrepTasks = [
  nlp.string.lowerCase,
  nlp.string.tokenize0,
  nlp.tokens.removeWords,
  nlp.tokens.stem
]

export class LocalKnowledgeBase {
  private storePath: string
  private data: KbStoreData = { profiles: [], documents: [], chunks: [] }
  private indexes = new Map<string, { engine: any; chunks: KnowledgeChunk[] }>()

  constructor(customPath?: string) {
    if (customPath) {
      this.storePath = customPath
    } else {
      const kbDir = path.join(app.getPath('userData'), 'kb')
      if (!fs.existsSync(kbDir)) {
        fs.mkdirSync(kbDir, { recursive: true })
      }
      this.storePath = path.join(kbDir, 'store.json')
    }
    this.load()
  }

  private load(): void {
    try {
      if (fs.existsSync(this.storePath)) {
        const raw = fs.readFileSync(this.storePath, 'utf-8')
        const parsed = JSON.parse(raw) as Partial<KbStoreData>
        this.data = {
          profiles: Array.isArray(parsed.profiles) ? parsed.profiles : [],
          documents: Array.isArray(parsed.documents) ? parsed.documents : [],
          chunks: Array.isArray(parsed.chunks) ? parsed.chunks : []
        }
      }
    } catch (err) {
      console.error('[KnowledgeBase] Failed to load KB store:', err)
      this.data = { profiles: [], documents: [], chunks: [] }
    }
    this.indexes.clear()
  }

  private save(): void {
    try {
      const dir = path.dirname(this.storePath)
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true })
      }
      fs.writeFileSync(this.storePath, JSON.stringify(this.data, null, 2))
    } catch (err) {
      console.error('[KnowledgeBase] Failed to save KB store:', err)
    }
  }

  private invalidateIndex(profileId: string): void {
    this.indexes.delete(profileId)
  }

  private getProfileIndex(profileId: string): { engine: any; chunks: KnowledgeChunk[] } | null {
    const cached = this.indexes.get(profileId)
    if (cached) return cached

    const profileChunks = this.data.chunks.filter((c) => c.profileId === profileId)
    if (profileChunks.length === 0) return null

    const engine = winkBM25()
    engine.defineConfig({ fldWeights: { title: 2, content: 1 } })
    engine.definePrepTasks(bm25PrepTasks)

    profileChunks.forEach((chunk, idx) => {
      engine.addDoc({ title: chunk.documentTitle, content: chunk.content }, idx)
    })

    // wink-bm25 requires at least 3 docs for full IDF; handle small corpora gracefully
    if (profileChunks.length < 3) {
      for (let pad = profileChunks.length; pad < 3; pad++) {
        engine.addDoc({ title: '', content: '' }, pad)
      }
    }

    engine.consolidate()
    const entry = { engine, chunks: profileChunks }
    this.indexes.set(profileId, entry)
    return entry
  }

  // ─── Profiles ───

  listProfiles(): KnowledgeProfile[] {
    return [...this.data.profiles].sort((a, b) => b.updatedAt - a.updatedAt)
  }

  getProfile(id: string): KnowledgeProfile | undefined {
    return this.data.profiles.find((p) => p.id === id)
  }

  createProfile(input: {
    name: string
    company?: string
    role?: string
    jobDescription?: string
    resumeText?: string
  }): KnowledgeProfile {
    const now = Date.now()
    const profile: KnowledgeProfile = {
      id: randomUUID(),
      name: input.name.trim() || 'Untitled Profile',
      company: (input.company || '').trim(),
      role: (input.role || '').trim(),
      jobDescription: input.jobDescription || '',
      resumeText: input.resumeText || '',
      createdAt: now,
      updatedAt: now,
      documentIds: []
    }
    this.data.profiles.push(profile)
    this.syncInlineProfileChunks(profile)
    this.save()
    return profile
  }

  updateProfile(
    id: string,
    updates: Partial<Pick<KnowledgeProfile, 'name' | 'company' | 'role' | 'jobDescription' | 'resumeText'>>
  ): KnowledgeProfile | null {
    const profile = this.data.profiles.find((p) => p.id === id)
    if (!profile) return null
    if (updates.name !== undefined) profile.name = updates.name.trim() || profile.name
    if (updates.company !== undefined) profile.company = updates.company.trim()
    if (updates.role !== undefined) profile.role = updates.role.trim()
    if (updates.jobDescription !== undefined) profile.jobDescription = updates.jobDescription
    if (updates.resumeText !== undefined) profile.resumeText = updates.resumeText
    profile.updatedAt = Date.now()
    this.syncInlineProfileChunks(profile)
    this.save()
    return profile
  }

  deleteProfile(id: string): boolean {
    const before = this.data.profiles.length
    this.data.profiles = this.data.profiles.filter((p) => p.id !== id)
    if (this.data.profiles.length === before) return false
    this.data.documents = this.data.documents.filter((d) => d.profileId !== id)
    this.data.chunks = this.data.chunks.filter((c) => c.profileId !== id)
    this.invalidateIndex(id)
    this.save()
    return true
  }

  private syncInlineProfileChunks(profile: KnowledgeProfile): void {
    // Keep synthetic chunks for inline resumeText & jobDescription
    const resumeDocId = `__inline_resume_${profile.id}`
    const jdDocId = `__inline_jd_${profile.id}`
    this.data.chunks = this.data.chunks.filter(
      (c) => c.documentId !== resumeDocId && c.documentId !== jdDocId
    )
    if (profile.resumeText.trim()) {
      this.data.chunks.push(
        ...chunkText(profile.resumeText, {
          profileId: profile.id,
          documentId: resumeDocId,
          documentTitle: `${profile.name} Resume`,
          kind: 'resume'
        })
      )
    }
    if (profile.jobDescription.trim()) {
      this.data.chunks.push(
        ...chunkText(profile.jobDescription, {
          profileId: profile.id,
          documentId: jdDocId,
          documentTitle: `${profile.company || profile.name} Job Description`,
          kind: 'job_description'
        })
      )
    }
    this.invalidateIndex(profile.id)
  }

  // ─── Documents ───

  listDocuments(profileId?: string): KnowledgeDocument[] {
    const docs = profileId
      ? this.data.documents.filter((d) => d.profileId === profileId)
      : this.data.documents
    return [...docs].sort((a, b) => b.updatedAt - a.updatedAt)
  }

  async parseFile(filePath: string): Promise<{ text: string; sizeBytes: number; fileName: string }> {
    const stat = fs.statSync(filePath)
    if (stat.size > MAX_IMPORT_BYTES) {
      throw new Error(`File exceeds 15 MB limit (${Math.round(stat.size / 1024 / 1024)} MB).`)
    }
    const ext = path.extname(filePath).toLowerCase()
    const buffer = fs.readFileSync(filePath)
    let text = ''

    if (ext === '.pdf') {
      const parsed = await pdfParse(buffer)
      text = parsed.text || ''
    } else if (ext === '.docx') {
      const result = await mammoth.extractRawText({ buffer })
      text = result.value || ''
    } else if (ext === '.txt' || ext === '.md' || ext === '.json') {
      text = buffer.toString('utf-8')
    } else {
      throw new Error(`Unsupported file type: ${ext}. Supported: .pdf, .docx, .txt, .md`)
    }

    return { text, sizeBytes: stat.size, fileName: path.basename(filePath) }
  }

  async pickAndImportDocuments(
    profileId: string,
    kind: DocumentKind
  ): Promise<{ success: boolean; documents: KnowledgeDocument[]; error?: string }> {
    const profile = this.getProfile(profileId)
    if (!profile) {
      return { success: false, documents: [], error: 'Profile not found' }
    }

    const { canceled, filePaths } = await dialog.showOpenDialog({
      title: 'Import Knowledge Base Documents',
      properties: ['openFile', 'multiSelections'],
      filters: [{ name: 'Documents', extensions: ['pdf', 'docx', 'txt', 'md'] }]
    })

    if (canceled || filePaths.length === 0) {
      return { success: true, documents: [] }
    }

    const imported: KnowledgeDocument[] = []
    for (const filePath of filePaths) {
      try {
        const parsed = await this.parseFile(filePath)
        const doc = this.addDocument({
          profileId,
          title: path.basename(filePath, path.extname(filePath)),
          kind,
          fileName: parsed.fileName,
          rawText: parsed.text,
          sizeBytes: parsed.sizeBytes
        })
        imported.push(doc)
      } catch (err) {
        console.error('[KnowledgeBase] Failed importing', filePath, err)
      }
    }

    return { success: true, documents: imported }
  }

  addDocument(input: {
    profileId: string
    title: string
    kind: DocumentKind
    fileName?: string
    rawText: string
    sizeBytes?: number
  }): KnowledgeDocument {
    const profile = this.data.profiles.find((p) => p.id === input.profileId)
    if (!profile) {
      throw new Error('Target profile not found')
    }

    const now = Date.now()
    const id = randomUUID()
    const title = input.title.trim() || 'Untitled Note'
    const chunks = chunkText(input.rawText, {
      profileId: input.profileId,
      documentId: id,
      documentTitle: title,
      kind: input.kind
    })

    const doc: KnowledgeDocument = {
      id,
      profileId: input.profileId,
      title,
      kind: input.kind,
      fileName: input.fileName || `${title}.txt`,
      rawText: input.rawText,
      chunkCount: chunks.length,
      sizeBytes: input.sizeBytes ?? Buffer.byteLength(input.rawText, 'utf-8'),
      createdAt: now,
      updatedAt: now
    }

    this.data.documents.push(doc)
    this.data.chunks.push(...chunks)
    profile.documentIds.push(id)
    profile.updatedAt = now
    this.invalidateIndex(input.profileId)
    this.save()
    return doc
  }

  deleteDocument(id: string): boolean {
    const doc = this.data.documents.find((d) => d.id === id)
    if (!doc) return false
    this.data.documents = this.data.documents.filter((d) => d.id !== id)
    this.data.chunks = this.data.chunks.filter((c) => c.documentId !== id)
    const profile = this.data.profiles.find((p) => p.id === doc.profileId)
    if (profile) {
      profile.documentIds = profile.documentIds.filter((docId) => docId !== id)
      profile.updatedAt = Date.now()
    }
    this.invalidateIndex(doc.profileId)
    this.save()
    return true
  }

  // ─── Retrieval ───

  search(profileId: string, query: string, limit = 4): KnowledgeSearchResult[] {
    if (!profileId || !query.trim()) return []
    const entry = this.getProfileIndex(profileId)
    if (!entry) return []

    try {
      const results = entry.engine.search(query, limit) as Array<[number, number]>
      return results
        .map(([idx, score]) => ({
          chunk: entry.chunks[idx],
          score
        }))
        .filter((r) => Boolean(r.chunk) && r.score > 0)
    } catch {
      // Fallback simple term overlap if BM25 throws on edge input
      const terms = query
        .toLowerCase()
        .split(/\W+/)
        .filter((t) => t.length > 2)
      return entry.chunks
        .map((chunk) => {
          const lower = chunk.content.toLowerCase()
          const hits = terms.reduce((acc, term) => acc + (lower.includes(term) ? 1 : 0), 0)
          return { chunk, score: hits }
        })
        .filter((r) => r.score > 0)
        .sort((a, b) => b.score - a.score)
        .slice(0, limit)
    }
  }

  buildContextSnippet(profileId: string, query: string, fallbackResume = ''): string {
    if (!profileId) return fallbackResume.trim()
    const profile = this.getProfile(profileId)
    if (!profile) return fallbackResume.trim()

    const parts: string[] = []
    if (profile.company || profile.role) {
      parts.push(`Target Role: ${profile.role || 'Engineer'}${profile.company ? ` at ${profile.company}` : ''}`)
    }

    const baseResume = profile.resumeText.trim() || fallbackResume.trim()
    if (baseResume) {
      parts.push(`Resume Summary:\n${baseResume.slice(0, 1800)}`)
    }

    const hits = this.search(profileId, query, 4)
    const relevant = hits.filter((h) => h.chunk.kind !== 'resume' || !baseResume)
    if (relevant.length > 0) {
      const snippetText = relevant
        .map((h) => `[${h.chunk.kind.toUpperCase()} — ${h.chunk.documentTitle}]\n${h.chunk.content.slice(0, 600)}`)
        .join('\n\n')
      parts.push(`Relevant Knowledge Base Context:\n${snippetText}`)
    } else if (profile.jobDescription.trim()) {
      parts.push(`Job Description Highlights:\n${profile.jobDescription.trim().slice(0, 800)}`)
    }

    return parts.join('\n\n').slice(0, 4500)
  }

  /**
   * Builds deduplicated STT vocabulary keyterms from the active profile, extra user input, and fallback resume.
   */
  getSttKeyterms(profileId?: string, extraCsv = '', fallbackResume = '', limit = 40): string[] {
    const out = new Map<string, string>()
    const push = (term: string): void => {
      const cleaned = term.replace(/:.*$/, '').replace(/[;,()[\]{}"'<>]+/g, '').trim()
      if (cleaned.length < 2 || cleaned.length > 40) return
      const key = cleaned.toLowerCase()
      if (!out.has(key)) out.set(key, cleaned)
    }

    // User-entered terms always get top priority
    for (const part of (extraCsv || '').split(/[,\n]+/)) {
      push(part)
    }

    if (profileId) {
      const profile = this.getProfile(profileId)
      if (profile) {
        if (profile.company) push(profile.company)
        const docText = this.data.documents
          .filter((d) => d.profileId === profileId)
          .map((d) => d.rawText.slice(0, 4000))
          .join('\n')
        const combined = [profile.role, profile.resumeText, profile.jobDescription, docText].join('\n')
        for (const t of extractKeytermsFromText(combined, limit)) {
          push(t)
          if (out.size >= limit) break
        }
      }
    } else if (fallbackResume) {
      for (const t of extractKeytermsFromText(fallbackResume, limit)) {
        push(t)
        if (out.size >= limit) break
      }
    }

    return Array.from(out.values()).slice(0, limit)
  }
}
