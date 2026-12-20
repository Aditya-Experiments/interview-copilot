import { describe, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({
  app: { getPath: () => '/tmp', getVersion: () => '2.0.0', isPackaged: false },
  globalShortcut: { register: () => true, unregisterAll: () => undefined },
  shell: { openExternal: vi.fn() },
  dialog: { showSaveDialog: vi.fn() }
}))

import { redactSecrets } from '../src/main/services/logService'
import { countFillerWords } from '../src/main/services/practiceService'
import { ShortcutManager } from '../src/main/services/shortcutManager'
import { isNewerVersion } from '../src/main/services/updateService'
import { DEFAULT_SHORTCUTS } from '../src/shared/types'

describe('Security & utility services', () => {
  it('redacts provider API keys and bearer tokens from logs', () => {
    const raw =
      'Failed calling ?key=AIzaSyAbcDef1234567890 with gsk_1234567890abcdef and sk-proj1234567890 Authorization: Bearer mysecrettoken'
    const clean = redactSecrets(raw)
    expect(clean).not.toContain('AIzaSyAbcDef1234567890')
    expect(clean).not.toContain('gsk_1234567890abcdef')
    expect(clean).not.toContain('sk-proj1234567890')
    expect(clean).not.toContain('mysecrettoken')
  })

  it('detects shortcut conflicts across actions', () => {
    const conflicts = ShortcutManager.findConflicts({
      ...DEFAULT_SHORTCUTS,
      stealthClear: DEFAULT_SHORTCUTS.screenshotSolve
    })
    expect(conflicts.length).toBe(1)
  })

  it('counts filler words accurately for mock practice reports', () => {
    expect(countFillerWords('Um, I basically like used Redis, you know, uh yeah.')).toBe(5)
  })

  it('compares semver strings for update checks', () => {
    expect(isNewerVersion('2.1.0', '2.0.0')).toBe(true)
    expect(isNewerVersion('2.0.0', '2.0.0')).toBe(false)
    expect(isNewerVersion('1.9.9', '2.0.0')).toBe(false)
  })
})
