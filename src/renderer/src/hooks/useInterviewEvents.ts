import { useEffect, useRef } from 'react'
import i18n from '../i18n'
import { useInterviewStore } from '../store/interviewStore'

interface UseInterviewEventsOptions {
  onToggleCapture?: () => void
  onTriggerScreenshot?: () => void
}

export function useInterviewEvents(options?: UseInterviewEventsOptions): void {
  const {
    addTranscript,
    setCurrentTranscript,
    setSpeaking,
    setCandidateSpeaking,
    setCurrentQuestion,
    updateCurrentAnswer,
    finalizeAnswer,
    setError,
    setCapturing,
    setProcessingScreenshot,
    setClickThrough,
    clearAll,
    setSettings,
    setSecurityMeta,
    setLogs,
    addLog
  } = useInterviewStore()

  const optionsRef = useRef(options)
  useEffect(() => {
    optionsRef.current = options
  }, [options])

  // Load initial settings snapshot + recent redacted logs
  useEffect(() => {
    window.api
      .getSettingsSnapshot()
      .then((snap) => {
        setSettings(snap.settings)
        setSecurityMeta(snap.securityWarning, snap.storageBackend)
        if (snap.settings.uiLanguage && i18n.language !== snap.settings.uiLanguage) {
          i18n.changeLanguage(snap.settings.uiLanguage)
        }
      })
      .catch((err) => console.error('Failed to load settings:', err))

    window.api
      .getRecentLogs()
      .then((recent) => setLogs(recent))
      .catch(() => undefined)
  }, [setSettings, setSecurityMeta, setLogs])

  useEffect(() => {
    const unsubs = [
      window.api.onTranscript((event) => {
        if (event.isFinal) {
          addTranscript({
            text: event.text,
            timestamp: event.timestamp || Date.now(),
            isFinal: true,
            speaker: event.speaker || 'interviewer'
          })
          setCurrentTranscript('')
        } else {
          setCurrentTranscript(event.text)
        }
      }),
      window.api.onSpeechStarted(() => setSpeaking(true)),
      window.api.onUtteranceEnd(() => setSpeaking(false)),
      window.api.onCandidateSpeaking((speaking) => setCandidateSpeaking(speaking)),
      window.api.onQuestionDetected((q) => {
        setCurrentQuestion(q.text, q.category, q.isContinuation, 'audio')
      }),
      window.api.onAnswerStream((chunk) => updateCurrentAnswer(chunk)),
      window.api.onAnswerComplete((_ans, meta) => {
        finalizeAnswer(meta)
      }),
      window.api.onCaptureError((msg) => {
        setError(msg)
        setCapturing(false)
      }),
      window.api.onCaptureStatusChanged((capturing) => setCapturing(capturing)),
      window.api.onAnswerError((msg) => {
        setError(`Answer generation failed: ${msg}`)
        finalizeAnswer()
      }),
      window.api.onQuestionDetectedFromImage((q) => {
        const mapped =
          q.questionType === 'leetcode'
            ? 'coding'
            : q.questionType === 'system-design'
              ? 'architecture_project'
              : 'conceptual'
        setCurrentQuestion(q.text, mapped, false, 'screenshot')
      }),
      window.api.onScreenshotNoQuestion((data) => setError(data.message)),
      window.api.onAppLog((log) => addLog(log)),
      window.api.onSettingsUpdated((next) => {
        setSettings(next)
        if (next.uiLanguage && i18n.language !== next.uiLanguage) {
          i18n.changeLanguage(next.uiLanguage)
        }
      }),
      window.api.onClickThroughChanged((val) => setClickThrough(val)),
      window.api.onTriggerScreenshotSolve(() => {
        optionsRef.current?.onTriggerScreenshot?.()
      }),
      window.api.onTriggerToggleCapture(() => {
        optionsRef.current?.onToggleCapture?.()
      }),
      window.api.onTriggerStealthClear(async () => {
        try {
          await window.api.clearHistory()
          clearAll()
        } catch (err) {
          console.error('Stealth clear error:', err)
        }
      }),
      window.api.onSystemPowerEvent((event) => {
        if (event === 'resume') {
          window.api.sendRendererLog({
            level: 'info',
            source: 'Power',
            message: 'System woke from sleep — check active audio capture if STT paused.'
          })
        }
      }),
      window.api.onRegionSelected(async ({ bounds, rawImage }) => {
        try {
          setError(null)
          const cropped = await window.api.cropScreenshot(rawImage, bounds)
          if (!cropped.success || !cropped.imageData) {
            if (!cropped.canceled) setError(cropped.error || 'Region crop failed')
            return
          }
          const latestSettings = useInterviewStore.getState().settings
          if (latestSettings.showScreenPreview) {
            await window.api.openScreenPreview({
              imageData: cropped.imageData,
              timestamp: Date.now()
            })
            return
          }
          setProcessingScreenshot(true)
          const analysis = await window.api.analyzeScreenshot(cropped.imageData)
          if (!analysis.success && analysis.error !== 'Analysis canceled') {
            setError(analysis.error || 'Failed to analyze screenshot')
          } else if (analysis.success && !analysis.isQuestion) {
            setError(analysis.message || 'No interview question detected.')
          }
        } catch (err) {
          setError(err instanceof Error ? err.message : 'Region screenshot error')
        } finally {
          setProcessingScreenshot(false)
        }
      }),
      window.api.onPreviewAnalyzeConfirmed(async (data) => {
        try {
          setError(null)
          setProcessingScreenshot(true)
          const analysis = await window.api.analyzeScreenshot(data.imageData)
          if (!analysis.success && analysis.error !== 'Analysis canceled') {
            setError(analysis.error || 'Failed to analyze screenshot')
          } else if (analysis.success && !analysis.isQuestion) {
            setError(analysis.message || 'No interview question detected.')
          }
        } catch (err) {
          setError(err instanceof Error ? err.message : 'Screenshot analysis failed')
        } finally {
          setProcessingScreenshot(false)
        }
      })
    ]

    return () => {
      unsubs.forEach((fn) => fn())
    }
  }, [
    addTranscript,
    setCurrentTranscript,
    setSpeaking,
    setCandidateSpeaking,
    setCurrentQuestion,
    updateCurrentAnswer,
    finalizeAnswer,
    setError,
    setCapturing,
    setProcessingScreenshot,
    setClickThrough,
    clearAll,
    setSettings,
    addLog
  ])
}
