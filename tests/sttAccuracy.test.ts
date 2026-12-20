import { describe, expect, it } from 'vitest'
import {
  buildDeepgramOptions,
  sanitizeDeepgramKeyterms
} from '../src/main/services/deepgramService'

describe('Deepgram Nova-3 accuracy helpers', () => {
  it('sanitizes keyterms by stripping weights, deduplicating, filtering length, and capping at 40', () => {
    const raw = [
      'Kubernetes:2.5',
      'kubernetes',
      'a',
      'gRPC:1.2',
      'PostgreSQL',
      'x'.repeat(45),
      ...Array.from({ length: 45 }, (_, i) => `Term${i}`)
    ]
    const result = sanitizeDeepgramKeyterms(raw)
    expect(result).toContain('Kubernetes')
    expect(result).toContain('gRPC')
    expect(result).toContain('PostgreSQL')
    expect(result.some((t) => t.includes(':'))).toBe(false)
    expect(result.some((t) => t === 'a')).toBe(false)
    expect(result.some((t) => t.length > 40)).toBe(false)
    expect(result.filter((t) => t.toLowerCase() === 'kubernetes')).toHaveLength(1)
    expect(result).toHaveLength(40)
  })

  it('defaults to nova-3 and passes keyterm only on nova-3', () => {
    const nova3Opts = buildDeepgramOptions({
      apiKey: 'dg_test',
      keyterms: ['Kubernetes:3', 'FastAPI']
    })
    expect(nova3Opts.model).toBe('nova-3')
    expect(nova3Opts.keyterm).toEqual(['Kubernetes', 'FastAPI'])
    expect(nova3Opts.keywords).toBeUndefined()

    const nova2Opts = buildDeepgramOptions({
      apiKey: 'dg_test',
      model: 'nova-2',
      keyterms: ['Kubernetes', 'FastAPI']
    })
    expect(nova2Opts.model).toBe('nova-2')
    expect(nova2Opts.keyterm).toBeUndefined()
    expect(nova2Opts.keywords).toBeUndefined()
  })
})
