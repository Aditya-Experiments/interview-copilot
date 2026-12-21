import { config } from 'dotenv'
import { app, safeStorage } from 'electron'
import * as fs from 'fs'
import * as path from 'path'
import {
  AppSettings,
  DEFAULT_AUDIO_CONFIG,
  DEFAULT_SHORTCUTS,
  SecurityWarning,
  SettingsSnapshot
} from '../../shared/types'

config()

const getEnvApiKey = (key: string): string => {
  return process.env[key] || process.env[`VITE_${key}`] || ''
}

export const DEFAULT_SETTINGS: AppSettings = {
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

  groqApiKey: getEnvApiKey('GROQ_API_KEY') || '',
  geminiApiKey: getEnvApiKey('GEMINI_API_KEY') || '',
  openaiApiKey: getEnvApiKey('OPENAI_API_KEY') || '',
  deepgramApiKey: getEnvApiKey('DEEPGRAM_API_KEY') || '',
  customApiKey: '',

  openaiModel:
    process.env.OPENAI_MODEL ||
    process.env.VITE_OPENAI_MODEL ||
    'gpt-4o-mini',
  groqModel: process.env.GROQ_MODEL || process.env.VITE_GROQ_MODEL || 'qwen/qwen3.8-27b',
  geminiModel: process.env.GEMINI_MODEL || process.env.VITE_GEMINI_MODEL || 'gemini-3.5-flash-lite',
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
  hideDockIcon: true,
  hideDashboardFromCapture: true,
  autoHideDashboardOnStart: true,
  screenshotMode: 'region',
  showScreenPreview: true,
  resumeDescription: '',
  activeProfileId: '',

  audioConfig: { ...DEFAULT_AUDIO_CONFIG },
  shortcuts: { ...DEFAULT_SHORTCUTS }
}

const decryptKeyList = (
  savedSettings: Record<string, any>,
  keyField: string,
  encField: string
): string[] => {
  const result: string[] = []
  if (Array.isArray(savedSettings[keyField])) {
    for (const k of savedSettings[keyField]) {
      if (typeof k === 'string' && k.trim() && !result.includes(k.trim())) {
        result.push(k.trim())
      }
    }
  }
  if (Array.isArray(savedSettings[encField]) && safeStorage.isEncryptionAvailable()) {
    for (const enc of savedSettings[encField]) {
      try {
        const decrypted = safeStorage.decryptString(Buffer.from(enc, 'base64')).trim()
        if (decrypted && !result.includes(decrypted)) {
          result.push(decrypted)
        }
      } catch {
        // ignore decryption failure (e.g. rotated keychain)
      }
    }
    delete savedSettings[encField]
  }
  return result
}

const encryptKeyList = (
  settingsToSave: Record<string, any>,
  keyField: string,
  encField: string,
  canEncrypt: boolean,
  sessionOnly: boolean
): void => {
  const keys: string[] = Array.isArray(settingsToSave[keyField])
    ? (settingsToSave[keyField] as string[]).map((k) => k.trim()).filter(Boolean)
    : []

  if (sessionOnly) {
    settingsToSave[keyField] = []
    delete settingsToSave[encField]
    return
  }

  if (keys.length > 0 && canEncrypt) {
    settingsToSave[encField] = keys.map((k) => safeStorage.encryptString(k).toString('base64'))
    settingsToSave[keyField] = []
  } else {
    settingsToSave[keyField] = keys
    delete settingsToSave[encField]
  }
}

export class SettingsManager {
  private settingsPath: string
  private settings: AppSettings

  constructor(customPath?: string) {
    this.settingsPath = customPath || path.join(app.getPath('userData'), 'settings.json')
    this.settings = this.loadSettings()
  }

  getStorageBackend(): string {
    try {
      if (typeof safeStorage.getSelectedStorageBackend === 'function') {
        return safeStorage.getSelectedStorageBackend()
      }
      return safeStorage.isEncryptionAvailable() ? 'os_keychain' : 'unavailable'
    } catch {
      return 'unavailable'
    }
  }

  getSecurityWarning(): SecurityWarning | null {
    if (this.settings.sessionOnlyKeys) return null

    if (!safeStorage.isEncryptionAvailable()) {
      return {
        code: 'encryption_unavailable',
        message:
          'OS keychain encryption is unavailable. API keys would be stored in plaintext unless you enable "Session-Only Keys".'
      }
    }

    if (process.platform === 'linux' && this.getStorageBackend() === 'basic_text') {
      return {
        code: 'linux_basic_text',
        message:
          'Linux keyring (GNOME Keyring/KWallet) not detected. Electron falls back to insecure basic_text storage — enable "Session-Only Keys" to avoid saving keys to disk.'
      }
    }

    return null
  }

  getSnapshot(): SettingsSnapshot {
    return {
      settings: this.getSettings(),
      securityWarning: this.getSecurityWarning(),
      storageBackend: this.getStorageBackend()
    }
  }

  private normalizeKeys(arr: unknown, single?: unknown): string[] {
    const out: string[] = []
    if (Array.isArray(arr)) {
      for (const item of arr) {
        if (typeof item === 'string' && item.trim() && !out.includes(item.trim())) {
          out.push(item.trim())
        }
      }
    }
    if (typeof single === 'string' && single.trim() && !out.includes(single.trim())) {
      out.push(single.trim())
    }
    return out
  }

  private loadSettings(): AppSettings {
    try {
      if (fs.existsSync(this.settingsPath)) {
        const data = fs.readFileSync(this.settingsPath, 'utf-8')
        const savedSettings = JSON.parse(data) as Record<string, any>

        const groqKeys = decryptKeyList(savedSettings, 'groqApiKeys', 'groqApiKeysEncrypted')
        const geminiKeys = decryptKeyList(savedSettings, 'geminiApiKeys', 'geminiApiKeysEncrypted')
        const openaiKeys = decryptKeyList(savedSettings, 'openaiApiKeys', 'openaiApiKeysEncrypted')
        const deepgramKeys = decryptKeyList(
          savedSettings,
          'deepgramApiKeys',
          'deepgramApiKeysEncrypted'
        )
        const customKeys = decryptKeyList(savedSettings, 'customApiKeys', 'customApiKeysEncrypted')

        // Decrypt legacy single-key fields
        if (safeStorage.isEncryptionAvailable()) {
          const legacyMap: Array<{ enc: string; target: string[] }> = [
            { enc: 'groqApiKeyEncrypted', target: groqKeys },
            { enc: 'geminiApiKeyEncrypted', target: geminiKeys },
            { enc: 'deepgramApiKeyEncrypted', target: deepgramKeys },
            { enc: 'customApiKeyEncrypted', target: customKeys }
          ]
          for (const { enc, target } of legacyMap) {
            if (savedSettings[enc]) {
              try {
                const k = safeStorage.decryptString(Buffer.from(savedSettings[enc], 'base64')).trim()
                if (k && !target.includes(k)) target.push(k)
              } catch {
                // ignore
              }
              delete savedSettings[enc]
            }
          }
          if (savedSettings.openaiApiKeyEncrypted) {
            try {
              const k = safeStorage
                .decryptString(Buffer.from(savedSettings.openaiApiKeyEncrypted, 'base64'))
                .trim()
              if (k) {
                if (k.startsWith('gsk_') && !groqKeys.includes(k)) groqKeys.push(k)
                else if ((k.startsWith('AIza') || k.startsWith('AQ.')) && !geminiKeys.includes(k))
                  geminiKeys.push(k)
                else if (!openaiKeys.includes(k)) openaiKeys.push(k)
              }
            } catch {
              // ignore
            }
            delete savedSettings.openaiApiKeyEncrypted
          }
        }

        // Migrate any plain single-key fields that existed on disk
        if (typeof savedSettings.groqApiKey === 'string' && savedSettings.groqApiKey.trim()) {
          const k = savedSettings.groqApiKey.trim()
          if (!groqKeys.includes(k)) groqKeys.push(k)
        }
        if (typeof savedSettings.geminiApiKey === 'string' && savedSettings.geminiApiKey.trim()) {
          const k = savedSettings.geminiApiKey.trim()
          if (!geminiKeys.includes(k)) geminiKeys.push(k)
        }
        if (typeof savedSettings.deepgramApiKey === 'string' && savedSettings.deepgramApiKey.trim()) {
          const k = savedSettings.deepgramApiKey.trim()
          if (!deepgramKeys.includes(k)) deepgramKeys.push(k)
        }
        if (typeof savedSettings.customApiKey === 'string' && savedSettings.customApiKey.trim()) {
          const k = savedSettings.customApiKey.trim()
          if (!customKeys.includes(k)) customKeys.push(k)
        }
        if (typeof savedSettings.openaiApiKey === 'string' && savedSettings.openaiApiKey.trim()) {
          const k = savedSettings.openaiApiKey.trim()
          if (k.startsWith('gsk_') && !groqKeys.includes(k)) groqKeys.push(k)
          else if ((k.startsWith('AIza') || k.startsWith('AQ.')) && !geminiKeys.includes(k))
            geminiKeys.push(k)
          else if (!openaiKeys.includes(k)) openaiKeys.push(k)
        }

        // One-time migration: old installs persisted the legacy default hideDockIcon: false.
        // Default existing installs to hidden-from-taskbar/dock once; future user toggles are preserved.
        const needsHideDockMigration = savedSettings._hideDockIconDefaultV2 !== true
        delete savedSettings._hideDockIconDefaultV2

        const loaded: AppSettings = {
          ...DEFAULT_SETTINGS,
          ...savedSettings,
          hideDockIcon: needsHideDockMigration
            ? true
            : Boolean(savedSettings.hideDockIcon ?? DEFAULT_SETTINGS.hideDockIcon),
          groqApiKeys: groqKeys,
          geminiApiKeys: geminiKeys,
          openaiApiKeys: openaiKeys,
          deepgramApiKeys: deepgramKeys,
          customApiKeys: customKeys,
          groqApiKey: groqKeys[0] || '',
          geminiApiKey: geminiKeys[0] || '',
          openaiApiKey: openaiKeys[0] || groqKeys[0] || geminiKeys[0] || '',
          deepgramApiKey: deepgramKeys[0] || '',
          customApiKey: customKeys[0] || '',
          audioConfig: {
            ...DEFAULT_AUDIO_CONFIG,
            ...(savedSettings.audioConfig || {})
          },
          shortcuts: {
            ...DEFAULT_SHORTCUTS,
            ...(savedSettings.shortcuts || {})
          }
        }

        if (!['cpp', 'python', 'java'].includes(loaded.codingLanguage)) {
          loaded.codingLanguage = 'cpp'
        }
        loaded.windowOpacity = Math.max(0.15, Math.min(1, Number(loaded.windowOpacity) || 1))
        return loaded
      }
    } catch (error) {
      console.error('Failed to load settings:', error)
    }

    const envGroq = this.normalizeKeys([], DEFAULT_SETTINGS.groqApiKey)
    const envGemini = this.normalizeKeys([], DEFAULT_SETTINGS.geminiApiKey)
    const envOpenAI = this.normalizeKeys([], DEFAULT_SETTINGS.openaiApiKey)
    const envDeepgram = this.normalizeKeys([], DEFAULT_SETTINGS.deepgramApiKey)
    return {
      ...DEFAULT_SETTINGS,
      groqApiKeys: envGroq,
      geminiApiKeys: envGemini,
      openaiApiKeys: envOpenAI,
      deepgramApiKeys: envDeepgram,
      customApiKeys: [],
      audioConfig: { ...DEFAULT_AUDIO_CONFIG },
      shortcuts: { ...DEFAULT_SHORTCUTS }
    }
  }

  private saveSettings(): void {
    try {
      const dir = path.dirname(this.settingsPath)
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true })
      }
      const settingsToSave: Record<string, any> = { ...this.settings }
      const canEncrypt = safeStorage.isEncryptionAvailable()
      const sessionOnly = Boolean(this.settings.sessionOnlyKeys)

      encryptKeyList(settingsToSave, 'groqApiKeys', 'groqApiKeysEncrypted', canEncrypt, sessionOnly)
      encryptKeyList(
        settingsToSave,
        'geminiApiKeys',
        'geminiApiKeysEncrypted',
        canEncrypt,
        sessionOnly
      )
      encryptKeyList(
        settingsToSave,
        'openaiApiKeys',
        'openaiApiKeysEncrypted',
        canEncrypt,
        sessionOnly
      )
      encryptKeyList(
        settingsToSave,
        'deepgramApiKeys',
        'deepgramApiKeysEncrypted',
        canEncrypt,
        sessionOnly
      )
      encryptKeyList(
        settingsToSave,
        'customApiKeys',
        'customApiKeysEncrypted',
        canEncrypt,
        sessionOnly
      )

      // Strip legacy single-key fields on disk (arrays hold the authoritative encrypted lists)
      delete settingsToSave.groqApiKey
      delete settingsToSave.geminiApiKey
      delete settingsToSave.openaiApiKey
      delete settingsToSave.deepgramApiKey
      delete settingsToSave.customApiKey

      // Mark v2 stealth taskbar default migration complete so explicit user toggles persist
      settingsToSave._hideDockIconDefaultV2 = true

      fs.writeFileSync(this.settingsPath, JSON.stringify(settingsToSave, null, 2))
    } catch (error) {
      console.error('Failed to save settings:', error)
    }
  }

  getSettings(): AppSettings {
    return {
      ...this.settings,
      groqApiKeys: [...this.settings.groqApiKeys],
      geminiApiKeys: [...this.settings.geminiApiKeys],
      openaiApiKeys: [...this.settings.openaiApiKeys],
      deepgramApiKeys: [...this.settings.deepgramApiKeys],
      customApiKeys: [...this.settings.customApiKeys],
      audioConfig: { ...this.settings.audioConfig },
      shortcuts: { ...this.settings.shortcuts }
    }
  }

  updateSettings(updates: Partial<AppSettings>): AppSettings {
    const merged: AppSettings = {
      ...this.settings,
      ...updates,
      audioConfig: {
        ...this.settings.audioConfig,
        ...(updates.audioConfig || {})
      },
      shortcuts: {
        ...this.settings.shortcuts,
        ...(updates.shortcuts || {})
      }
    }

    // Keep arrays and single-key aliases strictly synchronized in both directions
    if (updates.groqApiKeys !== undefined) {
      merged.groqApiKeys = this.normalizeKeys(updates.groqApiKeys)
      merged.groqApiKey = merged.groqApiKeys[0] || ''
    } else if (updates.groqApiKey !== undefined) {
      merged.groqApiKeys = this.normalizeKeys([], updates.groqApiKey)
      merged.groqApiKey = merged.groqApiKeys[0] || ''
    }

    if (updates.geminiApiKeys !== undefined) {
      merged.geminiApiKeys = this.normalizeKeys(updates.geminiApiKeys)
      merged.geminiApiKey = merged.geminiApiKeys[0] || ''
    } else if (updates.geminiApiKey !== undefined) {
      merged.geminiApiKeys = this.normalizeKeys([], updates.geminiApiKey)
      merged.geminiApiKey = merged.geminiApiKeys[0] || ''
    }

    if (updates.openaiApiKeys !== undefined) {
      merged.openaiApiKeys = this.normalizeKeys(updates.openaiApiKeys)
      merged.openaiApiKey = merged.openaiApiKeys[0] || ''
    } else if (updates.openaiApiKey !== undefined && updates.openaiApiKey !== merged.groqApiKey && updates.openaiApiKey !== merged.geminiApiKey) {
      merged.openaiApiKeys = this.normalizeKeys([], updates.openaiApiKey)
      merged.openaiApiKey = merged.openaiApiKeys[0] || ''
    }

    if (updates.deepgramApiKeys !== undefined) {
      merged.deepgramApiKeys = this.normalizeKeys(updates.deepgramApiKeys)
      merged.deepgramApiKey = merged.deepgramApiKeys[0] || ''
    } else if (updates.deepgramApiKey !== undefined) {
      merged.deepgramApiKeys = this.normalizeKeys([], updates.deepgramApiKey)
      merged.deepgramApiKey = merged.deepgramApiKeys[0] || ''
    }

    if (updates.customApiKeys !== undefined) {
      merged.customApiKeys = this.normalizeKeys(updates.customApiKeys)
      merged.customApiKey = merged.customApiKeys[0] || ''
    } else if (updates.customApiKey !== undefined) {
      merged.customApiKeys = this.normalizeKeys([], updates.customApiKey)
      merged.customApiKey = merged.customApiKeys[0] || ''
    }

    merged.windowOpacity = Math.max(0.15, Math.min(1, Number(merged.windowOpacity) || 1))
    this.settings = merged
    this.saveSettings()
    return this.getSettings()
  }

  hasApiKeys(): boolean {
    return Boolean(
      this.settings.groqApiKeys.length > 0 ||
        this.settings.geminiApiKeys.length > 0 ||
        this.settings.openaiApiKeys.length > 0 ||
        this.settings.deepgramApiKeys.length > 0 ||
        (this.settings.customBaseUrl.trim() && this.settings.customModel.trim())
    )
  }

  getSetting<K extends keyof AppSettings>(key: K): AppSettings[K] {
    return this.settings[key]
  }

  setSetting<K extends keyof AppSettings>(key: K, value: AppSettings[K]): void {
    this.updateSettings({ [key]: value } as Partial<AppSettings>)
  }
}
