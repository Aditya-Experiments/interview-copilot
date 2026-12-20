import {
  AlertCircle,
  Camera,
  Crop,
  Loader2,
  Mic,
  Play,
  RefreshCw,
  Square,
  Trash2,
  Volume2,
  XCircle
} from 'lucide-react'
import { AudioSourceMode } from '../../../shared/types'
import { useInterview } from '../hooks/useInterview'
import { useInterviewStore } from '../store/interviewStore'

export function StatusBar(): React.JSX.Element {
  const {
    isCapturing,
    isSpeaking,
    isCandidateSpeaking,
    isGenerating,
    isProcessingScreenshot,
    error,
    settings,
    startInterview,
    stopInterview,
    captureAndAnalyzeScreenshot,
    cancelScreenshotAnalysis,
    answers,
    currentAnswer,
    clearHistory
  } = useInterview()
  const updateSettings = useInterviewStore((s) => s.updateSettings)

  const currentMode: AudioSourceMode = settings.audioConfig?.mode || 'system'

  const handleModeChange = async (mode: AudioSourceMode): Promise<void> => {
    const nextAudio = { ...settings.audioConfig, mode }
    updateSettings({ audioConfig: nextAudio })
    await window.api.updateSettings({ audioConfig: nextAudio })
  }

  const getStatusText = (): string => {
    if (error) return 'Error'
    if (isProcessingScreenshot) return 'Analyzing screenshot...'
    if (isGenerating) return 'Generating answer...'
    if (isCandidateSpeaking) return 'You speaking (turn paused)'
    if (isSpeaking) return 'Interviewer speaking...'
    if (isCapturing) {
      if (currentMode === 'both') return 'Dual Audio (System + Mic VAD)'
      if (currentMode === 'microphone') return 'Microphone Active'
      return 'System Audio Active'
    }
    return ''
  }

  const getStatusColor = (): string => {
    if (error) return 'text-red-400'
    if (isProcessingScreenshot) return 'text-orange-400'
    if (isGenerating) return 'text-purple-400'
    if (isCandidateSpeaking) return 'text-amber-300'
    if (isSpeaking) return 'text-green-400 font-semibold'
    if (isCapturing) return 'text-blue-400'
    return 'text-dark-400'
  }

  const hasContent = answers.length > 0 || currentAnswer

  return (
    <div data-interactive="true" className="px-3 py-1 bg-dark-850 border-b border-dark-700">
      <div className="flex items-center justify-between gap-2 min-h-[32px]">
        {/* Status Indicator */}
        <div className="flex items-center gap-2 min-w-0 flex-1">
          {isCapturing && (
            <div className="relative flex-shrink-0">
              {currentMode === 'microphone' ? (
                <Mic className={`w-4 h-4 ${isSpeaking ? 'text-green-400' : 'text-blue-400'}`} />
              ) : (
                <Volume2 className={`w-4 h-4 ${isSpeaking ? 'text-green-400' : 'text-blue-400'}`} />
              )}
              {isSpeaking && (
                <span className="absolute -top-0.5 -right-0.5 w-1.5 h-1.5 rounded-full animate-ping bg-green-400" />
              )}
            </div>
          )}
          {getStatusText() && (
            <span className={`text-xs font-medium ${getStatusColor()} truncate`}>
              {getStatusText()}
            </span>
          )}
        </div>

        {/* Actions */}
        <div className="flex items-center gap-1.5 flex-shrink-0">
          {!isCapturing && (
            <select
              value={currentMode}
              onChange={(e) => handleModeChange(e.target.value as AudioSourceMode)}
              className="px-2 py-1 pr-6 rounded-md text-[11px] bg-dark-800 border border-dark-700 text-dark-200 focus:outline-none focus:border-blue-500"
              title="Audio Capture Mode"
            >
              <option value="system">System</option>
              <option value="microphone">Mic</option>
              <option value="both">Both (VAD)</option>
            </select>
          )}

          {isProcessingScreenshot ? (
            <button
              onClick={cancelScreenshotAnalysis}
              className="px-2 py-1 rounded-md text-xs font-medium flex items-center gap-1 bg-orange-500/15 text-orange-300 border border-orange-500/30 hover:bg-orange-500/25"
              title="Cancel screenshot analysis"
            >
              <XCircle className="w-3.5 h-3.5" />
              <span>Cancel</span>
            </button>
          ) : (
            <>
              <button
                onClick={() => captureAndAnalyzeScreenshot('region')}
                disabled={isGenerating}
                className="px-2 py-1 rounded-md text-xs font-medium flex items-center gap-1 bg-dark-800 text-dark-300 hover:bg-dark-700 hover:text-dark-100 border border-dark-700 disabled:opacity-50"
                title="Capture selected screen region"
              >
                <Crop className="w-3.5 h-3.5" />
                <span>Region</span>
              </button>
              <button
                onClick={() => captureAndAnalyzeScreenshot('fullscreen')}
                disabled={isGenerating}
                className="p-1.5 rounded-md text-xs font-medium bg-dark-800 text-dark-300 hover:bg-dark-700 hover:text-dark-100 border border-dark-700 disabled:opacity-50"
                title="Capture full screen"
              >
                <Camera className="w-3.5 h-3.5" />
              </button>
            </>
          )}

          {isCapturing && (
            <button
              onClick={() => window.api.reconnectStt()}
              className="p-1.5 rounded-md text-xs bg-dark-800 text-dark-300 hover:bg-dark-700 hover:text-emerald-300 border border-dark-700"
              title="Reconnect STT stream without ending session"
            >
              <RefreshCw className="w-3.5 h-3.5" />
            </button>
          )}

          <button
            onClick={isCapturing ? stopInterview : () => startInterview(currentMode)}
            disabled={isProcessingScreenshot}
            className={`px-2.5 py-1 rounded-md text-xs font-medium transition-all flex items-center gap-1.5 disabled:opacity-50 ${
              isCapturing
                ? 'bg-red-500/15 text-red-400 hover:bg-red-500/25 border border-red-500/30'
                : 'bg-blue-600 hover:bg-blue-500 text-white border border-blue-500/40 shadow-sm'
            }`}
          >
            {isGenerating && !isCapturing ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Working</span>
              </>
            ) : isCapturing ? (
              <>
                <Square className="w-3.5 h-3.5" />
                <span>Stop</span>
              </>
            ) : (
              <>
                <Play className="w-3.5 h-3.5" />
                <span>Start</span>
              </>
            )}
          </button>

          {hasContent && (
            <button
              onClick={clearHistory}
              className="p-1.5 text-dark-400 hover:text-red-400 hover:bg-red-500/10 rounded transition-colors"
              title="Clear session answers"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="mt-1.5 mb-1 flex items-center gap-2 text-xs text-red-400 bg-red-500/10 px-2.5 py-1.5 rounded-md border border-red-500/20">
          <AlertCircle className="w-3.5 h-3.5 flex-shrink-0" />
          <span className="truncate">{error}</span>
        </div>
      )}
    </div>
  )
}
