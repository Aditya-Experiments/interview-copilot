import { create } from 'zustand'
import {
  AnswerEntry,
  AppLogEntry,
  AppSettings,
  DEFAULT_AUDIO_CONFIG,
  DEFAULT_SHORTCUTS,
  QuestionCategory,
  SecurityWarning,
  TranscriptEntry
} from '../../../shared/types'
import { ensureParagraphSeparation } from '../components/MarkdownRenderer'

export type { AnswerEntry, AppLogEntry, AppSettings, TranscriptEntry }

function makeId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
}

interface InterviewState {
  isCapturing: boolean
  isConnected: boolean
  isSpeaking: boolean
  isCandidateSpeaking: boolean
  isGenerating: boolean
  isProcessingScreenshot: boolean
  isClickThrough: boolean
  autoScrollChat: boolean

  transcripts: TranscriptEntry[]
  currentTranscript: string

  answers: AnswerEntry[]
  currentAnswer: string
  currentQuestion: string
  currentQuestionCategory?: QuestionCategory
  pendingSource: 'audio' | 'screenshot' | 'manual'

  settings: AppSettings
  securityWarning: SecurityWarning | null
  storageBackend: string
  showSettings: boolean
  showHistory: boolean
  showDevLogs: boolean
  logs: AppLogEntry[]
  error: string | null

  setCapturing: (isCapturing: boolean) => void
  setConnected: (isConnected: boolean) => void
  setSpeaking: (isSpeaking: boolean) => void
  setCandidateSpeaking: (isCandidateSpeaking: boolean) => void
  setGenerating: (isGenerating: boolean) => void
  setProcessingScreenshot: (processing: boolean) => void

  addTranscript: (entry: Omit<TranscriptEntry, 'id'> & { id?: string }) => void
  setCurrentTranscript: (text: string) => void
  clearTranscripts: () => void

  addAnswer: (entry: AnswerEntry) => void
  updateCurrentAnswer: (chunk: string) => void
  setCurrentQuestion: (
    question: string,
    category?: QuestionCategory,
    isContinuation?: boolean,
    source?: 'audio' | 'screenshot' | 'manual'
  ) => void
  finalizeAnswer: (meta?: { latencyMs?: number; engine?: string }) => Promise<void>
  clearAnswers: () => void

  setSettings: (settings: AppSettings) => void
  setSecurityMeta: (warning: SecurityWarning | null, backend: string) => void
  updateSettings: (updates: Partial<AppSettings>) => void
  setShowSettings: (show: boolean) => void
  setShowHistory: (show: boolean) => void

  setClickThrough: (value: boolean) => void
  toggleClickThrough: () => void
  setAutoScrollChat: (enabled: boolean) => void
  toggleAutoScrollChat: () => void

  setShowDevLogs: (show: boolean) => void
  setLogs: (logs: AppLogEntry[]) => void
  addLog: (log: AppLogEntry) => void
  clearLogs: () => void

  setError: (error: string | null) => void
  clearAll: () => void
}

const DEFAULT_SETTINGS: AppSettings = {
  sttProvider: 'groq',
  llmProvider: 'groq',
  visionProvider: 'gemini',
  codingLanguage: 'cpp',
  sttLanguage: 'auto',
  uiLanguage: 'en',
  groqApiKeys: [],
  geminiApiKeys: [],
  openaiApiKeys: [],
  deepgramApiKeys: [],
  customApiKeys: [],
  groqApiKey: '',
  geminiApiKey: '',
  openaiApiKey: '',
  deepgramApiKey: '',
  customApiKey: '',
  openaiModel: 'gpt-4o-mini',
  groqModel: 'qwen/qwen3.8-27b',
  geminiModel: 'gemini-3.5-flash-lite',
  deepgramModel: 'nova-3',
  whisperSilenceMs: 750,
  sttKeyterms: '',
  customBaseUrl: '',
  customModel: '',
  sessionOnlyKeys: false,
  alwaysOnTop: true,
  windowOpacity: 1.0,
  pauseThreshold: 1500,
  autoStart: false,
  hideDockIcon: false,
  hideDashboardFromCapture: true,
  autoHideDashboardOnStart: true,
  screenshotMode: 'region',
  showScreenPreview: true,
  resumeDescription: '',
  activeProfileId: '',
  audioConfig: { ...DEFAULT_AUDIO_CONFIG },
  shortcuts: { ...DEFAULT_SHORTCUTS }
}

export const useInterviewStore = create<InterviewState>((set, get) => ({
  isCapturing: false,
  isConnected: false,
  isSpeaking: false,
  isCandidateSpeaking: false,
  isGenerating: false,
  isProcessingScreenshot: false,
  isClickThrough: false,
  autoScrollChat: true,

  transcripts: [],
  currentTranscript: '',

  answers: [],
  currentAnswer: '',
  currentQuestion: '',
  currentQuestionCategory: undefined,
  pendingSource: 'audio',

  settings: DEFAULT_SETTINGS,
  securityWarning: null,
  storageBackend: '',
  showSettings: false,
  showHistory: false,
  showDevLogs: false,
  logs: [],
  error: null,

  setCapturing: (isCapturing) => set({ isCapturing }),
  setConnected: (isConnected) => set({ isConnected }),
  setSpeaking: (isSpeaking) => set({ isSpeaking }),
  setCandidateSpeaking: (isCandidateSpeaking) => set({ isCandidateSpeaking }),
  setGenerating: (isGenerating) => set({ isGenerating }),
  setProcessingScreenshot: (processing) => set({ isProcessingScreenshot: processing }),

  setClickThrough: (value) => set({ isClickThrough: value }),
  toggleClickThrough: () => set((state) => ({ isClickThrough: !state.isClickThrough })),
  setAutoScrollChat: (enabled) => set({ autoScrollChat: enabled }),
  toggleAutoScrollChat: () => set((state) => ({ autoScrollChat: !state.autoScrollChat })),

  setShowDevLogs: (show) => set({ showDevLogs: show }),
  setLogs: (logs) => set({ logs }),
  addLog: (log) =>
    set((state) => ({
      logs: [...state.logs.slice(-499), log]
    })),
  clearLogs: () => set({ logs: [] }),

  addTranscript: (entry) =>
    set((state) => ({
      transcripts: [
        ...state.transcripts.slice(-99),
        { ...entry, id: entry.id || makeId() }
      ]
    })),
  setCurrentTranscript: (text) => set({ currentTranscript: text }),
  clearTranscripts: () => set({ transcripts: [], currentTranscript: '' }),

  addAnswer: (entry) =>
    set((state) => ({
      answers: [...state.answers, entry],
      currentAnswer: '',
      currentQuestion: entry.question,
      currentQuestionCategory: entry.category
    })),

  updateCurrentAnswer: (chunk) =>
    set((state) => ({
      currentAnswer: state.currentAnswer + chunk,
      isGenerating: true
    })),

  // Fix #3: ALWAYS archive any non-empty currentAnswer before resetting for the next turn (even on isContinuation!)
  setCurrentQuestion: (question, category, _isContinuation, source = 'audio') =>
    set((state) => {
      let nextAnswers = state.answers
      if (state.currentAnswer.trim() && state.currentQuestion) {
        const archived: AnswerEntry = {
          id: makeId(),
          question: state.currentQuestion,
          answer: ensureParagraphSeparation(state.currentAnswer),
          timestamp: Date.now(),
          isStreaming: false,
          category: state.currentQuestionCategory,
          source: state.pendingSource
        }
        nextAnswers = [...state.answers, archived]
        // Persist archived entry so nothing is ever lost
        window.api?.saveHistoryEntry(archived).catch(() => undefined)
      }

      return {
        answers: nextAnswers,
        currentQuestion: question,
        currentQuestionCategory: category || state.currentQuestionCategory,
        currentAnswer: '',
        pendingSource: source,
        isGenerating: true
      }
    }),

  finalizeAnswer: async (meta) => {
    const state = get()
    if (state.currentAnswer.trim() && state.currentQuestion) {
      const entry: AnswerEntry = {
        id: makeId(),
        question: state.currentQuestion,
        answer: ensureParagraphSeparation(state.currentAnswer),
        timestamp: Date.now(),
        isStreaming: false,
        category: state.currentQuestionCategory,
        latencyMs: meta?.latencyMs,
        engine: meta?.engine,
        source: state.pendingSource
      }
      set((s) => ({
        answers: [...s.answers, entry],
        currentAnswer: '',
        currentQuestion: '',
        currentQuestionCategory: undefined,
        isGenerating: false
      }))
      try {
        await window.api.saveHistoryEntry(entry)
      } catch (err) {
        console.error('Failed to save history entry:', err)
      }
    } else {
      set({ isGenerating: false, currentAnswer: '', currentQuestion: '' })
    }
  },

  clearAnswers: () =>
    set({
      answers: [],
      currentAnswer: '',
      currentQuestion: '',
      currentQuestionCategory: undefined,
      autoScrollChat: true
    }),

  setSettings: (settings) => set({ settings }),
  setSecurityMeta: (securityWarning, storageBackend) => set({ securityWarning, storageBackend }),
  updateSettings: (updates) =>
    set((state) => ({
      settings: { ...state.settings, ...updates }
    })),

  setShowSettings: (show) => set({ showSettings: show }),
  setShowHistory: (show) => set({ showHistory: show }),
  setError: (error) => set({ error }),

  clearAll: () =>
    set({
      transcripts: [],
      currentTranscript: '',
      answers: [],
      currentAnswer: '',
      currentQuestion: '',
      currentQuestionCategory: undefined,
      autoScrollChat: true,
      error: null
    })
}))
