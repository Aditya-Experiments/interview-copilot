export type SttProvider = 'groq' | 'deepgram' | 'gemini' | 'openai'
export type DeepgramModel = 'nova-3' | 'nova-2'
export type LlmProvider = 'groq' | 'gemini' | 'openai' | 'custom'
export type VisionProvider = 'gemini' | 'openai' | 'groq' | 'custom'
export type CodingLanguage = 'cpp' | 'python' | 'java'
export type SttLanguage = 'auto' | 'en' | 'hi' | 'es' | 'fr' | 'de' | 'zh' | 'ja'
export type UiLanguage = 'en' | 'hi'
export type ScreenshotMode = 'region' | 'fullscreen'
export type AudioSourceMode = 'system' | 'microphone' | 'both'
export type QuestionCategory =
  | 'architecture_project'
  | 'behavioral'
  | 'coding'
  | 'conceptual'
  | 'unknown'

export interface ShortcutConfig {
  screenshotSolve: string
  stealthClear: string
  toggleVisibility: string
  opacityUp: string
  opacityDown: string
  toggleClickThrough: string
  toggleCapture: string
  openDashboard: string
}

export const DEFAULT_SHORTCUTS: ShortcutConfig = {
  screenshotSolve: 'CommandOrControl+Shift+S',
  stealthClear: 'CommandOrControl+Shift+C',
  toggleVisibility: 'CommandOrControl+Shift+H',
  opacityUp: 'CommandOrControl+Shift+Up',
  opacityDown: 'CommandOrControl+Shift+Down',
  toggleClickThrough: 'CommandOrControl+Shift+G',
  toggleCapture: 'CommandOrControl+Shift+L',
  openDashboard: 'CommandOrControl+Shift+D'
}

export interface AudioConfig {
  mode: AudioSourceMode
  micDeviceId?: string
  systemSourceId?: string
  muteMic: boolean
  muteSystem: boolean
  useSystemPicker: boolean
  candidateVadThreshold: number
  candidateVadMinMs: number
}

export const DEFAULT_AUDIO_CONFIG: AudioConfig = {
  mode: 'system',
  micDeviceId: '',
  systemSourceId: '',
  muteMic: false,
  muteSystem: false,
  useSystemPicker: false,
  candidateVadThreshold: 0.035,
  candidateVadMinMs: 700
}

export interface AppSettings {
  sttProvider: SttProvider
  llmProvider: LlmProvider
  visionProvider: VisionProvider
  codingLanguage: CodingLanguage
  sttLanguage: SttLanguage
  uiLanguage: UiLanguage

  groqApiKeys: string[]
  geminiApiKeys: string[]
  openaiApiKeys: string[]
  deepgramApiKeys: string[]
  customApiKeys: string[]

  // Legacy single key aliases (kept synced in memory, stripped before saving)
  groqApiKey?: string
  geminiApiKey?: string
  openaiApiKey: string
  deepgramApiKey?: string
  customApiKey?: string

  openaiModel: string
  groqModel: string
  geminiModel: string
  deepgramModel: DeepgramModel
  whisperSilenceMs: number
  sttKeyterms: string
  customBaseUrl: string
  customModel: string

  sessionOnlyKeys: boolean
  alwaysOnTop: boolean
  windowOpacity: number
  pauseThreshold: number
  autoStart: boolean
  hideDockIcon: boolean
  hideDashboardFromCapture: boolean
  autoHideDashboardOnStart: boolean
  screenshotMode: ScreenshotMode
  showScreenPreview: boolean
  resumeDescription: string
  activeProfileId: string

  audioConfig: AudioConfig
  shortcuts: ShortcutConfig
}

export interface SecurityWarning {
  code: 'linux_basic_text' | 'encryption_unavailable'
  message: string
}

export interface SettingsSnapshot {
  settings: AppSettings
  securityWarning: SecurityWarning | null
  storageBackend: string
}

export interface TranscriptEvent {
  text: string
  isFinal: boolean
  confidence: number
  speaker?: 'interviewer' | 'candidate'
  timestamp?: number
}

export interface TranscriptEntry {
  id: string
  text: string
  timestamp: number
  isFinal: boolean
  speaker?: 'interviewer' | 'candidate'
}

export interface DetectedQuestion {
  text: string
  confidence: number
  questionType: 'direct' | 'indirect' | 'rhetorical' | 'unknown'
  category?: QuestionCategory
  boundContext?: string
  isContinuation?: boolean
}

export interface DetectedQuestionFromImage {
  text: string
  questionType?: 'leetcode' | 'system-design' | 'other'
  confidence?: number
}

export interface AnswerEntry {
  id: string
  question: string
  answer: string
  timestamp: number
  isStreaming: boolean
  category?: QuestionCategory
  latencyMs?: number
  engine?: string
  source?: 'audio' | 'screenshot' | 'manual'
}

export interface AppLogEntry {
  id: string
  timestamp: number
  level: 'info' | 'warn' | 'error' | 'success'
  source: string
  message: string
}

export interface AudioSource {
  id: string
  name: string
  thumbnail: string
}

export interface ModelOption {
  id: string
  name: string
}

export interface ScreenshotResult {
  success: boolean
  imageData?: string
  error?: string
  canceled?: boolean
}

export interface CropBounds {
  x: number
  y: number
  width: number
  height: number
  displayId: string
  scaleFactor: number
}

export interface ScreenPreviewData {
  imageData: string
  timestamp: number
  questionText?: string
  questionType?: 'leetcode' | 'system-design' | 'other'
}

export type PermissionAccessState = 'granted' | 'denied' | 'restricted' | 'not-determined' | 'unknown'

export interface PermissionStatus {
  platform: NodeJS.Platform
  microphone: PermissionAccessState
  screen: PermissionAccessState
  isPackaged: boolean
  devCaveat?: string
}

// ─── Knowledge Base ───

export type DocumentKind = 'resume' | 'job_description' | 'project_note' | 'qa_bank' | 'other'

export interface KnowledgeDocument {
  id: string
  profileId: string
  title: string
  kind: DocumentKind
  fileName: string
  rawText: string
  chunkCount: number
  sizeBytes: number
  createdAt: number
  updatedAt: number
}

export interface KnowledgeChunk {
  id: string
  profileId: string
  documentId: string
  documentTitle: string
  kind: DocumentKind
  content: string
}

export interface KnowledgeProfile {
  id: string
  name: string
  company: string
  role: string
  jobDescription: string
  resumeText: string
  createdAt: number
  updatedAt: number
  documentIds: string[]
}

export interface KnowledgeSearchResult {
  chunk: KnowledgeChunk
  score: number
}

// ─── Sessions & Timeline ───

export interface SessionSummary {
  id: string
  title: string
  profileId?: string
  profileName?: string
  startedAt: number
  endedAt?: number
  durationMs: number
  questionCount: number
  transcriptCount: number
  mode: 'live' | 'practice'
}

export interface SessionRecord extends SessionSummary {
  transcripts: TranscriptEntry[]
  answers: AnswerEntry[]
  avgLatencyMs?: number
}

// ─── Practice / Mock Interview ───

export type PracticeInterviewType = 'behavioral' | 'system-design' | 'coding' | 'mixed'
export type PracticeDifficulty = 'junior' | 'mid' | 'senior' | 'staff'

export interface PracticeConfig {
  profileId?: string
  interviewType: PracticeInterviewType
  difficulty: PracticeDifficulty
  questionCount: number
  codingLanguage: CodingLanguage
  useTts: boolean
}

export interface PracticeTurn {
  id: string
  index: number
  question: string
  category: QuestionCategory
  userAnswer: string
  feedback?: string
  score?: number
  suggestedAnswer?: string
  answeredAt?: number
  durationMs?: number
}

export interface PracticeFeedbackReport {
  overallScore: number
  summary: string
  strengths: string[]
  improvements: string[]
  fillerWordCount: number
  avgWordsPerAnswer: number
  generatedAt: number
}

export interface PracticeSession {
  id: string
  config: PracticeConfig
  status: 'active' | 'completed' | 'abandoned'
  currentIndex: number
  turns: PracticeTurn[]
  report?: PracticeFeedbackReport
  startedAt: number
  updatedAt: number
  completedAt?: number
}

// ─── Updates ───

export type UpdateStatusKind =
  | 'idle'
  | 'checking'
  | 'available'
  | 'not-available'
  | 'downloading'
  | 'downloaded'
  | 'error'

export interface UpdateState {
  status: UpdateStatusKind
  currentVersion: string
  latestVersion?: string
  releaseNotes?: string
  releaseUrl?: string
  downloadUrl?: string
  progressPercent?: number
  canAutoInstall: boolean
  error?: string
  checkedAt?: number
}

// ─── Shortcut update response ───

export interface ShortcutUpdateResult {
  success: boolean
  shortcuts: ShortcutConfig
  conflicts?: string[]
  failed?: string[]
  error?: string
}

export interface DiagnosticExportResult {
  success: boolean
  filePath?: string
  error?: string
  canceled?: boolean
}

export interface SessionSyncState {
  isCapturing: boolean
  isGenerating: boolean
  isSpeaking: boolean
  isCandidateSpeaking: boolean
  isClickThrough: boolean
  isStealthHidden: boolean
  activeSessionId: string | null
  windowOpacity: number
  alwaysOnTop: boolean
}
