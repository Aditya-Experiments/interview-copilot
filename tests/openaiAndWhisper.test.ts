import { describe, expect, it } from 'vitest'
import { parseResponseHeader } from '../src/main/services/openaiService'
import { WhisperService } from '../src/main/services/whisperService'

describe('parseResponseHeader', () => {
  it('preserves square brackets inside coding questions', () => {
    const raw =
      '[QUESTION: Given nums = [1, 2, 3], find pairs summing to target] [TOPIC:NEW] [CATEGORY:coding]\nI would use a hash map.'
    const parsed = parseResponseHeader(raw, 'fallback')
    expect(parsed.isNoQuestion).toBe(false)
    expect(parsed.synthesizedQuestion).toBe('Given nums = [1, 2, 3], find pairs summing to target')
    expect(parsed.isNewTopic).toBe(true)
    expect(parsed.category).toBe('coding')
    expect(parsed.body).toBe('I would use a hash map.')
  })

  it('detects [NO_QUESTION] acknowledgments', () => {
    const parsed = parseResponseHeader('[NO_QUESTION]', 'fallback')
    expect(parsed.isNoQuestion).toBe(true)
    expect(parsed.body).toBe('')
  })
})

describe('WhisperService guards', () => {
  it('returns false without NaN on empty PCM buffers', () => {
    const svc = new WhisperService({ apiKey: 'gsk_test' })
    expect(svc.hasAudio(Buffer.alloc(0))).toBe(false)
    expect(svc.hasAudio(Buffer.alloc(1))).toBe(false)
  })

  it('keeps non-Latin words when language is auto, filters filler/music tags', () => {
    const svc = new WhisperService({ apiKey: 'gsk_test' })
    expect(svc.isNoise('[Music]')).toBe(true)
    expect(svc.isNoise('um...')).toBe(true)
    expect(svc.isNoise('日本語テスト', undefined)).toBe(false)
    expect(svc.isNoise('加加加', 'en')).toBe(true)
  })
})
