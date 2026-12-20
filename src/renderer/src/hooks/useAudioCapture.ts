import { useCallback, useRef, useState } from 'react'
import { AudioConfig, AudioSourceMode, DEFAULT_AUDIO_CONFIG } from '../../../shared/types'
import { AudioCaptureService } from '../services/audioCapture'

export type AudioSource = AudioSourceMode

interface UseAudioCaptureReturn {
  isCapturing: boolean
  error: string | null
  audioSource: AudioSource
  startCapture: (overrideConfig?: Partial<AudioConfig>) => Promise<void>
  stopCapture: () => Promise<void>
  setAudioSource: (source: AudioSource) => void
  setMute: (channel: 'mic' | 'system', muted: boolean) => void
}

export function useAudioCapture(): UseAudioCaptureReturn {
  const [isCapturing, setIsCapturing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [audioSource, setAudioSource] = useState<AudioSource>('system')
  const audioServiceRef = useRef<AudioCaptureService | null>(null)

  const startCapture = useCallback(
    async (overrideConfig?: Partial<AudioConfig>) => {
      const mergedConfig: AudioConfig = {
        ...DEFAULT_AUDIO_CONFIG,
        mode: audioSource,
        ...overrideConfig
      }

      try {
        setError(null)

        let targetSourceId = mergedConfig.systemSourceId
        if ((mergedConfig.mode === 'system' || mergedConfig.mode === 'both') && !mergedConfig.useSystemPicker) {
          const sources = await window.api.getAudioSources()
          if (sources.length === 0) {
            throw new Error('No audio sources available. Check Screen Recording permissions.')
          }
          if (!targetSourceId || !sources.some((s) => s.id === targetSourceId)) {
            const screenSource = sources.find((s) =>
              /entire screen|screen 1|^screen$/i.test(s.name)
            )
            targetSourceId = screenSource?.id || sources[0].id
          }
        }

        // Start audio capture BEFORE backend session if possible — wait: backend STT must be ready first
        await window.api.startCapture()

        audioServiceRef.current = new AudioCaptureService()
        await audioServiceRef.current.start(mergedConfig, targetSourceId)
        setIsCapturing(true)
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Failed to start capture'
        setError(message)
        setIsCapturing(false)

        if (audioServiceRef.current) {
          await audioServiceRef.current.stop()
          audioServiceRef.current = null
        }
        try {
          await window.api.stopCapture()
        } catch {
          // ignore cleanup errors
        }
        // IMPORTANT: Rethrow so caller knows capture failed and doesn't flip storeCapturing to true!
        throw new Error(message)
      }
    },
    [audioSource]
  )

  const stopCapture = useCallback(async () => {
    try {
      if (audioServiceRef.current) {
        await audioServiceRef.current.stop()
        audioServiceRef.current = null
      }
      await window.api.stopCapture()
      setIsCapturing(false)
      setError(null)
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to stop capture'
      setError(message)
    }
  }, [])

  const setMute = useCallback((channel: 'mic' | 'system', muted: boolean) => {
    audioServiceRef.current?.setMute(channel, muted)
  }, [])

  return {
    isCapturing,
    error,
    audioSource,
    startCapture,
    stopCapture,
    setAudioSource,
    setMute
  }
}
