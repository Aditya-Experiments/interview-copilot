import { globalShortcut } from 'electron'
import { DEFAULT_SHORTCUTS, ShortcutConfig, ShortcutUpdateResult } from '../../shared/types'

export type ShortcutAction = keyof ShortcutConfig

const ACTION_KEYS: ShortcutAction[] = [
  'screenshotSolve',
  'stealthClear',
  'toggleVisibility',
  'opacityUp',
  'opacityDown',
  'toggleClickThrough',
  'toggleCapture',
  'openDashboard'
]

export class ShortcutManager {
  private current: ShortcutConfig = { ...DEFAULT_SHORTCUTS }
  private handlers: Partial<Record<ShortcutAction, () => void>> = {}

  setHandlers(handlers: Partial<Record<ShortcutAction, () => void>>): void {
    this.handlers = handlers
  }

  getShortcuts(): ShortcutConfig {
    return { ...this.current }
  }

  static findConflicts(config: ShortcutConfig): string[] {
    const seen = new Map<string, ShortcutAction[]>()
    for (const key of ACTION_KEYS) {
      const accel = (config[key] || '').trim().toLowerCase()
      if (!accel) continue
      const list = seen.get(accel) || []
      list.push(key)
      seen.set(accel, list)
    }
    const conflicts: string[] = []
    for (const [accel, actions] of seen.entries()) {
      if (actions.length > 1) {
        conflicts.push(`${accel} (${actions.join(', ')})`)
      }
    }
    return conflicts
  }

  registerAll(config: ShortcutConfig): ShortcutUpdateResult {
    const merged: ShortcutConfig = { ...DEFAULT_SHORTCUTS, ...config }
    const conflicts = ShortcutManager.findConflicts(merged)
    if (conflicts.length > 0) {
      return {
        success: false,
        shortcuts: { ...this.current },
        conflicts,
        error: `Shortcut conflict detected: ${conflicts.join('; ')}`
      }
    }

    globalShortcut.unregisterAll()
    const failed: string[] = []

    for (const action of ACTION_KEYS) {
      const accelerator = (merged[action] || '').trim()
      if (!accelerator) continue
      const handler = this.handlers[action]
      if (!handler) continue

      try {
        const ok = globalShortcut.register(accelerator, handler)
        if (!ok) {
          failed.push(`${action}: ${accelerator}`)
        }
      } catch {
        failed.push(`${action}: ${accelerator}`)
      }
    }

    this.current = merged
    return {
      success: failed.length === 0,
      shortcuts: { ...this.current },
      failed: failed.length > 0 ? failed : undefined,
      error:
        failed.length > 0
          ? `Some shortcuts could not be registered (in use by OS or invalid): ${failed.join(', ')}`
          : undefined
    }
  }

  resetDefaults(): ShortcutUpdateResult {
    return this.registerAll({ ...DEFAULT_SHORTCUTS })
  }

  unregisterAll(): void {
    globalShortcut.unregisterAll()
  }
}

export const shortcutManager = new ShortcutManager()
