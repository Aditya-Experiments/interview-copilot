import { app, clipboard, desktopCapturer, ipcMain } from 'electron'
import { randomUUID } from 'crypto'
import {
  AnswerEntry,
  AppSettings,
  CropBounds,
  DocumentKind,
  PracticeConfig,
  ScreenPreviewData,
  ShortcutConfig,
  TranscriptEntry
} from '../../shared/types'
import { DeepgramService } from '../services/deepgramService'
import { HistoryManager } from '../services/historyManager'
import { LocalKnowledgeBase } from '../services/knowledgeBase'
import { logService } from '../services/logService'
import { OpenAIService } from '../services/openaiService'
import { permissionService } from '../services/permissionService'
import { PracticeService } from '../services/practiceService'
import { QuestionDetector } from '../services/questionDetector'
import { ScreenshotService } from '../services/screenshotService'
import { SettingsManager } from '../services/settingsManager'
import { SessionManager } from '../services/sessionManager'
import { shortcutManager } from '../services/shortcutManager'
import { updateService } from '../services/updateService'
import { VisionService } from '../services/visionService'
import { WhisperService } from '../services/whisperService'
import { WindowController } from '../services/windowController'

let whisperService: WhisperService | null = null
let deepgramService: DeepgramService | null = null
let activeSttService: DeepgramService | WhisperService | null = null
let openaiService: OpenAIService | null = null
let questionDetector: QuestionDetector | null = null
let settingsManager: SettingsManager | null = null
let historyManager: HistoryManager | null = null
let sessionManager: SessionManager | null = null
let knowledgeBase: LocalKnowledgeBase | null = null
let practiceService: PracticeService | null = null
let screenshotService: ScreenshotService | null = null
let windowController: WindowController | null = null
let reconfigureDisplayMedia: (() => void) | null = null

let isCapturing = false
let utteranceDebounceTimer: NodeJS.Timeout | null = null
let activeVisionAbort: AbortController | null = null
let lastQuestionStartTime = 0
let unsubLogs: (() => void) | null = null
let unsubUpdates: (() => void) | null = null

export function sendAppLog(
  level: 'info' | 'warn' | 'error' | 'success',
  source: string,
  message: string
): void {
  logService.log(level, source, message)
}

function resolveContext(query: string): string {
  const settings = settingsManager?.getSettings()
  if (!settings) return ''
  if (settings.activeProfileId && knowledgeBase) {
    return knowledgeBase.buildContextSnippet(
      settings.activeProfileId,
      query,
      settings.resumeDescription
    )
  }
  return settings.resumeDescription || ''
}

function buildOpenAIConfig(settings: AppSettings) {
  return {
    groqApiKeys: settings.groqApiKeys,
    geminiApiKeys: settings.geminiApiKeys,
    openaiApiKeys: settings.openaiApiKeys,
    customApiKeys: settings.customApiKeys,
    customBaseUrl: settings.customBaseUrl,
    customModel: settings.customModel,
    apiKey: settings.openaiApiKey,
    groqApiKey: settings.groqApiKey,
    geminiApiKey: settings.geminiApiKey,
    model: settings.openaiModel,
    openaiModel: settings.openaiModel,
    groqModel: settings.groqModel,
    geminiModel: settings.geminiModel,
    resumeDescription: settings.resumeDescription,
    llmProvider: settings.llmProvider,
    visionProvider: settings.visionProvider,
    codingLanguage: settings.codingLanguage,
    contextResolver: resolveContext
  }
}

/**
 * Single factory ensuring OpenAIService always has fresh keys and consistent listeners
 * whether triggered by audio capture, screenshot solving, or mock practice.
 */
function ensureOpenAIService(settings: AppSettings): OpenAIService {
  const cfg = buildOpenAIConfig(settings)
  if (!openaiService) {
    openaiService = new OpenAIService(cfg)
    openaiService.on(
      'questionConfirmed',
      (ctx: { question: string; category?: string; isContinuation?: boolean }) => {
        windowController?.broadcast('question-detected', {
          text: ctx.question,
          category: ctx.category || 'conceptual',
          confidence: 1.0,
          questionType: 'direct',
          isContinuation: ctx.isContinuation
        })
      }
    )
    openaiService.on('stream', (chunk: string) => {
      windowController?.broadcast('answer-stream', chunk)
    })
    openaiService.on('warn', (warnMsg: string) => {
      sendAppLog('warn', 'Failover', warnMsg)
    })
    openaiService.on('complete', (answer: string, meta?: { engine?: string }) => {
      const latencyMs = lastQuestionStartTime > 0 ? Date.now() - lastQuestionStartTime : undefined
      lastQuestionStartTime = 0
      sendAppLog(
        'success',
        'AI',
        `Generated answer (${answer.length} chars${meta?.engine ? `, ${meta.engine}` : ''}${latencyMs ? `, ${latencyMs}ms` : ''})`
      )
      windowController?.broadcast('answer-complete', answer, {
        latencyMs,
        engine: meta?.engine
      })
    })
  } else {
    openaiService.updateConfig(cfg)
  }
  return openaiService
}

async function performScreenshotAnalysis(
  imageData: string
): Promise<{
  success: boolean
  isQuestion?: boolean
  questionText?: string
  questionType?: 'leetcode' | 'system-design' | 'other'
  error?: string
  message?: string
}> {
  const settings = settingsManager?.getSettings()
  if (!settings || !settingsManager?.hasApiKeys()) {
    const msg = 'API key not configured. Please add an API key in Settings.'
    windowController?.broadcast('answer-error', msg)
    return { success: false, error: msg }
  }

  activeVisionAbort?.abort()
  activeVisionAbort = new AbortController()
  const signal = activeVisionAbort.signal

  try {
    interface VisionAttempt {
      provider: 'groq' | 'gemini' | 'openai' | 'custom'
      key: string
      model: string
      baseURL?: string
    }
    const attempts: VisionAttempt[] = []
    const groqKey = settings.groqApiKeys[0] || ''
    const geminiKey = settings.geminiApiKeys[0] || ''
    const openaiKey = settings.openaiApiKeys[0] || ''
    const customReady = Boolean(settings.customBaseUrl.trim() && settings.customModel.trim())

    const byProvider: Record<VisionAttempt['provider'], VisionAttempt | null> = {
      groq: groqKey
        ? { provider: 'groq', key: groqKey, model: settings.groqModel || 'qwen/qwen3.8-27b' }
        : null,
      gemini: geminiKey
        ? { provider: 'gemini', key: geminiKey, model: settings.geminiModel || 'gemini-3.8-flash' }
        : null,
      openai: openaiKey
        ? { provider: 'openai', key: openaiKey, model: settings.openaiModel || 'gpt-4o-mini' }
        : null,
      custom: customReady
        ? {
            provider: 'custom',
            key: settings.customApiKeys[0] || 'local',
            model: settings.customModel,
            baseURL: settings.customBaseUrl
          }
        : null
    }

    const order: VisionAttempt['provider'][] =
      settings.visionProvider === 'groq'
        ? ['groq', 'gemini', 'openai', 'custom']
        : settings.visionProvider === 'openai'
          ? ['openai', 'gemini', 'groq', 'custom']
          : settings.visionProvider === 'custom'
            ? ['custom', 'gemini', 'groq', 'openai']
            : ['gemini', 'groq', 'openai', 'custom']

    for (const p of order) {
      const a = byProvider[p]
      if (a) attempts.push(a)
    }

    if (attempts.length === 0) {
      const errorMsg =
        'Screenshot solving requires a vision-capable AI key (Gemini, Groq, OpenAI, or Custom endpoint).'
      windowController?.broadcast('answer-error', errorMsg)
      return { success: false, error: errorMsg }
    }

    const llm = ensureOpenAIService(settings)
    lastQuestionStartTime = Date.now()
    sendAppLog('info', 'Vision', `Analyzing screenshot with ${attempts[0].provider.toUpperCase()}...`)

    let analysis: Awaited<ReturnType<VisionService['analyzeScreenshot']>> | null = null
    let lastErr: unknown = null

    for (const attempt of attempts) {
      if (signal.aborted) return { success: false, error: 'Analysis canceled' }
      try {
        const vision = new VisionService({
          provider: attempt.provider,
          apiKey: attempt.key,
          model: attempt.model,
          baseURL: attempt.baseURL
        })
        analysis = await vision.analyzeScreenshot(imageData, signal)
        break
      } catch (err: any) {
        if (signal.aborted || err?.name === 'AbortError') {
          return { success: false, error: 'Analysis canceled' }
        }
        lastErr = err
        sendAppLog('warn', 'Vision', `${attempt.provider} vision failed: ${err?.message || 'error'}. Trying fallback...`)
      }
    }

    if (!analysis) {
      throw lastErr || new Error('Screenshot analysis failed on all configured providers')
    }

    if (analysis.isQuestion || (analysis.confidence ?? 0) >= 0.3) {
      const questionText = analysis.questionText?.trim() || 'Interview question from screenshot'
      windowController?.broadcast('question-detected-from-image', {
        text: questionText,
        questionType: analysis.questionType || 'other',
        confidence: analysis.confidence
      })
      await llm.generateSolutionFromImage(
        imageData,
        analysis.questionText && analysis.questionText.trim().length > 10
          ? questionText
          : undefined,
        analysis.questionType || 'other',
        signal
      )
      return {
        success: true,
        isQuestion: true,
        questionText,
        questionType: analysis.questionType || 'other'
      }
    }

    const message =
      'No interview question detected in the screenshot. Make sure the prompt is clearly framed and try again.'
    windowController?.broadcast('screenshot-no-question', { message })
    return { success: true, isQuestion: false, message }
  } catch (err: any) {
    if (signal.aborted || err?.name === 'AbortError') {
      return { success: false, error: 'Analysis canceled' }
    }
    const msg = err instanceof Error ? err.message : 'Failed to analyze screenshot'
    sendAppLog('error', 'Vision', msg)
    windowController?.broadcast('answer-error', msg)
    return { success: false, error: msg }
  } finally {
    if (activeVisionAbort?.signal === signal) {
      activeVisionAbort = null
    }
  }
}

export function initializeIpcHandlers(
  controller: WindowController,
  manager: SettingsManager,
  onDisplayMediaConfigChanged?: () => void
): void {
  windowController = controller
  settingsManager = manager
  reconfigureDisplayMedia = onDisplayMediaConfigChanged || null
  historyManager = new HistoryManager()
  sessionManager = new SessionManager()
  knowledgeBase = new LocalKnowledgeBase()
  practiceService = new PracticeService()
  questionDetector = new QuestionDetector()
  screenshotService = new ScreenshotService(controller.getOverlayWindow() || undefined, controller)

  // Forward all redacted logs to both windows
  unsubLogs = logService.subscribe((entry) => {
    windowController?.broadcast('app-log', entry)
  })
  unsubUpdates = updateService.subscribe((state) => {
    windowController?.broadcast('update-state', state)
  })

  // ─── Settings & App Info ───
  ipcMain.handle('get-settings', () => settingsManager?.getSettings())
  ipcMain.handle('get-settings-snapshot', () => settingsManager?.getSnapshot())

  ipcMain.handle('update-settings', (_event, updates: Partial<AppSettings>) => {
    const prev = settingsManager?.getSettings()
    const next = settingsManager!.updateSettings(updates)

    if (openaiService) {
      openaiService.updateConfig(buildOpenAIConfig(next))
    }

    if (updates.alwaysOnTop !== undefined) {
      windowController?.setAlwaysOnTop(next.alwaysOnTop)
    }
    if (updates.windowOpacity !== undefined) {
      windowController?.setOpacity(next.windowOpacity)
    }
    if (updates.hideDockIcon !== undefined) {
      windowController?.applyDockVisibility(next.hideDockIcon)
    }
    if (updates.hideDashboardFromCapture !== undefined) {
      windowController?.setHideDashboardFromCapture(next.hideDashboardFromCapture)
    }
    if (
      updates.audioConfig?.useSystemPicker !== undefined &&
      updates.audioConfig.useSystemPicker !== prev?.audioConfig.useSystemPicker
    ) {
      reconfigureDisplayMedia?.()
    }
    if (updates.autoStart !== undefined && app.isPackaged) {
      try {
        app.setLoginItemSettings({ openAtLogin: Boolean(next.autoStart) })
      } catch {
        // unsupported on some Linux setups
      }
    }

    windowController?.broadcast('settings-updated', next)
    return next
  })

  ipcMain.handle('has-api-keys', () => settingsManager?.hasApiKeys() ?? false)
  ipcMain.handle('get-app-version', () => app.getVersion())

  ipcMain.handle('fetch-openai-models', async (_event, apiKey: string) => {
    try {
      const trimmedKey = (apiKey || '').trim()
      if (!trimmedKey) throw new Error('API key is required')

      if (trimmedKey.startsWith('gsk_')) {
        const defaults = [
          { id: 'qwen/qwen3.8-27b', name: 'Qwen 3.8 27B (Groq LPU)' },
          { id: 'openai/gpt-oss-20b', name: 'GPT-OSS 20B (Groq LPU)' },
          { id: 'openai/gpt-oss-120b', name: 'GPT-OSS 120B (Groq Reasoning)' },
          { id: 'llama-3.3-70b-versatile', name: 'Llama 3.3 70B Versatile' },
          { id: 'llama-3.1-8b-instant', name: 'Llama 3.1 8B Instant' }
        ]
        try {
          const OpenAI = (await import('openai')).default
          const client = new OpenAI({ apiKey: trimmedKey, baseURL: 'https://api.groq.com/openai/v1' })
          const res = await client.models.list()
          const filtered = res.data
            .filter((m) => !m.id.includes('whisper') && !m.id.includes('prompt-guard'))
            .map((m) => ({ id: m.id, name: `${m.id} (Groq LPU)` }))
          if (filtered.length > 0) return { success: true, models: filtered }
        } catch {
          // fallback
        }
        return { success: true, models: defaults }
      }

      if (
        trimmedKey.startsWith('sk-') ||
        trimmedKey.startsWith('ghp_') ||
        trimmedKey.startsWith('github_pat_')
      ) {
        const isGitHub = trimmedKey.startsWith('ghp_') || trimmedKey.startsWith('github_pat_')
        const OpenAI = (await import('openai')).default
        const client = new OpenAI({
          apiKey: trimmedKey,
          baseURL: isGitHub ? 'https://models.inference.ai.azure.com' : undefined
        })
        try {
          const res = await client.models.list()
          const models = res.data
            .filter((m) => m.id.includes('gpt') || m.id.startsWith('o1') || m.id.startsWith('o3'))
            .map((m) => ({ id: m.id, name: m.id }))
          if (models.length > 0) return { success: true, models }
        } catch {
          // fallback
        }
        return {
          success: true,
          models: [
            { id: 'gpt-4o-mini', name: 'GPT-4o Mini' },
            { id: 'gpt-4o', name: 'GPT-4o' },
            { id: 'o1-mini', name: 'o1-mini' },
            { id: 'o3-mini', name: 'o3-mini' }
          ]
        }
      }

      const geminiDefaults = [
        { id: 'gemini-3.8-flash', name: 'Gemini 3.8 Flash' },
        { id: 'gemini-3.5-flash-lite', name: 'Gemini 3.5 Flash Lite' },
        { id: 'gemini-3.1-flash-lite', name: 'Gemini 3.1 Flash Lite' }
      ]
      try {
        const resp = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models?key=${trimmedKey}`
        )
        if (resp.ok) {
          const data = (await resp.json()) as {
            models?: Array<{ name: string; displayName?: string; supportedGenerationMethods?: string[] }>
          }
          const fetched = (data.models || [])
            .filter((m) => m.name.includes('gemini') && m.supportedGenerationMethods?.includes('generateContent'))
            .map((m) => {
              const id = m.name.replace('models/', '')
              return { id, name: m.displayName ? `${m.displayName} (${id})` : id }
            })
          if (fetched.length > 0) return { success: true, models: fetched }
        }
      } catch {
        // fallback
      }
      return { success: true, models: geminiDefaults }
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to fetch models',
        models: []
      }
    }
  })

  // ─── Audio Capture ───
  ipcMain.handle('start-capture', async () => {
    const settings = settingsManager?.getSettings()
    if (!settings || !settingsManager?.hasApiKeys()) {
      sendAppLog('error', 'System', 'API key not configured in Settings.')
      throw new Error('API key not configured. Please add an API key in Settings.')
    }

    try {
      if (activeSttService) {
        activeSttService.stop()
        activeSttService.removeAllListeners()
        activeSttService = null
        whisperService = null
        deepgramService = null
      }
      questionDetector?.removeAllListeners()

      const pauseThreshold = Math.max(800, settings.pauseThreshold || 1500)
      const whisperSilenceMs = Math.max(400, Math.min(2000, settings.whisperSilenceMs || 750))
      const deepgramModel = settings.deepgramModel || 'nova-3'
      const sttLang = settings.sttLanguage || 'auto'
      const keyterms =
        knowledgeBase?.getSttKeyterms(
          settings.activeProfileId,
          settings.sttKeyterms,
          settings.resumeDescription,
          40
        ) || []
      const groqKey = settings.groqApiKeys[0] || ''
      const openaiKey = settings.openaiApiKeys[0] || ''
      const geminiKey = settings.geminiApiKeys[0] || ''
      const deepgramKey = settings.deepgramApiKeys[0] || ''

      if (keyterms.length > 0) {
        sendAppLog('info', 'STT', `Loaded ${keyterms.length} vocabulary keyterms for accuracy boost`)
      }

      if (settings.sttProvider === 'deepgram' && deepgramKey) {
        sendAppLog('info', 'STT', `Initializing Deepgram ${deepgramModel} WebSocket (lang: ${sttLang})...`)
        deepgramService = new DeepgramService({
          apiKey: deepgramKey,
          model: deepgramModel,
          language: sttLang === 'auto' ? 'multi' : sttLang,
          endpointing: pauseThreshold,
          utteranceEndMs: pauseThreshold,
          keyterms
        })
        activeSttService = deepgramService
      } else if (settings.sttProvider === 'gemini' && geminiKey) {
        sendAppLog('info', 'STT', `Initializing Gemini Audio STT (lang: ${sttLang}, silence: ${whisperSilenceMs}ms)...`)
        whisperService = new WhisperService({
          apiKey: geminiKey,
          language: sttLang,
          silenceThresholdMs: whisperSilenceMs,
          keyterms
        })
        activeSttService = whisperService
      } else if (settings.sttProvider === 'openai' && openaiKey) {
        sendAppLog('info', 'STT', `Initializing OpenAI Whisper STT (lang: ${sttLang}, silence: ${whisperSilenceMs}ms)...`)
        whisperService = new WhisperService({
          apiKey: openaiKey,
          model: 'whisper-1',
          language: sttLang,
          silenceThresholdMs: whisperSilenceMs,
          keyterms
        })
        activeSttService = whisperService
      } else if (groqKey) {
        sendAppLog('info', 'STT', `Initializing Groq Whisper (whisper-large-v3, lang: ${sttLang}, silence: ${whisperSilenceMs}ms)...`)
        whisperService = new WhisperService({
          apiKey: groqKey,
          model: 'whisper-large-v3',
          language: sttLang,
          silenceThresholdMs: whisperSilenceMs,
          keyterms
        })
        activeSttService = whisperService
      } else if (deepgramKey) {
        deepgramService = new DeepgramService({
          apiKey: deepgramKey,
          model: deepgramModel,
          language: sttLang === 'auto' ? 'multi' : sttLang,
          endpointing: pauseThreshold,
          utteranceEndMs: pauseThreshold,
          keyterms
        })
        activeSttService = deepgramService
      } else if (geminiKey) {
        whisperService = new WhisperService({
          apiKey: geminiKey,
          language: sttLang,
          silenceThresholdMs: whisperSilenceMs,
          keyterms
        })
        activeSttService = whisperService
      } else if (openaiKey) {
        whisperService = new WhisperService({
          apiKey: openaiKey,
          model: 'whisper-1',
          language: sttLang,
          silenceThresholdMs: whisperSilenceMs,
          keyterms
        })
        activeSttService = whisperService
      } else {
        throw new Error('No STT API key configured (Groq, Deepgram, Gemini, or OpenAI).')
      }

      const llm = ensureOpenAIService(settings)
      const activeProfile = settings.activeProfileId
        ? knowledgeBase?.getProfile(settings.activeProfileId)
        : undefined
      sessionManager?.startSession({
        profileId: activeProfile?.id,
        profileName: activeProfile?.name,
        mode: 'live'
      })

      activeSttService.on('transcript', (event) => {
        const entry: TranscriptEntry = {
          id: randomUUID(),
          text: event.text,
          timestamp: Date.now(),
          isFinal: Boolean(event.isFinal),
          speaker: 'interviewer'
        }
        sendAppLog('info', 'STT', `[${event.isFinal ? 'FINAL' : 'LIVE'}] ${event.text}`)
        questionDetector?.addTranscript(event.text, event.isFinal)
        if (event.isFinal) {
          sessionManager?.addTranscript(entry)
        }
        windowController?.broadcast('transcript', { ...event, timestamp: entry.timestamp, speaker: 'interviewer' })

        // Do NOT add a redundant 1.5s debounce if Whisper already segmented on silence
        if (!event.alreadySegmented) {
          if (utteranceDebounceTimer) clearTimeout(utteranceDebounceTimer)
          utteranceDebounceTimer = setTimeout(() => {
            sendAppLog('info', 'Audio', 'Utterance pause detected')
            questionDetector?.onUtteranceEnd()
          }, pauseThreshold)
        }
      })

      activeSttService.on('utteranceEnd', (meta?: { alreadySegmented?: boolean }) => {
        const timeSinceSpeech = questionDetector
          ? Date.now() - questionDetector.getLastTranscriptTime()
          : 2000
        const minSilenceRequired = Math.max(800, pauseThreshold - 200)

        if (meta?.alreadySegmented || timeSinceSpeech >= minSilenceRequired) {
          if (utteranceDebounceTimer) {
            clearTimeout(utteranceDebounceTimer)
            utteranceDebounceTimer = null
          }
          questionDetector?.onUtteranceEnd()
        }
        windowController?.broadcast('utterance-end')
      })

      activeSttService.on('speechStarted', () => {
        if (utteranceDebounceTimer) {
          clearTimeout(utteranceDebounceTimer)
          utteranceDebounceTimer = null
        }
        windowController?.broadcast('speech-started')
      })

      activeSttService.on('started', () => {
        sendAppLog('success', 'STT', 'STT engine connected and listening')
      })

      activeSttService.on('reconnecting', (info?: { attempt: number; delayMs: number }) => {
        sendAppLog(
          'warn',
          'STT',
          `Connection dropped — reconnecting STT (attempt ${info?.attempt ?? 1}${info?.delayMs ? `, in ${info.delayMs}ms` : ''})...`
        )
      })

      activeSttService.on('error', (error: unknown) => {
        const msg = error instanceof Error ? error.message : String(error)
        sendAppLog('error', 'STT', msg)
        windowController?.broadcast('capture-error', msg)
      })

      questionDetector?.on('questionDetected', async (detection) => {
        sendAppLog('info', 'Turn', `Turn captured: "${detection.text}"`)
        lastQuestionStartTime = Date.now()
        try {
          sendAppLog('info', 'AI', `Generating answer for: "${detection.text.slice(0, 60)}..."`)
          await llm.generateAnswer(detection.text, detection.category, {
            previousTurn: detection.previousTurn
          })
        } catch (error) {
          const errMsg = error instanceof Error ? error.message : String(error)
          if (!errMsg.toLowerCase().includes('abort')) {
            sendAppLog('error', 'AI', `Answer error: ${errMsg}`)
            windowController?.broadcast('answer-error', errMsg)
          }
        }
      })

      await activeSttService.start()
      isCapturing = true
      windowController?.setCapturing(true)
      if (settings.autoHideDashboardOnStart ?? true) {
        windowController?.hideDashboard()
      }
      windowController?.updateTrayMenu(true)
      windowController?.broadcast('capture-status-changed', true)
      sendAppLog('success', 'System', 'Audio capture active')
      return { success: true }
    } catch (error: any) {
      isCapturing = false
      windowController?.setCapturing(false)
      windowController?.updateTrayMenu(false)
      const msg = error?.message || error?.error?.message || 'Failed to start capture'
      sendAppLog('error', 'System', `Failed to start capture: ${msg}`)
      throw new Error(msg)
    }
  })

  ipcMain.handle('stop-capture', async () => {
    isCapturing = false
    windowController?.setCapturing(false)
    windowController?.updateTrayMenu(false)
    if (utteranceDebounceTimer) {
      clearTimeout(utteranceDebounceTimer)
      utteranceDebounceTimer = null
    }
    if (activeSttService) {
      activeSttService.stop()
      activeSttService.removeAllListeners()
      activeSttService = null
      whisperService = null
      deepgramService = null
    }
    openaiService?.abortActiveGeneration()
    questionDetector?.removeAllListeners()
    questionDetector?.clearBuffer()
    sessionManager?.endSession()
    windowController?.broadcast('capture-status-changed', false)
    windowController?.broadcast('sessions-updated')
    sendAppLog('info', 'System', 'Audio capture stopped')
    return { success: true }
  })

  ipcMain.handle('get-capture-status', () => isCapturing)

  ipcMain.handle('reconnect-stt', async () => {
    try {
      if (!isCapturing || !activeSttService) {
        return { success: false, error: 'No active capture session.' }
      }
      if (deepgramService) {
        await deepgramService.forceReconnect()
        sendAppLog('success', 'STT', 'Deepgram WebSocket reconnected manually')
        return { success: true }
      }
      if (whisperService) {
        whisperService.stop()
        whisperService.start()
        sendAppLog('success', 'STT', 'Whisper audio buffer reset and listening')
        return { success: true }
      }
      return { success: false, error: 'No STT engine active.' }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to reconnect STT'
      sendAppLog('error', 'STT', msg)
      return { success: false, error: msg }
    }
  })

  ipcMain.on('audio-data', (_event, audioData: ArrayBuffer) => {
    if (activeSttService && isCapturing) {
      activeSttService.addAudioData(audioData)
    }
  })

  ipcMain.on('candidate-speaking-state', (_event, isSpeaking: boolean, wasAnswer?: boolean) => {
    questionDetector?.setCandidateSpeaking(isSpeaking)
    windowController?.broadcast('candidate-speaking', isSpeaking)
    if (isSpeaking) {
      sendAppLog('info', 'Candidate', 'Candidate speaking (VAD active)')
    } else if (wasAnswer !== false) {
      questionDetector?.turnBoundaryReset()
      sendAppLog('info', 'Turn', 'Candidate finished speaking — turn boundary reset')
    }
  })

  ipcMain.handle('reset-turn-boundary', () => {
    questionDetector?.turnBoundaryReset()
    return { success: true }
  })

  ipcMain.handle('get-audio-sources', async () => {
    const sources = await desktopCapturer.getSources({
      types: ['screen', 'window'],
      fetchWindowIcons: true
    })
    return sources.map((source) => ({
      id: source.id,
      name: source.name,
      thumbnail: source.thumbnail.toDataURL()
    }))
  })

  // ─── Permissions ───
  ipcMain.handle('permissions-get', () => permissionService.getStatus())
  ipcMain.handle('permissions-request-mic', () => permissionService.requestMicrophone())
  ipcMain.handle('permissions-open-settings', (_event, kind: 'microphone' | 'screen' | 'audio') =>
    permissionService.openSystemSettings(kind)
  )

  // ─── Shortcuts ───
  ipcMain.handle('shortcuts-get', () => shortcutManager.getShortcuts())
  ipcMain.handle('shortcuts-update', (_event, next: ShortcutConfig) => {
    const res = shortcutManager.registerAll(next)
    if (res.success) {
      settingsManager?.updateSettings({ shortcuts: res.shortcuts })
      windowController?.broadcast('settings-updated', settingsManager?.getSettings())
    }
    return res
  })
  ipcMain.handle('shortcuts-reset', () => {
    const res = shortcutManager.resetDefaults()
    settingsManager?.updateSettings({ shortcuts: res.shortcuts })
    windowController?.broadcast('settings-updated', settingsManager?.getSettings())
    return res
  })

  // ─── Window Controls & Multi-Window ───
  ipcMain.handle('set-always-on-top', (_event, value: boolean) => {
    const applied = windowController?.setAlwaysOnTop(Boolean(value)) ?? Boolean(value)
    settingsManager?.setSetting('alwaysOnTop', applied)
    windowController?.broadcast('settings-updated', settingsManager?.getSettings())
    return applied
  })

  ipcMain.handle('set-window-opacity', (_event, value: number) => {
    const applied = windowController?.setOpacity(value) ?? Math.max(0.15, Math.min(1, value))
    return applied
  })

  ipcMain.handle('minimize-window', () => windowController?.getOverlayWindow()?.minimize())
  ipcMain.handle('close-window', () => windowController?.getOverlayWindow()?.close())
  ipcMain.handle('set-click-through-mode', (_event, enabled: boolean) => {
    return windowController?.setClickThrough(Boolean(enabled)) ?? Boolean(enabled)
  })
  ipcMain.handle('set-ignore-mouse-events', (_event, ignore: boolean, forward?: boolean) => {
    windowController?.setMousePassthrough(Boolean(ignore), forward ?? true)
    return true
  })
  ipcMain.handle('open-dashboard', (_event, tab?: string) => {
    windowController?.openDashboard(tab)
    return true
  })

  // ─── Logs & Diagnostics ───
  ipcMain.handle(
    'send-renderer-log',
    (_event, log: { level: 'info' | 'warn' | 'error' | 'success'; source: string; message: string }) => {
      sendAppLog(log.level, log.source, log.message)
      return true
    }
  )
  ipcMain.handle('logs-get-recent', () => logService.getRecentLogs())
  ipcMain.handle('logs-clear', () => {
    logService.clearMemoryLogs()
    return true
  })
  ipcMain.handle('logs-open-dir', () => {
    logService.openLogDirectory()
    return true
  })
  ipcMain.handle('logs-export-zip', () =>
    logService.exportDiagnosticsZip(permissionService.getStatus(), {
      storageBackend: settingsManager?.getStorageBackend(),
      sttProvider: settingsManager?.getSettings().sttProvider,
      llmProvider: settingsManager?.getSettings().llmProvider,
      visionProvider: settingsManager?.getSettings().visionProvider,
      audioMode: settingsManager?.getSettings().audioConfig.mode
    })
  )

  // ─── Conversation, History & Sessions ───
  ipcMain.handle('clear-history', () => {
    openaiService?.abortActiveGeneration()
    activeVisionAbort?.abort()
    openaiService?.clearHistory()
    return { success: true }
  })
  ipcMain.handle('get-history', () => historyManager?.getHistory() || [])
  ipcMain.handle('save-history-entry', (_event, entry: AnswerEntry) => {
    historyManager?.addEntry(entry)
    sessionManager?.addAnswer(entry)
    windowController?.broadcast('sessions-updated')
    return { success: true }
  })
  ipcMain.handle('save-history-entries', (_event, entries: AnswerEntry[]) => {
    historyManager?.addEntries(entries)
    return { success: true }
  })
  ipcMain.handle('clear-saved-history', () => {
    historyManager?.clearHistory()
    return { success: true }
  })
  ipcMain.handle('delete-history-entry', (_event, id: string) => {
    historyManager?.deleteEntry(id)
    return { success: true }
  })

  ipcMain.handle('sessions-list', () => sessionManager?.listSessions() || [])
  ipcMain.handle('sessions-get', (_event, id: string) => sessionManager?.getSession(id) || null)
  ipcMain.handle('sessions-delete', (_event, id: string) => {
    const ok = sessionManager?.deleteSession(id) ?? false
    windowController?.broadcast('sessions-updated')
    return ok
  })
  ipcMain.handle('sessions-export', (_event, id: string, format: 'markdown' | 'json') =>
    sessionManager?.exportSession(id, format) ?? { success: false, error: 'Unavailable' }
  )

  // ─── Clipboard ───
  ipcMain.handle('write-to-clipboard', (_event, text: string) => {
    try {
      clipboard.writeText(text)
      return { success: true }
    } catch (error) {
      return { success: false, error: error instanceof Error ? error.message : 'Clipboard failed' }
    }
  })

  // ─── Screenshots, Region Selection & Preview ───
  ipcMain.handle('capture-screenshot', async () => {
    const win = windowController?.getOverlayWindow() || undefined
    if (win) screenshotService?.setWindow(win)
    const result = (await screenshotService?.captureActiveWindow()) ?? {
      success: false,
      error: 'Screenshot service unavailable'
    }
    if (result.success && result.imageData) {
      windowController?.broadcast('screenshot-captured', { imageData: result.imageData })
    }
    return result
  })

  ipcMain.handle('start-region-screenshot', async () => {
    const win = windowController?.getOverlayWindow() || undefined
    if (win) screenshotService?.setWindow(win)
    const result = (await screenshotService?.captureActiveWindow()) ?? {
      success: false,
      error: 'Screenshot service unavailable'
    }
    if (!result.success || !result.imageData) return result
    windowController?.openRegionSelector(result.imageData)
    return { success: true }
  })

  ipcMain.handle('region-get-payload', () => windowController?.getPendingRegionPayload() || null)
  ipcMain.handle('region-complete', (_event, bounds: CropBounds) => {
    windowController?.completeRegionSelection(bounds)
    return true
  })
  ipcMain.handle('region-cancel', () => {
    windowController?.cancelRegionSelection()
    return true
  })
  ipcMain.handle('crop-screenshot', (_event, rawImage: string, bounds: CropBounds) =>
    screenshotService?.cropImageData(rawImage, bounds) ?? {
      success: false,
      error: 'Screenshot service unavailable'
    }
  )

  ipcMain.handle('preview-open', (_event, data: ScreenPreviewData) => {
    windowController?.openScreenPreview(data)
    return true
  })
  ipcMain.handle('preview-get-payload', () => windowController?.getPendingPreviewPayload() || null)
  ipcMain.handle('preview-confirm', (_event, data: ScreenPreviewData) => {
    windowController?.closeScreenPreview()
    windowController?.getOverlayWindow()?.webContents.send('preview-analyze-confirmed', data)
    return true
  })
  ipcMain.handle('preview-dismiss', () => {
    windowController?.closeScreenPreview()
    return true
  })

  ipcMain.handle('analyze-screenshot', (_event, imageData: string) =>
    performScreenshotAnalysis(imageData)
  )
  ipcMain.handle('cancel-vision', () => {
    activeVisionAbort?.abort()
    openaiService?.abortActiveGeneration()
    return true
  })

  // ─── Knowledge Base ───
  ipcMain.handle('kb-list-profiles', () => knowledgeBase?.listProfiles() || [])
  ipcMain.handle(
    'kb-create-profile',
    (
      _event,
      input: { name: string; company?: string; role?: string; jobDescription?: string; resumeText?: string }
    ) => {
      const created = knowledgeBase!.createProfile(input)
      windowController?.broadcast('kb-updated')
      return created
    }
  )
  ipcMain.handle(
    'kb-update-profile',
    (
      _event,
      id: string,
      updates: { name?: string; company?: string; role?: string; jobDescription?: string; resumeText?: string }
    ) => {
      const updated = knowledgeBase?.updateProfile(id, updates) || null
      windowController?.broadcast('kb-updated')
      return updated
    }
  )
  ipcMain.handle('kb-delete-profile', (_event, id: string) => {
    const ok = knowledgeBase?.deleteProfile(id) ?? false
    if (settingsManager?.getSettings().activeProfileId === id) {
      settingsManager.updateSettings({ activeProfileId: '' })
      windowController?.broadcast('settings-updated', settingsManager.getSettings())
    }
    windowController?.broadcast('kb-updated')
    return ok
  })
  ipcMain.handle('kb-list-documents', (_event, profileId?: string) =>
    knowledgeBase?.listDocuments(profileId) || []
  )
  ipcMain.handle('kb-import-documents', async (_event, profileId: string, kind: DocumentKind) => {
    const res = await knowledgeBase!.pickAndImportDocuments(profileId, kind)
    windowController?.broadcast('kb-updated')
    return res
  })
  ipcMain.handle(
    'kb-add-note',
    (_event, input: { profileId: string; title: string; kind: DocumentKind; rawText: string }) => {
      const doc = knowledgeBase!.addDocument(input)
      windowController?.broadcast('kb-updated')
      return doc
    }
  )
  ipcMain.handle('kb-delete-document', (_event, id: string) => {
    const ok = knowledgeBase?.deleteDocument(id) ?? false
    windowController?.broadcast('kb-updated')
    return ok
  })
  ipcMain.handle('kb-search', (_event, profileId: string, query: string, limit?: number) =>
    knowledgeBase?.search(profileId, query, limit) || []
  )

  // ─── Mock / Practice Interviews ───
  const getLlmRunner = () => {
    const settings = settingsManager!.getSettings()
    const svc = ensureOpenAIService(settings)
    return {
      complete: (systemPrompt: string, userPrompt: string) =>
        svc.completeOnce(systemPrompt, userPrompt)
    }
  }

  ipcMain.handle('practice-get-recovery', () => practiceService?.getRecovery() || null)
  ipcMain.handle('practice-abandon', () => {
    practiceService?.abandonRecovery()
    return true
  })
  ipcMain.handle('practice-list-completed', () => practiceService?.listCompleted() || [])
  ipcMain.handle('practice-start', async (_event, config: PracticeConfig) => {
    const ctx = config.profileId
      ? knowledgeBase?.buildContextSnippet(config.profileId, `${config.interviewType} interview`) || ''
      : settingsManager?.getSettings().resumeDescription || ''
    return practiceService!.start(config, ctx, getLlmRunner())
  })
  ipcMain.handle('practice-submit', async (_event, userAnswer: string, durationMs: number) => {
    const recovery = practiceService?.getRecovery()
    const ctx = recovery?.config.profileId
      ? knowledgeBase?.buildContextSnippet(recovery.config.profileId, userAnswer) || ''
      : settingsManager?.getSettings().resumeDescription || ''
    return practiceService!.submitAnswer(userAnswer, durationMs, ctx, getLlmRunner())
  })
  ipcMain.handle('practice-advance', () => practiceService!.advance(getLlmRunner()))

  // ─── Auto-Updates ───
  ipcMain.handle('update-get-state', () => updateService.getState())
  ipcMain.handle('update-check', () => updateService.checkForUpdates())
  ipcMain.handle('update-download', () => updateService.downloadUpdate())
  ipcMain.handle('update-install', () => {
    updateService.installUpdate()
    return true
  })
}

export function cleanupIpcHandlers(): void {
  activeVisionAbort?.abort()
  activeVisionAbort = null
  if (utteranceDebounceTimer) {
    clearTimeout(utteranceDebounceTimer)
    utteranceDebounceTimer = null
  }
  if (activeSttService) {
    activeSttService.stop()
    activeSttService.removeAllListeners()
    activeSttService = null
    whisperService = null
    deepgramService = null
  }
  if (openaiService) {
    openaiService.abortActiveGeneration()
    openaiService.removeAllListeners()
    openaiService = null
  }
  sessionManager?.endSession()
  unsubLogs?.()
  unsubLogs = null
  unsubUpdates?.()
  unsubUpdates = null
  questionDetector = null
  settingsManager = null
  historyManager = null
  sessionManager = null
  knowledgeBase = null
  practiceService = null
  screenshotService = null
  windowController = null
  isCapturing = false
}
