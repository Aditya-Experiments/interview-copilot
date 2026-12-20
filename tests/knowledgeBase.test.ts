import { describe, expect, it, vi } from 'vitest'
import * as fs from 'fs'
import * as os from 'os'
import * as path from 'path'

vi.mock('electron', () => ({
  app: { getPath: () => os.tmpdir() },
  dialog: { showOpenDialog: vi.fn() }
}))

import {
  chunkText,
  extractKeytermsFromText,
  LocalKnowledgeBase
} from '../src/main/services/knowledgeBase'

describe('LocalKnowledgeBase', () => {
  it('chunks text with overlap cleanly', () => {
    const words = Array.from({ length: 120 }, (_, i) => `word${i}`).join(' ')
    const chunks = chunkText(
      words,
      { profileId: 'p1', documentId: 'd1', documentTitle: 'Doc', kind: 'project_note' },
      50,
      10
    )
    expect(chunks.length).toBeGreaterThanOrEqual(3)
    expect(chunks[1].content).toContain('word40')
  })

  it('indexes and retrieves relevant project notes via local BM25', () => {
    const tmp = path.join(os.tmpdir(), `ic-kb-${Date.now()}.json`)
    try {
      const kb = new LocalKnowledgeBase(tmp)
      const profile = kb.createProfile({
        name: 'Backend SWE',
        company: 'Acme',
        role: 'Senior Engineer',
        resumeText: 'Built payment ledger in Go with PostgreSQL idempotency keys.'
      })
      kb.addDocument({
        profileId: profile.id,
        title: 'Redis Caching Outage',
        kind: 'project_note',
        rawText:
          'Mitigated a Redis thundering herd outage using request coalescing, jittered TTLs, and circuit breakers.'
      })
      kb.addDocument({
        profileId: profile.id,
        title: 'Kafka Migration',
        kind: 'project_note',
        rawText:
          'Migrated batch cron pipelines to Kafka event streams reducing lag from 40 minutes to 3 seconds.'
      })

      const results = kb.search(profile.id, 'Redis outage circuit breaker', 2)
      expect(results.length).toBeGreaterThan(0)
      expect(results[0].chunk.documentTitle).toBe('Redis Caching Outage')

      const snippet = kb.buildContextSnippet(profile.id, 'Redis outage')
      expect(snippet).toContain('Senior Engineer at Acme')
      expect(snippet).toContain('Redis Caching Outage')

      const keyterms = kb.getSttKeyterms(profile.id, 'GraphQL, Temporal:2.0')
      expect(keyterms[0]).toBe('GraphQL')
      expect(keyterms[1]).toBe('Temporal')
      expect(keyterms).toContain('Acme')
      expect(keyterms).toContain('PostgreSQL')
      expect(keyterms.some((t) => t.includes(':'))).toBe(false)
    } finally {
      if (fs.existsSync(tmp)) fs.unlinkSync(tmp)
    }
  })

  it('extracts technical vocabulary including acronyms, camelCase, dotted, and symbol terms', () => {
    const terms = extractKeytermsFromText(
      'We migrated from .NET and C++ to FastAPI, PostgreSQL, Node.js, gRPC, and K8s.'
    )
    expect(terms).toContain('.NET')
    expect(terms).toContain('C++')
    expect(terms).toContain('FastAPI')
    expect(terms).toContain('PostgreSQL')
    expect(terms).toContain('Node.js')
    expect(terms).toContain('gRPC')
    expect(terms).toContain('K8s')
  })
})
