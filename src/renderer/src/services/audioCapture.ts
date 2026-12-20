import { AudioConfig } from '../../../shared/types'

export interface AudioCaptureCallbacks {
  onInterviewerAudio?: (audioData: ArrayBuffer) => void
  onCandidateSpeaking?: (isSpeaking: boolean, wasAnswer?: boolean) => void
  onLevels?: (levels: { system: number; mic: number }) => void
}

const WORKLET_CODE = `
class AudioProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.bufferSize = 2048; // ~128ms at 16kHz
    this.buffer = new Float32Array(this.bufferSize);
    this.bufferIndex = 0;
  }

  process(inputs) {
    const input = inputs[0];
    if (input && input[0]) {
      const inputData = input[0];
      let sqSum = 0;
      for (let i = 0; i < inputData.length; i++) {
        const s = inputData[i];
        sqSum += s * s;
        this.buffer[this.bufferIndex++] = s;

        if (this.bufferIndex >= this.bufferSize) {
          const int16Buffer = new Int16Array(this.bufferSize);
          for (let j = 0; j < this.bufferSize; j++) {
            const clamped = Math.max(-1, Math.min(1, this.buffer[j]));
            int16Buffer[j] = clamped < 0 ? clamped * 0x8000 : clamped * 0x7FFF;
          }
          const rms = Math.sqrt(sqSum / Math.max(1, i + 1));
          this.port.postMessage(
            { audioData: int16Buffer.buffer, rms },
            [int16Buffer.buffer]
          );
          this.buffer = new Float32Array(this.bufferSize);
          this.bufferIndex = 0;
          sqSum = 0;
        }
      }
    }
    return true;
  }
}
registerProcessor('audio-processor', AudioProcessor);
`

export class AudioCaptureService {
  private systemCtx: AudioContext | null = null
  private micCtx: AudioContext | null = null
  private systemStream: MediaStream | null = null
  private micStream: MediaStream | null = null
  private systemWorklet: AudioWorkletNode | null = null
  private micWorklet: AudioWorkletNode | null = null
  private workletUrls: string[] = []

  private isCapturing = false
  private muteMic = false
  private muteSystem = false

  private isCandidateSpeaking = false
  private candidateSpeechStart = 0
  private candidateLastActive = 0
  private readonly sampleRate = 16000
  private callbacks: AudioCaptureCallbacks

  constructor(callbacks: AudioCaptureCallbacks = {}) {
    this.callbacks = callbacks
  }

  public setMute(channel: 'mic' | 'system', muted: boolean): void {
    if (channel === 'mic') this.muteMic = muted
    else this.muteSystem = muted
  }

  private createWorkletUrl(): string {
    const blob = new Blob([WORKLET_CODE], { type: 'application/javascript' })
    const url = URL.createObjectURL(blob)
    this.workletUrls.push(url)
    return url
  }

  async start(config: AudioConfig, resolvedSystemSourceId?: string): Promise<void> {
    if (this.isCapturing) return

    this.muteMic = config.muteMic
    this.muteSystem = config.muteSystem

    try {
      if (config.mode === 'system' || config.mode === 'both') {
        await this.startSystemPipeline(
          resolvedSystemSourceId || config.systemSourceId,
          config.useSystemPicker
        )
      }
      if (config.mode === 'microphone' || config.mode === 'both') {
        await this.startMicPipeline(config)
      }
      this.isCapturing = true
    } catch (err) {
      await this.stop()
      throw err
    }
  }

  private async startSystemPipeline(sourceId?: string, useSystemPicker?: boolean): Promise<void> {
    let stream: MediaStream
    try {
      if (useSystemPicker) {
        stream = await navigator.mediaDevices.getDisplayMedia({
          // @ts-ignore Chromium loopback option prevents muting local playback on Windows WASAPI
          audio: { suppressLocalAudioPlayback: false },
          video: { width: 1, height: 1 }
        })
      } else if (sourceId) {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            // @ts-ignore Electron desktop loopback constraint
            mandatory: {
              chromeMediaSource: 'desktop',
              chromeMediaSourceId: sourceId
            }
          },
          video: {
            // @ts-ignore Electron desktop loopback constraint
            mandatory: {
              chromeMediaSource: 'desktop',
              chromeMediaSourceId: sourceId
            }
          }
        })
      } else {
        stream = await navigator.mediaDevices.getDisplayMedia({
          // @ts-ignore Chromium loopback option prevents muting local playback on Windows WASAPI
          audio: { suppressLocalAudioPlayback: false },
          video: { width: 1, height: 1 }
        })
      }
    } catch (err) {
      const name = err instanceof Error ? err.name : ''
      if (name === 'NotReadableError') {
        throw new Error(
          'System audio device could not be opened (check Windows exclusive mode, sound output settings, or antivirus audio blocking).'
        )
      }
      if (name === 'NotAllowedError') {
        throw new Error(
          'Audio/screen capture permission denied. Grant access in OS Settings and retry.'
        )
      }
      throw err
    }

    stream.getVideoTracks().forEach((t) => t.stop())
    const audioTracks = stream.getAudioTracks()
    if (audioTracks.length === 0 || audioTracks[0].readyState === 'ended') {
      stream.getTracks().forEach((t) => t.stop())
      throw new Error(
        'System audio track unavailable or ended. Check macOS System Audio / Screen Recording permission (or toggle System Picker).'
      )
    }

    this.systemStream = stream
    this.systemCtx = new AudioContext({ sampleRate: this.sampleRate })
    const source = this.systemCtx.createMediaStreamSource(stream)
    await this.systemCtx.audioWorklet.addModule(this.createWorkletUrl())
    this.systemWorklet = new AudioWorkletNode(this.systemCtx, 'audio-processor')

    this.systemWorklet.port.onmessage = (event) => {
      const { audioData, rms } = event.data as { audioData: ArrayBuffer; rms: number }
      this.callbacks.onLevels?.({ system: this.muteSystem ? 0 : Math.min(1, rms * 4), mic: 0 })
      if (!this.muteSystem && audioData) {
        if (this.callbacks.onInterviewerAudio) this.callbacks.onInterviewerAudio(audioData)
        else window.api?.sendAudioData(audioData)
      }
    }

    source.connect(this.systemWorklet)
  }

  private async startMicPipeline(config: AudioConfig): Promise<void> {
    const audioConstraints: MediaTrackConstraints = {
      sampleRate: this.sampleRate,
      channelCount: 1,
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true
    }
    if (config.micDeviceId) {
      audioConstraints.deviceId = { exact: config.micDeviceId }
    }

    this.micStream = await navigator.mediaDevices.getUserMedia({ audio: audioConstraints })
    this.micCtx = new AudioContext({ sampleRate: this.sampleRate })
    const source = this.micCtx.createMediaStreamSource(this.micStream)
    await this.micCtx.audioWorklet.addModule(this.createWorkletUrl())
    this.micWorklet = new AudioWorkletNode(this.micCtx, 'audio-processor')

    const threshold = config.candidateVadThreshold || 0.035
    const minAnswerMs = config.candidateVadMinMs || 700
    const silenceResetMs = 900

    this.micWorklet.port.onmessage = (event) => {
      const { audioData, rms } = event.data as { audioData: ArrayBuffer; rms: number }
      const effectiveRms = this.muteMic ? 0 : rms
      this.callbacks.onLevels?.({ system: 0, mic: Math.min(1, effectiveRms * 4) })

      if (this.muteMic) return

      // In microphone-only mode, stream mic directly to STT
      if (config.mode === 'microphone' && audioData) {
        if (this.callbacks.onInterviewerAudio) this.callbacks.onInterviewerAudio(audioData)
        else window.api?.sendAudioData(audioData)
        return
      }

      // In dual-channel ('both') mode, mic drives candidate VAD with hysteresis
      const now = Date.now()
      if (effectiveRms >= threshold) {
        if (!this.isCandidateSpeaking) {
          this.isCandidateSpeaking = true
          this.candidateSpeechStart = now
          this.callbacks.onCandidateSpeaking?.(true)
          window.api?.sendCandidateSpeakingState(true)
        }
        this.candidateLastActive = now
      } else if (this.isCandidateSpeaking && now - this.candidateLastActive >= silenceResetMs) {
        const duration = now - this.candidateSpeechStart
        const wasAnswer = duration >= minAnswerMs
        this.isCandidateSpeaking = false
        this.callbacks.onCandidateSpeaking?.(false, wasAnswer)
        window.api?.sendCandidateSpeakingState(false, wasAnswer)
      }
    }

    source.connect(this.micWorklet)
  }

  async stop(): Promise<void> {
    if (this.systemWorklet) {
      this.systemWorklet.disconnect()
      this.systemWorklet = null
    }
    if (this.micWorklet) {
      this.micWorklet.disconnect()
      this.micWorklet = null
    }
    if (this.systemStream) {
      this.systemStream.getTracks().forEach((t) => t.stop())
      this.systemStream = null
    }
    if (this.micStream) {
      this.micStream.getTracks().forEach((t) => t.stop())
      this.micStream = null
    }
    if (this.systemCtx) {
      await this.systemCtx.close().catch(() => undefined)
      this.systemCtx = null
    }
    if (this.micCtx) {
      await this.micCtx.close().catch(() => undefined)
      this.micCtx = null
    }
    for (const url of this.workletUrls) {
      URL.revokeObjectURL(url)
    }
    this.workletUrls = []
    this.isCandidateSpeaking = false
    this.isCapturing = false
  }

  getIsCapturing(): boolean {
    return this.isCapturing
  }

  getIsCandidateSpeaking(): boolean {
    return this.isCandidateSpeaking
  }
}
