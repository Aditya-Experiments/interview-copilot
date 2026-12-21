import { describe, expect, it, vi } from 'vitest'
import * as fs from 'fs'
import * as os from 'os'
import * as path from 'path'

vi.mock('electron', () => ({
  app: { getPath: () => os.tmpdir(), isPackaged: false },
  safeStorage: {
    isEncryptionAvailable: () => true,
    getSelectedStorageBackend: () => 'basic_text',
    encryptString: (s: string) => Buffer.from(`enc:${s}`, 'utf-8'),
    decryptString: (b: Buffer) => b.toString('utf-8').replace(/^enc:/, '')
  }
}))

import { SettingsManager } from '../src/main/services/settingsManager'

describe('SettingsManager', () => {
  it('persists Deepgram API keys across reload via encrypted array', () => {
    const tmp = path.join(os.tmpdir(), `ic-settings-${Date.now()}.json`)
    try {
      const m1 = new SettingsManager(tmp)
      m1.updateSettings({ deepgramApiKey: 'dg_test_key_123' })
      expect(m1.hasApiKeys()).toBe(true)

      const raw = JSON.parse(fs.readFileSync(tmp, 'utf-8'))
      expect(raw.deepgramApiKey).toBeUndefined()
      expect(raw.deepgramApiKeys).toEqual([])
      expect(raw.deepgramApiKeysEncrypted).toHaveLength(1)

      const m2 = new SettingsManager(tmp)
      expect(m2.getSettings().deepgramApiKeys).toEqual(['dg_test_key_123'])
      expect(m2.getSettings().deepgramApiKey).toBe('dg_test_key_123')
      expect(m2.hasApiKeys()).toBe(true)
    } finally {
      if (fs.existsSync(tmp)) fs.unlinkSync(tmp)
    }
  })

  it('never writes API keys to disk when sessionOnlyKeys is enabled', () => {
    const tmp = path.join(os.tmpdir(), `ic-session-only-${Date.now()}.json`)
    try {
      const m = new SettingsManager(tmp)
      m.updateSettings({
        sessionOnlyKeys: true,
        groqApiKeys: ['gsk_secret_123456789'],
        openaiApiKeys: ['sk-secret-123456789']
      })
      const raw = JSON.parse(fs.readFileSync(tmp, 'utf-8'))
      expect(raw.groqApiKeys).toEqual([])
      expect(raw.groqApiKeysEncrypted).toBeUndefined()
      expect(raw.openaiApiKeys).toEqual([])
      expect(raw.openaiApiKeysEncrypted).toBeUndefined()
    } finally {
      if (fs.existsSync(tmp)) fs.unlinkSync(tmp)
    }
  })

  it('clamps windowOpacity safely between 0.15 and 1.0', () => {
    const tmp = path.join(os.tmpdir(), `ic-opacity-${Date.now()}.json`)
    try {
      const m = new SettingsManager(tmp)
      expect(m.updateSettings({ windowOpacity: 0.01 }).windowOpacity).toBe(0.15)
      expect(m.updateSettings({ windowOpacity: 4.5 }).windowOpacity).toBe(1)
    } finally {
      if (fs.existsSync(tmp)) fs.unlinkSync(tmp)
    }
  })

  it('defaults hideDockIcon to true and migrates legacy false once while preserving future toggles', () => {
    const tmp = path.join(os.tmpdir(), `ic-taskbar-${Date.now()}.json`)
    try {
      // Fresh install defaults to hidden from taskbar/dock
      const fresh = new SettingsManager(tmp)
      expect(fresh.getSettings().hideDockIcon).toBe(true)

      // Legacy config saved with old default false (no migration flag) migrates once to true
      fs.writeFileSync(tmp, JSON.stringify({ hideDockIcon: false }))
      const migrated = new SettingsManager(tmp)
      expect(migrated.getSettings().hideDockIcon).toBe(true)

      // Explicit user choice after migration persists across reload
      migrated.updateSettings({ hideDockIcon: false })
      const reloaded = new SettingsManager(tmp)
      expect(reloaded.getSettings().hideDockIcon).toBe(false)
    } finally {
      if (fs.existsSync(tmp)) fs.unlinkSync(tmp)
    }
  })
})
