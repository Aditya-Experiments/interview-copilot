import { useEffect, useRef } from 'react'
import { AnswerPanel } from './components/AnswerPanel'
import { DevLogsModal } from './components/DevLogsModal'
import { Header } from './components/Header'
import { HistoryPanel } from './components/HistoryPanel'
import { SettingsModal } from './components/SettingsModal'
import { StatusBar } from './components/StatusBar'
import { TranscriptPanel } from './components/TranscriptPanel'
import { useInterview } from './hooks/useInterview'
import { useInterviewEvents } from './hooks/useInterviewEvents'
import { useInterviewStore } from './store/interviewStore'

function App(): React.JSX.Element {
  const { setShowSettings, settings, showSettings, showDevLogs, showHistory, setShowHistory, isClickThrough } =
    useInterviewStore()
  const { isCapturing, startInterview, stopInterview, captureAndAnalyzeScreenshot } = useInterview()
  const lastIgnoredRef = useRef<boolean | null>(null)

  useInterviewEvents({
    onToggleCapture: () => {
      if (isCapturing) stopInterview()
      else startInterview()
    },
    onTriggerScreenshot: () => {
      captureAndAnalyzeScreenshot()
    }
  })

  useEffect(() => {
    window.api
      .hasApiKeys()
      .then((hasKeys) => {
        if (!hasKeys) setShowSettings(true)
      })
      .catch((err) => console.error('Failed to check API keys:', err))
  }, [setShowSettings])

  useEffect(() => {
    if (settings.windowOpacity && settings.windowOpacity !== 1) {
      window.api.setWindowOpacity(settings.windowOpacity)
    }
  }, [settings.windowOpacity])

  useEffect(() => {
    const setTransientIgnore = (ignore: boolean): void => {
      if (lastIgnoredRef.current === ignore) return
      lastIgnoredRef.current = ignore
      window.api.setIgnoreMouseEvents(ignore, true)
    }

    // Normal mode or open modal: always keep window interactive
    if (!isClickThrough || showSettings || showDevLogs) {
      setTransientIgnore(false)
      return
    }

    // Default to passing clicks through to underlying desktop/browser windows
    setTransientIgnore(true)

    const handleMouseMove = (e: MouseEvent): void => {
      // Probe topmost element under cursor even while <main> has pointer-events-none
      const el = document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null
      const target = el || (e.target as HTMLElement | null)
      const isInteractive = Boolean(
        target?.closest('[data-interactive="true"]') ||
          target?.closest('header') ||
          target?.closest('button') ||
          target?.closest('input') ||
          target?.closest('select') ||
          target?.closest('.modal-container')
      )
      setTransientIgnore(!isInteractive)
    }

    const handleMouseLeave = (): void => {
      setTransientIgnore(true)
    }

    window.addEventListener('mousemove', handleMouseMove)
    document.addEventListener('mouseleave', handleMouseLeave)
    return () => {
      window.removeEventListener('mousemove', handleMouseMove)
      document.removeEventListener('mouseleave', handleMouseLeave)
    }
  }, [isClickThrough, showSettings, showDevLogs])

  return (
    <div className="flex flex-col h-screen bg-dark-950 text-dark-100 overflow-hidden">
      <Header />
      <StatusBar />
      <main
        className={`flex-1 flex flex-col min-h-0 overflow-hidden relative transition-all ${
          isClickThrough ? 'pointer-events-none select-none opacity-90' : ''
        }`}
      >
        {isClickThrough && (
          <div className="absolute top-2 right-3 z-30 pointer-events-none flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/30 text-[10px] font-medium shadow-lg backdrop-blur-md animate-pulse">
            <span>Click-Through Active</span>
          </div>
        )}
        {showHistory ? <HistoryPanel onClose={() => setShowHistory(false)} /> : <AnswerPanel />}
        <TranscriptPanel />
      </main>
      <DevLogsModal />
      <SettingsModal />
    </div>
  )
}

export default App
