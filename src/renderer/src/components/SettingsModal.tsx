import {
  AlertCircle,
  AlertTriangle,
  Camera,
  CheckCircle,
  Code2,
  Cpu,
  Eye,
  EyeOff,
  Mic,
  Plus,
  Save,
  Server,
  Shield,
  Sparkles,
  Trash2,
  X,
  Zap
} from 'lucide-react'
import { useRef, useState } from 'react'
import { AppSettings, ModelOption, SttLanguage, UiLanguage } from '../../../shared/types'
import { useInterviewStore } from '../store/interviewStore'

const GROQ_MODELS: ModelOption[] = [
  { id: 'qwen/qwen3.8-27b', name: 'Qwen 3.8 27B (Ultra-Fast ~150ms - Recommended)' },
  { id: 'openai/gpt-oss-20b', name: 'GPT-OSS 20B (High Speed - Groq LPU)' },
  { id: 'openai/gpt-oss-120b', name: 'GPT-OSS 120B (Large Reasoning Model)' },
  { id: 'llama-3.3-70b-versatile', name: 'Llama 3.3 70B Versatile' },
  { id: 'llama-3.1-8b-instant', name: 'Llama 3.1 8B Instant' }
]

const GEMINI_MODELS: ModelOption[] = [
  { id: 'gemini-3.8-flash', name: 'Gemini 3.8 Flash (High Quality & Multimodal)' },
  { id: 'gemini-3.5-flash-lite', name: 'Gemini 3.5 Flash Lite (High Quota & Fast)' },
  { id: 'gemini-3.1-flash-lite', name: 'Gemini 3.1 Flash Lite (Ultra Fast)' }
]

const OPENAI_MODELS: ModelOption[] = [
  { id: 'gpt-4o-mini', name: 'GPT-4o Mini (OpenAI / GitHub Models)' },
  { id: 'gpt-4o', name: 'GPT-4o (Flagship - OpenAI / GitHub Models)' },
  { id: 'o1-mini', name: 'o1-mini (Reasoning & LeetCode)' },
  { id: 'o3-mini', name: 'o3-mini (Advanced Reasoning)' }
]

const DEEPGRAM_MODELS: ModelOption[] = [
  { id: 'nova-3', name: 'Nova-3 (Best Accuracy + Keyterm Prompting - Recommended)' },
  { id: 'nova-2', name: 'Nova-2 (Legacy Streaming)' }
]

const STT_LANGUAGES: Array<{ id: SttLanguage; label: string }> = [
  { id: 'auto', label: 'Auto-Detect (Recommended)' },
  { id: 'en', label: 'English' },
  { id: 'hi', label: 'Hindi / Hinglish' },
  { id: 'es', label: 'Spanish' },
  { id: 'fr', label: 'French' },
  { id: 'de', label: 'German' },
  { id: 'zh', label: 'Chinese' },
  { id: 'ja', label: 'Japanese' }
]

interface KeyListEditorProps {
  title: string
  badge?: string
  badgeColor?: string
  activeRole?: string
  linkText: string
  linkUrl: string
  description: string
  keys: string[]
  onChange: (keys: string[]) => void
  placeholder: string
  modelId?: string
  onModelChange?: (model: string) => void
  modelOptions?: ModelOption[]
  modelLabel?: string
}

function KeyListEditor({
  title,
  badge,
  badgeColor = 'text-amber-400 bg-amber-400/10 border-amber-400/20',
  activeRole,
  linkText,
  linkUrl,
  description,
  keys,
  onChange,
  placeholder,
  modelId,
  onModelChange,
  modelOptions,
  modelLabel
}: KeyListEditorProps): React.JSX.Element {
  const [showKeyIndex, setShowKeyIndex] = useState<Record<number, boolean>>({})
  const keyList = keys.length > 0 ? keys : ['']

  const updateAt = (index: number, val: string): void => {
    const updated = [...keyList]
    updated[index] = val
    onChange(updated)
  }

  return (
    <div className="p-4 rounded-xl bg-dark-800/80 border border-dark-700 space-y-3">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <div className="flex items-center gap-2">
          <label className="text-sm font-semibold text-dark-100">{title}</label>
          {activeRole && (
            <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full border text-emerald-400 bg-emerald-400/10 border-emerald-400/30">
              ✓ {activeRole}
            </span>
          )}
          {badge && (
            <span className={`text-[10px] font-medium px-2 py-0.5 rounded-full border ${badgeColor}`}>
              {badge}
            </span>
          )}
        </div>
        <a
          href={linkUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="text-xs text-blue-400 hover:text-blue-300 hover:underline font-medium"
        >
          {linkText}
        </a>
      </div>

      <p className="text-xs text-dark-400">{description}</p>

      {modelOptions && onModelChange && modelLabel && (
        <div className="space-y-1">
          <label className="text-xs font-medium text-dark-300">{modelLabel}</label>
          <select
            value={modelId || ''}
            onChange={(e) => onModelChange(e.target.value)}
            className="w-full px-3 py-1.5 bg-dark-900 border border-dark-600 rounded-lg text-xs text-dark-100 focus:outline-none focus:border-blue-500"
          >
            {modelOptions.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
        </div>
      )}

      <div className="space-y-2 pt-1">
        <label className="text-xs font-medium text-dark-300">API Keys ({keyList.length})</label>
        {keyList.map((val, idx) => (
          <div key={idx} className="flex items-center gap-2">
            <div className="relative flex-1">
              <input
                type={showKeyIndex[idx] ? 'text' : 'password'}
                value={val}
                onChange={(e) => updateAt(idx, e.target.value)}
                placeholder={`${placeholder} ${idx > 0 ? `(Backup #${idx + 1})` : '(Primary)'}`}
                className="w-full px-3 py-1.5 pr-9 bg-dark-900 border border-dark-600 rounded-lg text-xs text-dark-100 placeholder-dark-500 focus:outline-none focus:border-blue-500"
              />
              <button
                type="button"
                onClick={() => setShowKeyIndex((p) => ({ ...p, [idx]: !p[idx] }))}
                className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-dark-400 hover:text-dark-200"
              >
                {showKeyIndex[idx] ? <EyeOff size={14} /> : <Eye size={14} />}
              </button>
            </div>
            {keyList.length > 1 && (
              <button
                type="button"
                onClick={() => {
                  const next = keyList.filter((_, i) => i !== idx)
                  onChange(next.length > 0 ? next : [''])
                }}
                className="p-1.5 rounded hover:bg-red-500/10 text-dark-400 hover:text-red-400"
              >
                <Trash2 size={14} />
              </button>
            )}
          </div>
        ))}
        <button
          type="button"
          onClick={() => onChange([...keyList, ''])}
          className="flex items-center gap-1.5 text-xs text-blue-400 hover:text-blue-300 font-medium pt-1"
        >
          <Plus size={13} /> Add Backup Key (Auto-Failover)
        </button>
      </div>
    </div>
  )
}

interface SettingsFormProps {
  initialSettings: AppSettings
  securityWarning: { code: string; message: string } | null
  onSaved?: (next: AppSettings) => void
  onCancel?: () => void
  embedded?: boolean
}

/**
 * Reusable Settings editor used in BOTH the Overlay modal and the Dashboard Settings tab.
 */
export function SettingsForm({
  initialSettings,
  securityWarning,
  onSaved,
  onCancel,
  embedded = false
}: SettingsFormProps): React.JSX.Element {
  const [local, setLocal] = useState<AppSettings>(initialSettings)
  const [saveStatus, setSaveStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle')
  const originalOpacityRef = useRef<number>(initialSettings.windowOpacity)

  const cleanList = (arr?: string[]): string[] => (arr || []).map((k) => k.trim()).filter(Boolean)

  const handleSave = async (): Promise<void> => {
    try {
      setSaveStatus('saving')
      const cleanGroq = cleanList(local.groqApiKeys)
      const cleanGemini = cleanList(local.geminiApiKeys)
      const cleanOpenAI = cleanList(local.openaiApiKeys)
      const cleanDeepgram = cleanList(local.deepgramApiKeys)
      const cleanCustom = cleanList(local.customApiKeys)

      const payload: AppSettings = {
        ...local,
        groqApiKeys: cleanGroq,
        geminiApiKeys: cleanGemini,
        openaiApiKeys: cleanOpenAI,
        deepgramApiKeys: cleanDeepgram,
        customApiKeys: cleanCustom,
        groqApiKey: cleanGroq[0] || '',
        geminiApiKey: cleanGemini[0] || '',
        openaiApiKey: cleanOpenAI[0] || cleanGroq[0] || cleanGemini[0] || '',
        deepgramApiKey: cleanDeepgram[0] || '',
        customApiKey: cleanCustom[0] || ''
      }

      const saved = await window.api.updateSettings(payload)
      originalOpacityRef.current = saved.windowOpacity
      setSaveStatus('saved')
      onSaved?.(saved)
      setTimeout(() => setSaveStatus('idle'), 1500)
    } catch {
      setSaveStatus('error')
      setTimeout(() => setSaveStatus('idle'), 3000)
    }
  }

  const handleCancel = (): void => {
    // Fix #15: Revert previewed window opacity when canceling
    if (!embedded) {
      window.api.setWindowOpacity(originalOpacityRef.current)
    }
    onCancel?.()
  }

  return (
    <div className="flex flex-col flex-1 h-full min-h-0 overflow-hidden">
      <div className="space-y-4 overflow-y-auto custom-scrollbar flex-1 min-h-0 p-5">
        {securityWarning && (
          <div className="p-3 rounded-lg bg-amber-950/50 border border-amber-600/40 flex items-start gap-2.5">
            <AlertTriangle className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />
            <div className="text-xs text-amber-200 leading-relaxed">
              <strong>Storage Security Notice:</strong> {securityWarning.message}
            </div>
          </div>
        )}

        <div className="p-3 rounded-lg bg-blue-950/40 border border-blue-800/40 flex items-start gap-2.5">
          <Zap className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />
          <div className="text-xs text-dark-300 leading-relaxed">
            <strong className="text-dark-100">Multi-Key Failover:</strong> Add backup keys for any
            provider. Rate limits automatically switch to the next key or provider mid-session.
          </div>
        </div>

        {/* Active Engines */}
        <div className="p-4 rounded-xl bg-dark-800/80 border border-blue-500/20 space-y-4">
          <div className="flex items-center gap-2">
            <Sparkles size={16} className="text-blue-400" />
            <h3 className="text-sm font-semibold text-dark-100">Active AI Engines &amp; Language</h3>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="space-y-1">
              <label className="text-xs font-medium text-dark-300 flex items-center gap-1">
                <Mic size={12} className="text-amber-400" /> STT Engine
              </label>
              <select
                value={local.sttProvider}
                onChange={(e) =>
                  setLocal({ ...local, sttProvider: e.target.value as AppSettings['sttProvider'] })
                }
                className="w-full px-2.5 py-2 bg-dark-900 border border-dark-600 rounded-lg text-xs text-dark-100"
              >
                <option value="groq">Groq Whisper (whisper-large-v3)</option>
                <option value="deepgram">Deepgram Nova-3 / Nova-2 (Live WS)</option>
                <option value="gemini">Google Gemini STT</option>
                <option value="openai">OpenAI Whisper (whisper-1)</option>
              </select>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium text-dark-300 flex items-center gap-1">
                <Cpu size={12} className="text-blue-400" /> Answer Engine (LLM)
              </label>
              <select
                value={local.llmProvider}
                onChange={(e) =>
                  setLocal({ ...local, llmProvider: e.target.value as AppSettings['llmProvider'] })
                }
                className="w-full px-2.5 py-2 bg-dark-900 border border-dark-600 rounded-lg text-xs text-dark-100"
              >
                <option value="groq">Groq LPU (Qwen 3.8 27B default)</option>
                <option value="gemini">Google Gemini</option>
                <option value="openai">OpenAI / GitHub Models</option>
                <option value="custom">Custom OpenAI-Compatible</option>
              </select>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium text-dark-300 flex items-center gap-1">
                <Camera size={12} className="text-purple-400" /> Screenshot AI (Vision)
              </label>
              <select
                value={local.visionProvider}
                onChange={(e) =>
                  setLocal({
                    ...local,
                    visionProvider: e.target.value as AppSettings['visionProvider']
                  })
                }
                className="w-full px-2.5 py-2 bg-dark-900 border border-dark-600 rounded-lg text-xs text-dark-100"
              >
                <option value="gemini">Google Gemini (Free Vision)</option>
                <option value="groq">Groq Vision (Qwen 3.8 27B)</option>
                <option value="openai">OpenAI Vision (sk-...)</option>
                <option value="custom">Custom OpenAI-Compatible</option>
              </select>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium text-dark-300">STT Language</label>
              <select
                value={local.sttLanguage}
                onChange={(e) =>
                  setLocal({ ...local, sttLanguage: e.target.value as SttLanguage })
                }
                className="w-full px-2.5 py-2 bg-dark-900 border border-dark-600 rounded-lg text-xs text-dark-100"
              >
                {STT_LANGUAGES.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        <KeyListEditor
          title="Groq (LPU Silicon)"
          badge="Ultra-Fast"
          activeRole={[
            local.sttProvider === 'groq' ? 'STT' : '',
            local.llmProvider === 'groq' ? 'LLM' : '',
            local.visionProvider === 'groq' ? 'Vision' : ''
          ]
            .filter(Boolean)
            .join(' & ')}
          linkText="Get Free Groq Key →"
          linkUrl="https://console.groq.com/keys"
          description="Powers Whisper Large v3 STT and fast Qwen 3.8 27B / GPT-OSS / Llama LPU inference."
          keys={local.groqApiKeys}
          onChange={(keys) => setLocal({ ...local, groqApiKeys: keys })}
          placeholder="gsk_..."
          modelId={local.groqModel}
          onModelChange={(m) => setLocal({ ...local, groqModel: m })}
          modelOptions={GROQ_MODELS}
          modelLabel="Groq Model"
        />

        <KeyListEditor
          title="Google Gemini"
          badge="Free Multimodal"
          badgeColor="text-green-400 bg-green-400/10 border-green-400/20"
          activeRole={[
            local.sttProvider === 'gemini' ? 'STT' : '',
            local.llmProvider === 'gemini' ? 'LLM' : '',
            local.visionProvider === 'gemini' ? 'Vision' : ''
          ]
            .filter(Boolean)
            .join(' & ')}
          linkText="Get Free Gemini Key →"
          linkUrl="https://aistudio.google.com/app/apikey"
          description="Powers screenshot problem solving, multimodal audio, and backup answers."
          keys={local.geminiApiKeys}
          onChange={(keys) => setLocal({ ...local, geminiApiKeys: keys })}
          placeholder="AIza... or AQ..."
          modelId={local.geminiModel}
          onModelChange={(m) => setLocal({ ...local, geminiModel: m })}
          modelOptions={GEMINI_MODELS}
          modelLabel="Gemini Model"
        />

        <KeyListEditor
          title="OpenAI & GitHub Models"
          badge="sk-... or ghp_..."
          badgeColor="text-blue-400 bg-blue-400/10 border-blue-400/20"
          activeRole={[
            local.sttProvider === 'openai' ? 'STT' : '',
            local.llmProvider === 'openai' ? 'LLM' : '',
            local.visionProvider === 'openai' ? 'Vision' : ''
          ]
            .filter(Boolean)
            .join(' & ')}
          linkText="GitHub Tokens →"
          linkUrl="https://github.com/settings/tokens"
          description="Supports official OpenAI keys or free GitHub PATs for GPT-4o, o1-mini, o3-mini."
          keys={local.openaiApiKeys}
          onChange={(keys) => setLocal({ ...local, openaiApiKeys: keys })}
          placeholder="sk-... or ghp_..."
          modelId={local.openaiModel}
          onModelChange={(m) => setLocal({ ...local, openaiModel: m })}
          modelOptions={OPENAI_MODELS}
          modelLabel="OpenAI / GitHub Model"
        />

        {/* Fix #1: Deepgram now uses KeyListEditor writing to deepgramApiKeys[] + Nova-3/Nova-2 selector! */}
        <KeyListEditor
          title="Deepgram (Live WebSocket STT)"
          badge="Streaming"
          badgeColor="text-purple-400 bg-purple-400/10 border-purple-400/20"
          activeRole={local.sttProvider === 'deepgram' ? 'STT' : ''}
          linkText="Get Free Key →"
          linkUrl="https://console.deepgram.com/signup"
          description="Low-latency word-by-word streaming transcription with auto-reconnect and Nova-3 keyterm prompting."
          keys={local.deepgramApiKeys}
          onChange={(keys) => setLocal({ ...local, deepgramApiKeys: keys })}
          placeholder="Enter Deepgram API Key"
          modelId={local.deepgramModel || 'nova-3'}
          onModelChange={(m) =>
            setLocal({ ...local, deepgramModel: m as AppSettings['deepgramModel'] })
          }
          modelOptions={DEEPGRAM_MODELS}
          modelLabel="Deepgram Model"
        />

        {/* Custom OpenAI-Compatible Endpoint (Ollama / LM Studio / Proxy) */}
        <div className="p-4 rounded-xl bg-dark-800/80 border border-purple-500/20 space-y-3">
          <div className="flex items-center gap-2">
            <Server size={15} className="text-purple-400" />
            <h3 className="text-sm font-semibold text-dark-100">
              Custom OpenAI-Compatible Endpoint (Optional)
            </h3>
          </div>
          <p className="text-xs text-dark-400">
            Connect Ollama (<code className="text-purple-300">http://localhost:11434/v1</code>), LM
            Studio, vLLM, or any OpenAI-compatible gateway.
          </p>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <input
              type="text"
              value={local.customBaseUrl}
              onChange={(e) => setLocal({ ...local, customBaseUrl: e.target.value })}
              placeholder="http://localhost:11434/v1"
              className="px-3 py-1.5 bg-dark-900 border border-dark-600 rounded-lg text-xs text-dark-100"
            />
            <input
              type="text"
              value={local.customModel}
              onChange={(e) => setLocal({ ...local, customModel: e.target.value })}
              placeholder="Model name (e.g. llama3.2:latest)"
              className="px-3 py-1.5 bg-dark-900 border border-dark-600 rounded-lg text-xs text-dark-100"
            />
          </div>
          <input
            type="password"
            value={local.customApiKeys[0] || ''}
            onChange={(e) =>
              setLocal({
                ...local,
                customApiKeys: e.target.value ? [e.target.value] : []
              })
            }
            placeholder="Optional API key (leave blank for local Ollama/LM Studio)"
            className="w-full px-3 py-1.5 bg-dark-900 border border-dark-600 rounded-lg text-xs text-dark-100"
          />
        </div>

        {/* Coding Language */}
        <div className="p-4 rounded-xl bg-dark-800/80 border border-emerald-500/20 space-y-3">
          <div className="flex items-center gap-2">
            <Code2 size={16} className="text-emerald-400" />
            <h3 className="text-sm font-semibold text-dark-100">LeetCode &amp; Coding Language</h3>
          </div>
          <div className="grid grid-cols-3 gap-2.5">
            {(
              [
                { id: 'cpp', name: 'C++', badge: 'C++17/20' },
                { id: 'python', name: 'Python', badge: 'Python 3' },
                { id: 'java', name: 'Java', badge: 'Java 17+' }
              ] as const
            ).map((lang) => (
              <button
                key={lang.id}
                type="button"
                onClick={() => setLocal({ ...local, codingLanguage: lang.id })}
                className={`p-2.5 rounded-lg border text-left transition-all ${
                  local.codingLanguage === lang.id
                    ? 'bg-blue-600/20 border-blue-500 text-dark-100'
                    : 'bg-dark-900 border-dark-600 text-dark-300 hover:bg-dark-800'
                }`}
              >
                <div className="text-xs font-semibold">{lang.name}</div>
                <div className="text-[10px] text-dark-400 font-mono">{lang.badge}</div>
              </button>
            ))}
          </div>
        </div>

        {/* Fallback Resume Text */}
        <div className="p-4 rounded-xl bg-dark-800/80 border border-dark-700 space-y-2">
          <label className="text-sm font-semibold text-dark-100">
            Default Resume Summary (Fallback when no KB Profile is active)
          </label>
          <textarea
            value={local.resumeDescription}
            onChange={(e) => setLocal({ ...local, resumeDescription: e.target.value })}
            rows={4}
            placeholder="Paste a short resume summary or select a multi-document profile in Dashboard → Knowledge Base..."
            className="w-full px-3 py-2 bg-dark-900 border border-dark-600 rounded-lg text-xs text-dark-100 resize-y custom-scrollbar"
          />
        </div>

        {/* Behavior, Screenshot & Security Options */}
        <div className="p-4 rounded-xl bg-dark-800/80 border border-dark-700 space-y-4">
          <div className="flex items-center gap-2">
            <Shield size={15} className="text-emerald-400" />
            <h3 className="text-sm font-semibold text-dark-100">Behavior, Capture &amp; Privacy</h3>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1">
              <label className="text-xs font-medium text-dark-300">Default Screenshot Mode</label>
              <select
                value={local.screenshotMode}
                onChange={(e) =>
                  setLocal({
                    ...local,
                    screenshotMode: e.target.value as AppSettings['screenshotMode']
                  })
                }
                className="w-full px-3 py-1.5 bg-dark-900 border border-dark-600 rounded-lg text-xs text-dark-100"
              >
                <option value="region">Interactive Region Selection</option>
                <option value="fullscreen">Full Active Screen</option>
              </select>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium text-dark-300">UI Language</label>
              <select
                value={local.uiLanguage}
                onChange={(e) =>
                  setLocal({ ...local, uiLanguage: e.target.value as UiLanguage })
                }
                className="w-full px-3 py-1.5 bg-dark-900 border border-dark-600 rounded-lg text-xs text-dark-100"
              >
                <option value="en">English</option>
                <option value="hi">हिन्दी (Hindi)</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 text-xs text-dark-200">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={local.showScreenPreview}
                onChange={(e) => setLocal({ ...local, showScreenPreview: e.target.checked })}
              />
              <span>Show screenshot preview before sending</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={local.alwaysOnTop}
                onChange={(e) => setLocal({ ...local, alwaysOnTop: e.target.checked })}
              />
              <span>Always on top (overlay)</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={local.hideDockIcon}
                onChange={(e) => setLocal({ ...local, hideDockIcon: e.target.checked })}
              />
              <span>Hide Dock / Taskbar icon (tray / menu bar only)</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={local.hideDashboardFromCapture ?? true}
                onChange={(e) =>
                  setLocal({ ...local, hideDashboardFromCapture: e.target.checked })
                }
              />
              <span>Hide Dashboard from screen capture &amp; sharing</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={local.autoHideDashboardOnStart ?? true}
                onChange={(e) =>
                  setLocal({ ...local, autoHideDashboardOnStart: e.target.checked })
                }
              />
              <span>Auto-hide Dashboard when starting interview</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={local.autoStart}
                onChange={(e) => setLocal({ ...local, autoStart: e.target.checked })}
              />
              <span>Launch on login</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={local.sessionOnlyKeys}
                onChange={(e) => setLocal({ ...local, sessionOnlyKeys: e.target.checked })}
              />
              <span>Session-only keys (never write keys to disk)</span>
            </label>
          </div>

          <div className="space-y-1.5 pt-2 border-t border-dark-700">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-dark-200">Whisper Chunk Silence Window</span>
              <span className="text-dark-400 font-mono">{local.whisperSilenceMs || 750}ms</span>
            </div>
            <input
              type="range"
              min="400"
              max="1500"
              step="50"
              value={local.whisperSilenceMs || 750}
              onChange={(e) => setLocal({ ...local, whisperSilenceMs: Number(e.target.value) })}
              className="w-full accent-blue-500"
            />
            <p className="text-[11px] text-dark-500">
              Higher values prevent mid-sentence splits when the interviewer pauses to breathe (recommended: 750ms).
            </p>
          </div>

          <div className="space-y-1.5 pt-2 border-t border-dark-700">
            <label className="text-xs font-semibold text-dark-200">
              Custom STT Vocabulary / Jargon Boost (comma-separated)
            </label>
            <input
              type="text"
              value={local.sttKeyterms || ''}
              onChange={(e) => setLocal({ ...local, sttKeyterms: e.target.value })}
              placeholder="Kubernetes, gRPC, PostgreSQL, FastAPI, Redis, Stripe"
              className="w-full px-3 py-1.5 bg-dark-900 border border-dark-600 rounded-lg text-xs text-dark-100"
            />
            <p className="text-[11px] text-dark-500">
              Merged automatically with technical terms extracted from your active Knowledge Base Profile.
            </p>
          </div>

          <div className="space-y-1.5 pt-2 border-t border-dark-700">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-dark-200">Silence Pause Threshold</span>
              <span className="text-dark-400 font-mono">{local.pauseThreshold}ms</span>
            </div>
            <input
              type="range"
              min="800"
              max="3000"
              step="100"
              value={local.pauseThreshold}
              onChange={(e) => setLocal({ ...local, pauseThreshold: Number(e.target.value) })}
              className="w-full accent-blue-500"
            />
          </div>

          <div className="space-y-1.5 pt-2 border-t border-dark-700">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-dark-200">Overlay Opacity</span>
              <span className="text-dark-400 font-mono">{Math.round(local.windowOpacity * 100)}%</span>
            </div>
            <input
              type="range"
              min="0.15"
              max="1"
              step="0.05"
              value={local.windowOpacity}
              onChange={(e) => {
                const v = Number(e.target.value)
                setLocal({ ...local, windowOpacity: v })
                if (!embedded) window.api.setWindowOpacity(v)
              }}
              className="w-full accent-blue-500"
            />
          </div>
        </div>
      </div>

      {/* Footer */}
      <div className="shrink-0 flex items-center justify-between px-5 py-3.5 border-t border-dark-700 bg-dark-900">
        <div className="flex items-center gap-2 text-xs">
          {saveStatus === 'error' && (
            <span className="flex items-center gap-1.5 text-red-400">
              <AlertCircle size={14} /> Failed to save
            </span>
          )}
          {saveStatus === 'saved' && (
            <span className="flex items-center gap-1.5 text-green-400">
              <CheckCircle size={14} /> Saved!
            </span>
          )}
        </div>

        <div className="flex gap-2">
          {onCancel && (
            <button
              onClick={handleCancel}
              className="px-3.5 py-1.5 text-xs font-medium text-dark-300 hover:text-dark-100"
            >
              Cancel
            </button>
          )}
          <button
            onClick={handleSave}
            disabled={saveStatus === 'saving'}
            className="flex items-center gap-1.5 px-4 py-1.5 bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium rounded-lg disabled:opacity-50"
          >
            <Save size={14} />
            <span>{saveStatus === 'saving' ? 'Saving...' : 'Save Settings'}</span>
          </button>
        </div>
      </div>
    </div>
  )
}

export function SettingsModal(): React.JSX.Element | null {
  const { settings, securityWarning, showSettings, setShowSettings, setSettings } =
    useInterviewStore()

  if (!showSettings) return null

  return (
    <div
      data-interactive="true"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm modal-container"
    >
      <div className="w-full max-w-2xl mx-4 bg-dark-900 rounded-xl border border-dark-700 shadow-2xl flex flex-col h-[90vh] max-h-[90vh] overflow-hidden">
        <div className="shrink-0 flex items-center justify-between px-5 py-3.5 border-b border-dark-700">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-600">
              <Mic className="h-4 w-4 text-white" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-dark-100">Quick Settings</h2>
              <p className="text-[11px] text-dark-400">
                For Knowledge Base, Audio Tests, Permissions &amp; Shortcuts open Dashboard
              </p>
            </div>
          </div>
          <button
            onClick={() => {
              window.api.setWindowOpacity(settings.windowOpacity)
              setShowSettings(false)
            }}
            className="p-1.5 rounded hover:bg-dark-700 text-dark-400 hover:text-dark-200"
          >
            <X size={18} />
          </button>
        </div>

        <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
          <SettingsForm
            initialSettings={settings}
            securityWarning={securityWarning}
            onSaved={(saved) => {
              setSettings(saved)
              setTimeout(() => setShowSettings(false), 600)
            }}
            onCancel={() => setShowSettings(false)}
          />
        </div>
      </div>
    </div>
  )
}
