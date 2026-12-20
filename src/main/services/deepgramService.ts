import { DeepgramClient } from '@deepgram/sdk'
import { EventEmitter } from 'events'
import { DeepgramModel } from '../../shared/types'

export interface DeepgramTranscriptEvent {
  text: string
  isFinal: boolean
  confidence: number
}

export interface DeepgramConfig {
  apiKey: string
  model?: DeepgramModel | string
  language?: string
  endpointing?: number
  utteranceEndMs?: number
  keyterms?: string[]
}

const MAX_RECONNECT_ATTEMPTS = 5

/**
 * Normalizes keyterm list for Deepgram Nova-3:
 * - Plain terms only (strips ':' weights which break Nova-3)
 * - Deduplicated, max 40 terms
 */
export function sanitizeDeepgramKeyterms(terms: string[] = []): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const raw of terms) {
    const cleaned = raw.replace(/:.*$/, '').trim()
    if (cleaned.length < 2 || cleaned.length > 40) continue
    const k = cleaned.toLowerCase()
    if (seen.has(k)) continue
    seen.add(k)
    out.push(cleaned)
    if (out.length >= 40) break
  }
  return out
}

export function buildDeepgramOptions(config: DeepgramConfig): Record<string, unknown> {
  const model = config.model || 'nova-3'
  const opts: Record<string, unknown> = {
    model,
    language: config.language || 'multi',
    encoding: 'linear16',
    sample_rate: 16000,
    channels: 1,
    smart_format: 'true',
    interim_results: 'true',
    endpointing: config.endpointing || 1500,
    utterance_end_ms: config.utteranceEndMs || 1500,
    vad_events: 'true',
    reconnectAttempts: 3
  }

  // Only Nova-3 accepts `keyterm` (do NOT send legacy `keywords` on Nova-3 -> HTTP 400)
  if (model === 'nova-3') {
    const terms = sanitizeDeepgramKeyterms(config.keyterms)
    if (terms.length > 0) {
      opts.keyterm = terms
    }
  }

  return opts
}

export class DeepgramService extends EventEmitter {
  private client: DeepgramClient | null = null
  private connection: any = null
  private config: DeepgramConfig
  private isRunning = false
  private manualStop = false
  private reconnectAttempts = 0
  private reconnectTimer: NodeJS.Timeout | null = null
  private keepAliveInterval: NodeJS.Timeout | null = null

  constructor(config: DeepgramConfig) {
    super()
    this.config = config
  }

  async start(): Promise<void> {
    if (this.isRunning) return
    this.manualStop = false
    this.reconnectAttempts = 0
    await this.openConnection()
  }

  private async openConnection(): Promise<void> {
    const apiKey = this.config.apiKey?.trim()
    if (!apiKey) {
      throw new Error('Deepgram API key is missing')
    }

    this.clearTimers()
    this.teardownSocket()

    try {
      this.client = new DeepgramClient({ apiKey })
      const options = buildDeepgramOptions(this.config)
      this.connection = await this.client.listen.v1.connect(options as any)

      this.connection.on('open', () => {
        this.reconnectAttempts = 0
        this.emit('started')
      })

      this.connection.on('message', (data: any) => {
        if (!data) return
        if (data.type === 'SpeechStarted') {
          this.emit('speechStarted')
          return
        }
        if (data.type === 'UtteranceEnd') {
          this.emit('utteranceEnd')
          return
        }
        if (data.type === 'Results') {
          const alternative = data.channel?.alternatives?.[0]
          const transcript = alternative?.transcript?.trim()
          if (transcript) {
            const isFinal = Boolean(data.is_final || data.speech_final)
            const confidence = alternative?.confidence ?? 0.95
            this.emit('transcript', { text: transcript, isFinal, confidence })
          }
        }
      })

      this.connection.on('error', (err: any) => {
        this.emit('error', err instanceof Error ? err : new Error(String(err)))
      })

      this.connection.on('close', () => {
        if (!this.manualStop && this.isRunning) {
          this.scheduleReconnect()
        }
      })

      if (typeof this.connection.connect === 'function') {
        this.connection.connect()
      }
      if (typeof this.connection.waitForOpen === 'function') {
        await this.connection.waitForOpen()
      }

      this.keepAliveInterval = setInterval(() => {
        if (this.connection && this.isRunning && this.connection.socket?.readyState === 1) {
          try {
            this.connection.sendKeepAlive({ type: 'KeepAlive' } as any)
          } catch {
            // ignore keepalive failure
          }
        }
      }, 8000)

      this.isRunning = true
    } catch (err) {
      if (!this.manualStop && this.reconnectAttempts > 0) {
        this.scheduleReconnect()
        return
      }
      this.stop()
      throw err
    }
  }

  private scheduleReconnect(): void {
    if (this.manualStop || this.reconnectTimer) return
    if (this.reconnectAttempts >= MAX_RECONNECT_ATTEMPTS) {
      this.emit('error', new Error('Deepgram reconnect failed after 5 attempts. Click Reconnect STT to retry.'))
      return
    }

    this.reconnectAttempts += 1
    const delayMs = Math.min(8000, 500 * Math.pow(2, this.reconnectAttempts - 1))
    this.emit('reconnecting', { attempt: this.reconnectAttempts, delayMs })

    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null
      if (this.manualStop) return
      this.openConnection().catch((err) => {
        this.emit('error', err instanceof Error ? err : new Error(String(err)))
        this.scheduleReconnect()
      })
    }, delayMs)
  }

  public async forceReconnect(): Promise<void> {
    if (this.manualStop) return
    this.reconnectAttempts = 0
    this.emit('reconnecting', { attempt: 1, delayMs: 0 })
    await this.openConnection()
  }

  private clearTimers(): void {
    if (this.keepAliveInterval) {
      clearInterval(this.keepAliveInterval)
      this.keepAliveInterval = null
    }
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer)
      this.reconnectTimer = null
    }
  }

  private teardownSocket(): void {
    if (!this.connection) return
    try {
      this.connection.removeAllListeners?.()
      if (this.connection.socket?.readyState === 1) {
        this.connection.sendCloseStream({ type: 'CloseStream' } as any)
      }
      this.connection.close()
    } catch {
      // ignore close error
    }
    this.connection = null
  }

  stop(): void {
    this.manualStop = true
    this.isRunning = false
    this.clearTimers()
    this.teardownSocket()
    this.emit('stopped')
  }

  addAudioData(audioData: Buffer | ArrayBuffer): void {
    if (!this.isRunning || !this.connection) return
    if (this.connection.socket && this.connection.socket.readyState !== 1) return
    try {
      const buffer = audioData instanceof ArrayBuffer ? Buffer.from(audioData) : audioData
      this.connection.sendMedia(buffer)
    } catch (err) {
      this.emit('error', err instanceof Error ? err : new Error(String(err)))
    }
  }
}
