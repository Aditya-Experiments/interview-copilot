import { GoogleGenAI } from '@google/genai'
import { EventEmitter } from 'events'
import OpenAI, { toFile } from 'openai'
import { SttLanguage } from '../../shared/types'

export interface TranscriptEvent {
  text: string
  isFinal: boolean
  confidence: number
  alreadySegmented?: boolean
}

export interface WhisperConfig {
  apiKey: string
  model?: string
  language?: SttLanguage | string
  silenceThresholdMs?: number
  keyterms?: string[]
}

/**
 * Computes Whisper prompt hint combining domain vocabulary and trailing transcript context.
 * Keeps total length compact (< 600 chars) so Whisper stays fast and focused.
 */
export function buildWhisperPrompt(
  keyterms: string[] = [],
  previousTail = '',
  explicitLang?: string
): string {
  const parts: string[] = []
  if (explicitLang === 'hi') {
    parts.push('Hindi and English technical interview conversation (Hinglish).')
  } else {
    parts.push('Technical software engineering job interview discussion.')
  }

  const vocab = keyterms.map((t) => t.trim()).filter(Boolean).slice(0, 30)
  if (vocab.length > 0) {
    parts.push(`Terms: ${vocab.join(', ')}.`)
  }

  const tail = previousTail.trim().slice(-160)
  if (tail) {
    parts.push(tail)
  }

  return parts.join(' ').slice(0, 600)
}

export class WhisperService extends EventEmitter {
  private client: OpenAI | null = null
  private config: WhisperConfig
  private audioBuffer: Buffer[] = []
  private preRollBuffer: Buffer[] = []
  private preRollBytes = 0
  private isProcessing = false
  private isRunning = false
  private processInterval: NodeJS.Timeout | null = null
  private lastAudioTime = 0
  private lastTranscriptTail = ''

  // Adaptive ambient noise floor (EMA updated strictly on quiet frames)
  private noiseFloorRms = 120
  private readonly SAMPLE_RATE = 16000
  private readonly BYTES_PER_SAMPLE = 2 // 16-bit mono PCM
  private readonly PRE_ROLL_MAX_BYTES = 16000 * 2 * 0.25 // 250ms pre-roll ring buffer
  private readonly MIN_AUDIO_DURATION_MS = 450
  private readonly MAX_BUFFER_DURATION_MS = 18000

  constructor(config: WhisperConfig) {
    super()
    this.config = config
    const apiKeyTrimmed = config.apiKey?.trim() || ''
    if (apiKeyTrimmed.startsWith('gsk_')) {
      this.client = new OpenAI({
        apiKey: apiKeyTrimmed,
        baseURL: 'https://api.groq.com/openai/v1'
      })
    } else if (apiKeyTrimmed.startsWith('sk-')) {
      this.client = new OpenAI({ apiKey: apiKeyTrimmed })
    }
  }

  public updateKeyterms(keyterms: string[]): void {
    this.config.keyterms = keyterms
  }

  public getSilenceThresholdMs(): number {
    return Math.max(400, Math.min(2000, this.config.silenceThresholdMs ?? 750))
  }

  public getNoiseFloor(): number {
    return this.noiseFloorRms
  }

  public computeThreshold(): number {
    return Math.max(240, Math.min(900, this.noiseFloorRms * 2.6))
  }

  start(): void {
    if (this.isRunning) return

    this.isRunning = true
    this.audioBuffer = []
    this.preRollBuffer = []
    this.preRollBytes = 0
    this.lastAudioTime = Date.now()

    this.processInterval = setInterval(() => {
      this.checkAndProcess()
    }, 100)

    this.emit('started')
  }

  stop(): void {
    this.isRunning = false

    if (this.processInterval) {
      clearInterval(this.processInterval)
      this.processInterval = null
    }

    if (this.audioBuffer.length > 0 && !this.isProcessing) {
      this.processAudioBuffer()
    }

    this.audioBuffer = []
    this.preRollBuffer = []
    this.preRollBytes = 0
    this.emit('stopped')
  }

  addAudioData(audioData: Buffer | ArrayBuffer): void {
    if (!this.isRunning) return

    const buffer = audioData instanceof ArrayBuffer ? Buffer.from(audioData) : audioData
    if (!buffer || buffer.length < this.BYTES_PER_SAMPLE) return

    if (this.hasAudio(buffer)) {
      if (this.audioBuffer.length === 0 && this.preRollBuffer.length > 0) {
        this.audioBuffer.push(...this.preRollBuffer)
        this.preRollBuffer = []
        this.preRollBytes = 0
      }
      this.audioBuffer.push(buffer)
      this.lastAudioTime = Date.now()
    } else if (this.audioBuffer.length === 0) {
      this.preRollBuffer.push(buffer)
      this.preRollBytes += buffer.length
      while (this.preRollBytes > this.PRE_ROLL_MAX_BYTES && this.preRollBuffer.length > 0) {
        const dropped = this.preRollBuffer.shift()
        if (dropped) this.preRollBytes -= dropped.length
      }
    }
  }

  /**
   * Adaptive RMS energy voice activity check with safe empty-buffer guard.
   * Updates the ambient noise floor strictly on non-speech frames.
   */
  public hasAudio(buffer: Buffer): boolean {
    const samples = Math.floor(buffer.length / this.BYTES_PER_SAMPLE)
    if (samples <= 0) return false

    let sum = 0
    for (let i = 0; i + 1 < buffer.length; i += 2) {
      const sample = buffer.readInt16LE(i)
      sum += sample * sample
    }

    const rms = Math.sqrt(sum / samples)
    const threshold = this.computeThreshold()
    if (rms >= threshold) {
      return true
    }

    // Track quiet ambient floor slowly (clamp [60, 450] so floor stays reasonable)
    const alpha = 0.08
    const clampedRms = Math.max(60, Math.min(450, rms))
    this.noiseFloorRms = this.noiseFloorRms * (1 - alpha) + clampedRms * alpha
    return false
  }

  private getBufferDurationMs(): number {
    const totalBytes = this.audioBuffer.reduce((sum, buf) => sum + buf.length, 0)
    const samples = totalBytes / this.BYTES_PER_SAMPLE
    return (samples / this.SAMPLE_RATE) * 1000
  }

  private checkAndProcess(): void {
    if (this.isProcessing || !this.isRunning) return

    const bufferDuration = this.getBufferDurationMs()
    const timeSinceLastAudio = Date.now() - this.lastAudioTime

    const hasEnoughAudio = bufferDuration >= this.MIN_AUDIO_DURATION_MS
    const hasSilence = timeSinceLastAudio >= this.getSilenceThresholdMs()
    const bufferTooLarge = bufferDuration >= this.MAX_BUFFER_DURATION_MS

    if ((hasEnoughAudio && hasSilence) || bufferTooLarge) {
      this.processAudioBuffer()
    }
  }

  private async processAudioBuffer(): Promise<void> {
    if (this.audioBuffer.length === 0 || this.isProcessing) return

    this.isProcessing = true
    const combinedBuffer = Buffer.concat(this.audioBuffer)
    this.audioBuffer = []

    const durationMs = (combinedBuffer.length / this.BYTES_PER_SAMPLE / this.SAMPLE_RATE) * 1000
    if (durationMs < this.MIN_AUDIO_DURATION_MS) {
      this.isProcessing = false
      return
    }

    try {
      const wavBuffer = this.createWavBuffer(combinedBuffer)
      let text = ''
      const apiKeyTrimmed = (this.config.apiKey || '').trim()
      const isGroq = apiKeyTrimmed.startsWith('gsk_')
      const isOpenAI = apiKeyTrimmed.startsWith('sk-')
      const langPref = (this.config.language || 'auto').trim().toLowerCase()
      const explicitLang = langPref && langPref !== 'auto' ? langPref : undefined
      const promptHint = buildWhisperPrompt(
        this.config.keyterms || [],
        this.lastTranscriptTail,
        explicitLang
      )

      if (isGroq || isOpenAI) {
        if (!this.client) {
          throw new Error('STT client not initialized')
        }

        const sttModel = isGroq ? 'whisper-large-v3' : this.config.model || 'whisper-1'
        const fileUpload = await toFile(wavBuffer, `chunk_${Date.now()}.wav`, {
          type: 'audio/wav'
        })

        const req: OpenAI.Audio.Transcriptions.TranscriptionCreateParamsNonStreaming = {
          file: fileUpload,
          model: sttModel,
          temperature: 0.0,
          prompt: promptHint,
          response_format: 'json'
        }
        if (explicitLang) {
          req.language = explicitLang
        }

        const transcription = await this.client.audio.transcriptions.create(req)
        text = transcription.text?.trim() || ''
      } else {
        const ai = new GoogleGenAI({ apiKey: apiKeyTrimmed })
        const langInstruction = explicitLang
          ? `Transcribe this spoken audio verbatim in language code "${explicitLang}".`
          : 'Transcribe this spoken audio verbatim in the language spoken (English, Hindi/Hinglish, etc.).'
        const vocabNote =
          this.config.keyterms && this.config.keyterms.length > 0
            ? ` Domain terms to spell accurately: ${this.config.keyterms.slice(0, 25).join(', ')}.`
            : ''
        const parts = [
          {
            inlineData: {
              mimeType: 'audio/wav',
              data: wavBuffer.toString('base64')
            }
          },
          {
            text: `${langInstruction}${vocabNote} Do not translate. Output ONLY the transcribed text. If there is only silence or noise, output nothing.`
          }
        ]

        let response
        try {
          response = await ai.models.generateContent({
            model: 'gemini-3.5-flash-lite',
            contents: [{ role: 'user', parts }],
            config: { temperature: 0.0 }
          })
        } catch {
          response = await ai.models.generateContent({
            model: 'gemini-3.1-flash-lite',
            contents: [{ role: 'user', parts }],
            config: { temperature: 0.0 }
          })
        }

        text = response.text?.trim() || ''
      }

      if (text && !this.isNoise(text, explicitLang)) {
        this.lastTranscriptTail = `${this.lastTranscriptTail} ${text}`.trim().slice(-200)
        const event: TranscriptEvent = {
          text,
          isFinal: true,
          confidence: 1.0,
          alreadySegmented: true
        }
        this.emit('transcript', event)
        this.emit('utteranceEnd', { alreadySegmented: true })
      }
    } catch (error) {
      this.emit('error', error instanceof Error ? error : new Error('Transcription failed'))
    } finally {
      this.isProcessing = false
    }
  }

  public isNoise(text: string, explicitLang?: string): boolean {
    const trimmed = text.trim()
    if (!trimmed || trimmed.length <= 1) return true

    if (
      (explicitLang === 'en' || explicitLang === 'hi') &&
      /[\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7af\u1100-\u11ff\u0400-\u04ff]/.test(trimmed)
    ) {
      return true
    }

    if (/(.)\1{4,}/u.test(trimmed)) return true
    if (/(\b\p{L}+\b)(?:\s+\1){3,}/iu.test(trimmed)) return true

    const noisePatterns = [
      /^you+[.,!?…]*$/i,
      /^[.,…]+$/,
      /^[,.\s…]+$/,
      /^(um+|uh+|ah+|oh+|hmm+)[.,!?…]*$/i,
      /^(subs|subtitles) by/i,
      /^www\./i,
      /^\[(music|applause|silence|laughter|blank_audio)\]$/i,
      /^♪.*♪$/
    ]

    return noisePatterns.some((pattern) => pattern.test(trimmed))
  }

  private createWavBuffer(pcmData: Buffer): Buffer {
    const numChannels = 1
    const sampleRate = this.SAMPLE_RATE
    const bitsPerSample = 16
    const byteRate = sampleRate * numChannels * (bitsPerSample / 8)
    const blockAlign = numChannels * (bitsPerSample / 8)
    const dataSize = pcmData.length
    const header = Buffer.alloc(44)

    header.write('RIFF', 0)
    header.writeUInt32LE(dataSize + 36, 4)
    header.write('WAVE', 8)
    header.write('fmt ', 12)
    header.writeUInt32LE(16, 16)
    header.writeUInt16LE(1, 20)
    header.writeUInt16LE(numChannels, 22)
    header.writeUInt32LE(sampleRate, 24)
    header.writeUInt32LE(byteRate, 28)
    header.writeUInt16LE(blockAlign, 32)
    header.writeUInt16LE(bitsPerSample, 34)
    header.write('data', 36)
    header.writeUInt32LE(dataSize, 40)

    return Buffer.concat([header, pcmData])
  }

  forceProcess(): void {
    if (this.audioBuffer.length > 0 && !this.isProcessing) {
      this.processAudioBuffer()
    }
  }

  getIsRunning(): boolean {
    return this.isRunning
  }
}
