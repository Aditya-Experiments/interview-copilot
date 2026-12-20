import { describe, expect, it } from 'vitest'
import { parseResponseHeader } from '../src/main/services/openaiService'
import { buildWhisperPrompt, WhisperService } from '../src/main/services/whisperService'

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

describe('WhisperService accuracy upgrades', () => {
  it('builds prompt with keyterms, trailing context, Hindi hint, and 600-char cap', () => {
    const enPrompt = buildWhisperPrompt(['Kubernetes', 'gRPC', 'PostgreSQL'], 'We scaled Redis to 10 nodes.')
    expect(enPrompt).toContain('Terms: Kubernetes, gRPC, PostgreSQL.')
    expect(enPrompt).toContain('We scaled Redis to 10 nodes.')

    const hiPrompt = buildWhisperPrompt(['FastAPI'], 'mera project', 'hi')
    expect(hiPrompt).toContain('Hinglish')
    expect(hiPrompt).toContain('FastAPI')

    const longTerms = Array.from({ length: 30 }, (_, i) => `VeryLongTechnicalTermName${i}`)
    const capped = buildWhisperPrompt(longTerms, 'x'.repeat(400))
    expect(capped.length).toBeLessThanOrEqual(600)
  })

  it('defaults silence threshold to 750ms and clamps to [400, 2000]', () => {
    expect(new WhisperService({ apiKey: 'gsk_test' }).getSilenceThresholdMs()).toBe(750)
    expect(
      new WhisperService({ apiKey: 'gsk_test', silenceThresholdMs: 150 }).getSilenceThresholdMs()
    ).toBe(400)
    expect(
      new WhisperService({ apiKey: 'gsk_test', silenceThresholdMs: 5000 }).getSilenceThresholdMs()
    ).toBe(2000)
    expect(
      new WhisperService({ apiKey: 'gsk_test', silenceThresholdMs: 900 }).getSilenceThresholdMs()
    ).toBe(900)
  })

  it('adapts ambient noise floor on quiet frames without inflating on loud speech', () => {
    const svc = new WhisperService({ apiKey: 'gsk_test' })
    const makePcm = (amp: number, samples = 320): Buffer => {
      const buf = Buffer.alloc(samples * 2)
      for (let i = 0; i < samples; i++) {
        buf.writeInt16LE(amp, i * 2)
      }
      return buf
    }

    const initialFloor = svc.getNoiseFloor()
    // Moderate quiet hum below initial threshold (120 * 2.6 = 312)
    expect(svc.hasAudio(makePcm(260))).toBe(false)
    expect(svc.getNoiseFloor()).toBeGreaterThan(initialFloor)

    // Repeated quiet hum lifts threshold but stays clamped <= 900
    for (let i = 0; i < 100; i++) {
      svc.hasAudio(makePcm(260))
    }
    const adaptedFloor = svc.getNoiseFloor()
    const adaptedThreshold = svc.computeThreshold()
    expect(adaptedThreshold).toBeGreaterThanOrEqual(240)
    expect(adaptedThreshold).toBeLessThanOrEqual(900)

    // Loud speech returns true and must NOT inflate noiseFloorRms
    expect(svc.hasAudio(makePcm(3000))).toBe(true)
    expect(svc.getNoiseFloor()).toBe(adaptedFloor)
  })
})
