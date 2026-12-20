import { electronAPI } from '@electron-toolkit/preload'
import { contextBridge, ipcRenderer } from 'electron'
import type {
  AnswerEntry,
  AppLogEntry,
  AppSettings,
  AudioSource,
  CropBounds,
  DetectedQuestion,
  DetectedQuestionFromImage,
  DiagnosticExportResult,
  DocumentKind,
  KnowledgeDocument,
  KnowledgeProfile,
  KnowledgeSearchResult,
  ModelOption,
  PermissionAccessState,
  PermissionStatus,
  PracticeConfig,
  PracticeSession,
  ScreenPreviewData,
  ScreenshotResult,
  SessionRecord,
  SessionSummary,
  SettingsSnapshot,
  ShortcutConfig,
  ShortcutUpdateResult,
  TranscriptEvent,
  UpdateState
} from '../shared/types'

const api = {
  // Settings & app info
  getSettings: (): Promise<AppSettings> => ipcRenderer.invoke('get-settings'),
  getSettingsSnapshot: (): Promise<SettingsSnapshot> => ipcRenderer.invoke('get-settings-snapshot'),
  updateSettings: (updates: Partial<AppSettings>): Promise<AppSettings> =>
    ipcRenderer.invoke('update-settings', updates),
  hasApiKeys: (): Promise<boolean> => ipcRenderer.invoke('has-api-keys'),
  getAppVersion: (): Promise<string> => ipcRenderer.invoke('get-app-version'),
  fetchOpenAIModels: (
    apiKey: string
  ): Promise<{ success: boolean; models: ModelOption[]; error?: string }> =>
    ipcRenderer.invoke('fetch-openai-models', apiKey),

  // Audio capture
  startCapture: (): Promise<{ success: boolean }> => ipcRenderer.invoke('start-capture'),
  stopCapture: (): Promise<{ success: boolean }> => ipcRenderer.invoke('stop-capture'),
  getCaptureStatus: (): Promise<boolean> => ipcRenderer.invoke('get-capture-status'),
  reconnectStt: (): Promise<{ success: boolean; error?: string }> =>
    ipcRenderer.invoke('reconnect-stt'),
  sendAudioData: (audioData: ArrayBuffer): void => ipcRenderer.send('audio-data', audioData),
  sendCandidateSpeakingState: (isSpeaking: boolean, wasAnswer?: boolean): void =>
    ipcRenderer.send('candidate-speaking-state', isSpeaking, wasAnswer),
  resetTurnBoundary: (): Promise<{ success: boolean }> => ipcRenderer.invoke('reset-turn-boundary'),
  getAudioSources: (): Promise<AudioSource[]> => ipcRenderer.invoke('get-audio-sources'),

  // Permissions
  getPermissions: (): Promise<PermissionStatus> => ipcRenderer.invoke('permissions-get'),
  requestMicrophonePermission: (): Promise<PermissionAccessState> =>
    ipcRenderer.invoke('permissions-request-mic'),
  openSystemSettings: (kind: 'microphone' | 'screen' | 'audio'): Promise<boolean> =>
    ipcRenderer.invoke('permissions-open-settings', kind),

  // Shortcuts
  getShortcuts: (): Promise<ShortcutConfig> => ipcRenderer.invoke('shortcuts-get'),
  updateShortcuts: (next: ShortcutConfig): Promise<ShortcutUpdateResult> =>
    ipcRenderer.invoke('shortcuts-update', next),
  resetShortcuts: (): Promise<ShortcutUpdateResult> => ipcRenderer.invoke('shortcuts-reset'),

  // Window controls
  setAlwaysOnTop: (value: boolean): Promise<boolean> =>
    ipcRenderer.invoke('set-always-on-top', value),
  setWindowOpacity: (value: number): Promise<number> =>
    ipcRenderer.invoke('set-window-opacity', value),
  minimizeWindow: (): Promise<void> => ipcRenderer.invoke('minimize-window'),
  closeWindow: (): Promise<void> => ipcRenderer.invoke('close-window'),
  setClickThroughMode: (enabled: boolean): Promise<boolean> =>
    ipcRenderer.invoke('set-click-through-mode', enabled),
  setIgnoreMouseEvents: (ignore: boolean, forward?: boolean): Promise<boolean> =>
    ipcRenderer.invoke('set-ignore-mouse-events', ignore, forward),
  openDashboard: (tab?: string): Promise<boolean> => ipcRenderer.invoke('open-dashboard', tab),

  // Logs & diagnostics
  sendRendererLog: (log: {
    level: 'info' | 'warn' | 'error' | 'success'
    source: string
    message: string
  }): Promise<boolean> => ipcRenderer.invoke('send-renderer-log', log),
  getRecentLogs: (): Promise<AppLogEntry[]> => ipcRenderer.invoke('logs-get-recent'),
  clearLogs: (): Promise<boolean> => ipcRenderer.invoke('logs-clear'),
  openLogDirectory: (): Promise<boolean> => ipcRenderer.invoke('logs-open-dir'),
  exportDiagnosticsZip: (): Promise<DiagnosticExportResult> =>
    ipcRenderer.invoke('logs-export-zip'),

  // Conversation & legacy history
  clearHistory: (): Promise<{ success: boolean }> => ipcRenderer.invoke('clear-history'),
  getHistory: (): Promise<AnswerEntry[]> => ipcRenderer.invoke('get-history'),
  saveHistoryEntry: (entry: AnswerEntry): Promise<{ success: boolean }> =>
    ipcRenderer.invoke('save-history-entry', entry),
  saveHistoryEntries: (entries: AnswerEntry[]): Promise<{ success: boolean }> =>
    ipcRenderer.invoke('save-history-entries', entries),
  clearSavedHistory: (): Promise<{ success: boolean }> => ipcRenderer.invoke('clear-saved-history'),
  deleteHistoryEntry: (id: string): Promise<{ success: boolean }> =>
    ipcRenderer.invoke('delete-history-entry', id),

  // Structured Sessions
  listSessions: (): Promise<SessionSummary[]> => ipcRenderer.invoke('sessions-list'),
  getSession: (id: string): Promise<SessionRecord | null> => ipcRenderer.invoke('sessions-get', id),
  deleteSession: (id: string): Promise<boolean> => ipcRenderer.invoke('sessions-delete', id),
  exportSession: (
    id: string,
    format: 'markdown' | 'json'
  ): Promise<{ success: boolean; filePath?: string; canceled?: boolean; error?: string }> =>
    ipcRenderer.invoke('sessions-export', id, format),

  // Clipboard
  writeToClipboard: (text: string): Promise<{ success: boolean; error?: string }> =>
    ipcRenderer.invoke('write-to-clipboard', text),

  // Screenshot, region selection & preview
  captureScreenshot: (): Promise<ScreenshotResult> => ipcRenderer.invoke('capture-screenshot'),
  startRegionScreenshot: (): Promise<ScreenshotResult> =>
    ipcRenderer.invoke('start-region-screenshot'),
  getRegionPayload: (): Promise<{
    imageData: string
    displayId: string
    scaleFactor: number
  } | null> => ipcRenderer.invoke('region-get-payload'),
  completeRegionSelection: (bounds: CropBounds): Promise<boolean> =>
    ipcRenderer.invoke('region-complete', bounds),
  cancelRegionSelection: (): Promise<boolean> => ipcRenderer.invoke('region-cancel'),
  cropScreenshot: (rawImage: string, bounds: CropBounds): Promise<ScreenshotResult> =>
    ipcRenderer.invoke('crop-screenshot', rawImage, bounds),
  openScreenPreview: (data: ScreenPreviewData): Promise<boolean> =>
    ipcRenderer.invoke('preview-open', data),
  getScreenPreviewPayload: (): Promise<ScreenPreviewData | null> =>
    ipcRenderer.invoke('preview-get-payload'),
  confirmScreenPreview: (data: ScreenPreviewData): Promise<boolean> =>
    ipcRenderer.invoke('preview-confirm', data),
  dismissScreenPreview: (): Promise<boolean> => ipcRenderer.invoke('preview-dismiss'),
  analyzeScreenshot: (
    imageData: string
  ): Promise<{
    success: boolean
    isQuestion?: boolean
    questionText?: string
    questionType?: 'leetcode' | 'system-design' | 'other'
    error?: string
    message?: string
  }> => ipcRenderer.invoke('analyze-screenshot', imageData),
  cancelVision: (): Promise<boolean> => ipcRenderer.invoke('cancel-vision'),

  // Knowledge Base
  listProfiles: (): Promise<KnowledgeProfile[]> => ipcRenderer.invoke('kb-list-profiles'),
  createProfile: (input: {
    name: string
    company?: string
    role?: string
    jobDescription?: string
    resumeText?: string
  }): Promise<KnowledgeProfile> => ipcRenderer.invoke('kb-create-profile', input),
  updateProfile: (
    id: string,
    updates: {
      name?: string
      company?: string
      role?: string
      jobDescription?: string
      resumeText?: string
    }
  ): Promise<KnowledgeProfile | null> => ipcRenderer.invoke('kb-update-profile', id, updates),
  deleteProfile: (id: string): Promise<boolean> => ipcRenderer.invoke('kb-delete-profile', id),
  listDocuments: (profileId?: string): Promise<KnowledgeDocument[]> =>
    ipcRenderer.invoke('kb-list-documents', profileId),
  importDocuments: (
    profileId: string,
    kind: DocumentKind
  ): Promise<{ success: boolean; documents: KnowledgeDocument[]; error?: string }> =>
    ipcRenderer.invoke('kb-import-documents', profileId, kind),
  addKnowledgeNote: (input: {
    profileId: string
    title: string
    kind: DocumentKind
    rawText: string
  }): Promise<KnowledgeDocument> => ipcRenderer.invoke('kb-add-note', input),
  deleteDocument: (id: string): Promise<boolean> => ipcRenderer.invoke('kb-delete-document', id),
  searchKnowledgeBase: (
    profileId: string,
    query: string,
    limit?: number
  ): Promise<KnowledgeSearchResult[]> => ipcRenderer.invoke('kb-search', profileId, query, limit),

  // Mock / Practice Interviews
  getPracticeRecovery: (): Promise<PracticeSession | null> =>
    ipcRenderer.invoke('practice-get-recovery'),
  abandonPracticeRecovery: (): Promise<boolean> => ipcRenderer.invoke('practice-abandon'),
  listCompletedPractice: (): Promise<PracticeSession[]> =>
    ipcRenderer.invoke('practice-list-completed'),
  startPractice: (config: PracticeConfig): Promise<PracticeSession> =>
    ipcRenderer.invoke('practice-start', config),
  submitPracticeAnswer: (userAnswer: string, durationMs: number): Promise<PracticeSession> =>
    ipcRenderer.invoke('practice-submit', userAnswer, durationMs),
  advancePractice: (): Promise<PracticeSession> => ipcRenderer.invoke('practice-advance'),

  // Updates
  getUpdateState: (): Promise<UpdateState> => ipcRenderer.invoke('update-get-state'),
  checkForUpdates: (): Promise<UpdateState> => ipcRenderer.invoke('update-check'),
  downloadUpdate: (): Promise<UpdateState> => ipcRenderer.invoke('update-download'),
  installUpdate: (): Promise<boolean> => ipcRenderer.invoke('update-install'),

  // Event listeners
  onTranscript: (callback: (event: TranscriptEvent) => void): (() => void) => {
    const handler = (_e: Electron.IpcRendererEvent, data: TranscriptEvent): void => callback(data)
    ipcRenderer.on('transcript', handler)
    return () => ipcRenderer.removeListener('transcript', handler)
  },
  onUtteranceEnd: (callback: () => void): (() => void) => {
    const handler = (): void => callback()
    ipcRenderer.on('utterance-end', handler)
    return () => ipcRenderer.removeListener('utterance-end', handler)
  },
  onSpeechStarted: (callback: () => void): (() => void) => {
    const handler = (): void => callback()
    ipcRenderer.on('speech-started', handler)
    return () => ipcRenderer.removeListener('speech-started', handler)
  },
  onCandidateSpeaking: (callback: (isSpeaking: boolean) => void): (() => void) => {
    const handler = (_e: Electron.IpcRendererEvent, isSpeaking: boolean): void => callback(isSpeaking)
    ipcRenderer.on('candidate-speaking', handler)
    return () => ipcRenderer.removeListener('candidate-speaking', handler)
  },
  onQuestionDetected: (callback: (question: DetectedQuestion) => void): (() => void) => {
    const handler = (_e: Electron.IpcRendererEvent, data: DetectedQuestion): void => callback(data)
    ipcRenderer.on('question-detected', handler)
    return () => ipcRenderer.removeListener('question-detected', handler)
  },
  onAnswerStream: (callback: (chunk: string) => void): (() => void) => {
    const handler = (_e: Electron.IpcRendererEvent, chunk: string): void => callback(chunk)
    ipcRenderer.on('answer-stream', handler)
    return () => ipcRenderer.removeListener('answer-stream', handler)
  },
  onAnswerComplete: (
    callback: (answer: string, meta?: { latencyMs?: number; engine?: string }) => void
  ): (() => void) => {
    const handler = (
      _e: Electron.IpcRendererEvent,
      answer: string,
      meta?: { latencyMs?: number; engine?: string }
    ): void => callback(answer, meta)
    ipcRenderer.on('answer-complete', handler)
    return () => ipcRenderer.removeListener('answer-complete', handler)
  },
  onCaptureError: (callback: (error: string) => void): (() => void) => {
    const handler = (_e: Electron.IpcRendererEvent, error: string): void => callback(error)
    ipcRenderer.on('capture-error', handler)
    return () => ipcRenderer.removeListener('capture-error', handler)
  },
  onCaptureStatusChanged: (callback: (isCapturing: boolean) => void): (() => void) => {
    const handler = (_e: Electron.IpcRendererEvent, value: boolean): void => callback(value)
    ipcRenderer.on('capture-status-changed', handler)
    return () => ipcRenderer.removeListener('capture-status-changed', handler)
  },
  onAnswerError: (callback: (error: string) => void): (() => void) => {
    const handler = (_e: Electron.IpcRendererEvent, error: string): void => callback(error)
    ipcRenderer.on('answer-error', handler)
    return () => ipcRenderer.removeListener('answer-error', handler)
  },
  onScreenshotCaptured: (callback: (data: { imageData: string }) => void): (() => void) => {
    const handler = (_e: Electron.IpcRendererEvent, data: { imageData: string }): void =>
      callback(data)
    ipcRenderer.on('screenshot-captured', handler)
    return () => ipcRenderer.removeListener('screenshot-captured', handler)
  },
  onQuestionDetectedFromImage: (
    callback: (question: DetectedQuestionFromImage) => void
  ): (() => void) => {
    const handler = (_e: Electron.IpcRendererEvent, q: DetectedQuestionFromImage): void => callback(q)
    ipcRenderer.on('question-detected-from-image', handler)
    return () => ipcRenderer.removeListener('question-detected-from-image', handler)
  },
  onScreenshotNoQuestion: (callback: (data: { message: string }) => void): (() => void) => {
    const handler = (_e: Electron.IpcRendererEvent, data: { message: string }): void =>
      callback(data)
    ipcRenderer.on('screenshot-no-question', handler)
    return () => ipcRenderer.removeListener('screenshot-no-question', handler)
  },
  onAppLog: (callback: (log: AppLogEntry) => void): (() => void) => {
    const handler = (_e: Electron.IpcRendererEvent, log: AppLogEntry): void => callback(log)
    ipcRenderer.on('app-log', handler)
    return () => ipcRenderer.removeListener('app-log', handler)
  },
  onSettingsUpdated: (callback: (settings: AppSettings) => void): (() => void) => {
    const handler = (_e: Electron.IpcRendererEvent, settings: AppSettings): void =>
      callback(settings)
    ipcRenderer.on('settings-updated', handler)
    return () => ipcRenderer.removeListener('settings-updated', handler)
  },
  onClickThroughChanged: (callback: (value: boolean) => void): (() => void) => {
    const handler = (_e: Electron.IpcRendererEvent, value: boolean): void => callback(value)
    ipcRenderer.on('click-through-changed', handler)
    return () => ipcRenderer.removeListener('click-through-changed', handler)
  },
  onKbUpdated: (callback: () => void): (() => void) => {
    const handler = (): void => callback()
    ipcRenderer.on('kb-updated', handler)
    return () => ipcRenderer.removeListener('kb-updated', handler)
  },
  onSessionsUpdated: (callback: () => void): (() => void) => {
    const handler = (): void => callback()
    ipcRenderer.on('sessions-updated', handler)
    return () => ipcRenderer.removeListener('sessions-updated', handler)
  },
  onUpdateState: (callback: (state: UpdateState) => void): (() => void) => {
    const handler = (_e: Electron.IpcRendererEvent, state: UpdateState): void => callback(state)
    ipcRenderer.on('update-state', handler)
    return () => ipcRenderer.removeListener('update-state', handler)
  },
  onDashboardNavigate: (callback: (tab: string) => void): (() => void) => {
    const handler = (_e: Electron.IpcRendererEvent, tab: string): void => callback(tab)
    ipcRenderer.on('dashboard-navigate', handler)
    return () => ipcRenderer.removeListener('dashboard-navigate', handler)
  },
  onRegionSelected: (
    callback: (payload: { bounds: CropBounds; rawImage: string }) => void
  ): (() => void) => {
    const handler = (
      _e: Electron.IpcRendererEvent,
      payload: { bounds: CropBounds; rawImage: string }
    ): void => callback(payload)
    ipcRenderer.on('region-selected', handler)
    return () => ipcRenderer.removeListener('region-selected', handler)
  },
  onRegionCanceled: (callback: () => void): (() => void) => {
    const handler = (): void => callback()
    ipcRenderer.on('region-canceled', handler)
    return () => ipcRenderer.removeListener('region-canceled', handler)
  },
  onPreviewAnalyzeConfirmed: (callback: (data: ScreenPreviewData) => void): (() => void) => {
    const handler = (_e: Electron.IpcRendererEvent, data: ScreenPreviewData): void => callback(data)
    ipcRenderer.on('preview-analyze-confirmed', handler)
    return () => ipcRenderer.removeListener('preview-analyze-confirmed', handler)
  },
  onTriggerScreenshotSolve: (callback: () => void): (() => void) => {
    const handler = (): void => callback()
    ipcRenderer.on('trigger-screenshot-solve', handler)
    return () => ipcRenderer.removeListener('trigger-screenshot-solve', handler)
  },
  onTriggerStealthClear: (callback: () => void): (() => void) => {
    const handler = (): void => callback()
    ipcRenderer.on('trigger-stealth-clear', handler)
    return () => ipcRenderer.removeListener('trigger-stealth-clear', handler)
  },
  onTriggerToggleCapture: (callback: () => void): (() => void) => {
    const handler = (): void => callback()
    ipcRenderer.on('trigger-toggle-capture', handler)
    return () => ipcRenderer.removeListener('trigger-toggle-capture', handler)
  },
  onSystemPowerEvent: (callback: (event: 'suspend' | 'resume') => void): (() => void) => {
    const handler = (_e: Electron.IpcRendererEvent, event: 'suspend' | 'resume'): void =>
      callback(event)
    ipcRenderer.on('system-power-event', handler)
    return () => ipcRenderer.removeListener('system-power-event', handler)
  }
}

export type PreloadApi = typeof api

if (process.contextIsolated) {
  try {
    contextBridge.exposeInMainWorld('electron', electronAPI)
    contextBridge.exposeInMainWorld('api', api)
  } catch (error) {
    console.error(error)
  }
} else {
  // @ts-ignore (define in dts)
  window.electron = electronAPI
  // @ts-ignore (define in dts)
  window.api = api
}
