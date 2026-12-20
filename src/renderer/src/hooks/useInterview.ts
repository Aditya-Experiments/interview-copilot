import { useCallback } from 'react'
import { AnswerEntry, AppSettings, AudioSourceMode, TranscriptEntry } from '../../../shared/types'
import { useInterviewStore } from '../store/interviewStore'
import { useAudioCapture } from './useAudioCapture'

export type AudioSource = AudioSourceMode

export interface UseInterviewReturn {
  isCapturing: boolean
  isGenerating: boolean
  isSpeaking: boolean
  isCandidateSpeaking: boolean
  isProcessingScreenshot: boolean
  transcripts: TranscriptEntry[]
  currentTranscript: string
  answers: AnswerEntry[]
  currentAnswer: string
  currentQuestion: string
  currentQuestionCategory?: AnswerEntry['category']
  settings: AppSettings
  error: string | null
  audioSource: AudioSource
  autoScrollChat: boolean
  setAutoScrollChat: (enabled: boolean) => void
  toggleAutoScrollChat: () => void
  startInterview: (source?: AudioSource) => Promise<void>
  stopInterview: () => Promise<void>
  clearHistory: () => Promise<void>
  setAudioSource: (source: AudioSource) => void
  captureAndAnalyzeScreenshot: (forceMode?: 'region' | 'fullscreen') => Promise<void>
  cancelScreenshotAnalysis: () => Promise<void>
}

export function useInterview(): UseInterviewReturn {
  const {
    isCapturing: storeCapturing,
    isGenerating,
    isSpeaking,
    isCandidateSpeaking,
    isProcessingScreenshot,
    transcripts,
    currentTranscript,
    answers,
    currentAnswer,
    currentQuestion,
    currentQuestionCategory,
    settings,
    error,
    autoScrollChat,
    setAutoScrollChat,
    toggleAutoScrollChat,
    setCapturing,
    setError,
    setProcessingScreenshot,
    clearAll
  } = useInterviewStore()

  const {
    isCapturing: audioCapturing,
    error: audioError,
    audioSource,
    startCapture: startAudioCapture,
    stopCapture: stopAudioCapture,
    setAudioSource
  } = useAudioCapture()

  // Fix #2: Do NOT clear answers before capture succeeds, and properly handle failures
  const startInterview = useCallback(
    async (source?: AudioSource) => {
      setError(null)
      const mode = source || settings.audioConfig?.mode || audioSource
      try {
        await startAudioCapture({ ...settings.audioConfig, mode })
        setCapturing(true)
      } catch (err) {
        setCapturing(false)
        setError(err instanceof Error ? err.message : 'Failed to start capture')
      }
    },
    [startAudioCapture, setError, settings.audioConfig, audioSource, setCapturing]
  )

  const stopInterview = useCallback(async () => {
    await stopAudioCapture()
    setCapturing(false)
  }, [stopAudioCapture, setCapturing])

  const clearHistory = useCallback(async () => {
    try {
      await window.api.clearHistory()
      clearAll()
    } catch (err) {
      console.error('Failed to clear history:', err)
    }
  }, [clearAll])

  const captureAndAnalyzeScreenshot = useCallback(
    async (forceMode?: 'region' | 'fullscreen') => {
      const mode = forceMode || settings.screenshotMode || 'region'
      setError(null)

      if (mode === 'region') {
        const res = await window.api.startRegionScreenshot()
        if (!res.success) {
          setError(res.error || 'Failed to launch region selector')
        }
        return
      }

      try {
        setProcessingScreenshot(true)
        const captureResult = await window.api.captureScreenshot()
        if (!captureResult.success || !captureResult.imageData) {
          throw new Error(captureResult.error || 'Failed to capture screenshot')
        }

        if (settings.showScreenPreview) {
          await window.api.openScreenPreview({
            imageData: captureResult.imageData,
            timestamp: Date.now()
          })
          setProcessingScreenshot(false)
          return
        }

        const analysisResult = await window.api.analyzeScreenshot(captureResult.imageData)
        if (!analysisResult.success && analysisResult.error !== 'Analysis canceled') {
          throw new Error(analysisResult.error || 'Failed to analyze screenshot')
        }
        if (analysisResult.success && !analysisResult.isQuestion) {
          setError(analysisResult.message || 'No interview question detected in the screenshot')
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to process screenshot')
      } finally {
        setProcessingScreenshot(false)
      }
    },
    [settings.screenshotMode, settings.showScreenPreview, setError, setProcessingScreenshot]
  )

  const cancelScreenshotAnalysis = useCallback(async () => {
    await window.api.cancelVision()
    setProcessingScreenshot(false)
  }, [setProcessingScreenshot])

  return {
    isCapturing: storeCapturing || audioCapturing,
    isGenerating,
    isSpeaking,
    isCandidateSpeaking,
    isProcessingScreenshot,
    transcripts,
    currentTranscript,
    answers,
    currentAnswer,
    currentQuestion,
    currentQuestionCategory,
    settings,
    error: error || audioError,
    audioSource: settings.audioConfig?.mode || audioSource,
    autoScrollChat,
    setAutoScrollChat,
    toggleAutoScrollChat,
    startInterview,
    stopInterview,
    clearHistory,
    setAudioSource,
    captureAndAnalyzeScreenshot,
    cancelScreenshotAnalysis
  }
}
