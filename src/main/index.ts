import { electronApp, optimizer } from '@electron-toolkit/utils'
import { app, desktopCapturer, powerMonitor, screen, session } from 'electron'
import { cleanupIpcHandlers, initializeIpcHandlers } from './ipc/handlers'
import { logService } from './services/logService'
import { SettingsManager } from './services/settingsManager'
import { shortcutManager } from './services/shortcutManager'
import { WindowController } from './services/windowController'

logService.init()

// Single-instance lock prevents duplicate Windows/Linux overlays fighting over global shortcuts & JSON stores
const gotSingleInstanceLock = app.requestSingleInstanceLock()
if (!gotSingleInstanceLock) {
  app.quit()
}

let windowController: WindowController | null = null
let settingsManager: SettingsManager | null = null

app.on('second-instance', () => {
  if (!windowController) return
  // Never pop visible Dashboard during a live interview if user accidentally relaunches the app
  if (windowController.isCapturing()) {
    logService.log('info', 'System', 'Ignored second-instance Dashboard pop during live interview')
    return
  }
  if (windowController.isStealthHidden()) {
    windowController.toggleStealthVisibility()
  }
  const dash = windowController.getDashboardWindow()
  if (dash) {
    if (dash.isMinimized()) dash.restore()
    dash.show()
    dash.focus()
  } else {
    windowController.openDashboard()
  }
})

app.whenReady().then(() => {
  if (!gotSingleInstanceLock) return
  // Must match electron-builder.yml appId for Windows toast grouping & taskbar identity
  electronApp.setAppUserModelId('com.interview-copilot.app')

  app.on('browser-window-created', (_, window) => {
    optimizer.watchWindowShortcuts(window)
  })

  settingsManager = new SettingsManager()
  const initial = settingsManager.getSettings()

  windowController = new WindowController({
    onToggleCapture: () => {
      windowController?.getOverlayWindow()?.webContents.send('trigger-toggle-capture')
    },
    onTriggerScreenshot: () => {
      windowController?.getOverlayWindow()?.webContents.send('trigger-screenshot-solve')
    },
    onRegionSelected: (bounds, rawImage) => {
      windowController?.broadcast('region-selected', { bounds, rawImage })
    },
    onRegionCanceled: () => {
      windowController?.broadcast('region-canceled')
    },
    onPreviewAnalyze: (data) => {
      windowController?.closeScreenPreview()
      windowController?.getOverlayWindow()?.webContents.send('preview-analyze-confirmed', data)
    },
    onPreviewDismiss: () => {
      windowController?.closeScreenPreview()
    },
    onQuit: () => {
      windowController?.setQuitting(true)
      app.quit()
    }
  })

  // Apply Dock / Taskbar icon preference (stored in WindowController before windows are created)
  windowController.applyDockVisibility(Boolean(initial.hideDockIcon))

  // Grant microphone & display-capture permissions
  session.defaultSession.setPermissionRequestHandler((_webContents, permission, callback) => {
    const allowed = ['media', 'mediaKeySystem', 'audioCapture', 'display-capture']
    callback(allowed.includes(permission))
  })

  // Configure display media loopback handler (macOS 14.2+ Core Audio Tap + Windows WASAPI)
  const configureDisplayMediaHandler = (): void => {
    const useSystemPicker = Boolean(settingsManager?.getSettings().audioConfig.useSystemPicker)
    session.defaultSession.setDisplayMediaRequestHandler(
      async (_request, callback) => {
        try {
          const sources = await desktopCapturer.getSources({ types: ['screen'] })
          if (sources.length === 0) {
            callback({})
            return
          }
          const preferredId = settingsManager?.getSettings().audioConfig.systemSourceId
          const chosen = sources.find((s) => s.id === preferredId) || sources[0]
          callback({
            video: chosen,
            audio: 'loopback'
          })
        } catch {
          callback({})
        }
      },
      { useSystemPicker: process.platform === 'darwin' ? useSystemPicker : false }
    )
  }
  configureDisplayMediaHandler()

  windowController.setHideDashboardFromCapture(initial.hideDashboardFromCapture ?? true)
  windowController.createOverlayWindow(initial.windowOpacity, initial.alwaysOnTop)
  if (initial.hideDockIcon) {
    windowController.applyDockVisibility(true)
  }
  windowController.setupTray()

  // Recover overlay bounds, DWM content protection, and shortcuts on DPI changes or sleep/wake
  screen.on('display-metrics-changed', () => {
    windowController?.reapplyPlatformProtections()
  })
  screen.on('display-removed', () => {
    windowController?.ensureOverlayOnScreen()
  })
  powerMonitor.on('suspend', () => {
    logService.log('info', 'Power', 'System entering suspend')
    windowController?.broadcast('system-power-event', 'suspend')
  })
  powerMonitor.on('resume', () => {
    logService.log('info', 'Power', 'System resumed — reapplying protections and shortcuts')
    windowController?.reapplyPlatformProtections()
    const currentShortcuts = settingsManager?.getSettings().shortcuts
    if (currentShortcuts) {
      shortcutManager.registerAll(currentShortcuts)
    }
    windowController?.broadcast('system-power-event', 'resume')
  })

  initializeIpcHandlers(windowController, settingsManager, configureDisplayMediaHandler)

  shortcutManager.setHandlers({
    screenshotSolve: () => {
      windowController?.getOverlayWindow()?.webContents.send('trigger-screenshot-solve')
    },
    stealthClear: () => {
      windowController?.getOverlayWindow()?.webContents.send('trigger-stealth-clear')
    },
    toggleVisibility: () => {
      windowController?.toggleStealthVisibility()
    },
    opacityUp: () => {
      const next = windowController?.adjustOpacity(0.15)
      if (next !== undefined) {
        settingsManager?.setSetting('windowOpacity', next)
        windowController?.broadcast('settings-updated', settingsManager?.getSettings())
      }
    },
    opacityDown: () => {
      const next = windowController?.adjustOpacity(-0.15)
      if (next !== undefined) {
        settingsManager?.setSetting('windowOpacity', next)
        windowController?.broadcast('settings-updated', settingsManager?.getSettings())
      }
    },
    toggleClickThrough: () => {
      if (!windowController) return
      windowController.setClickThrough(!windowController.isClickThrough())
    },
    toggleCapture: () => {
      windowController?.getOverlayWindow()?.webContents.send('trigger-toggle-capture')
    },
    openDashboard: () => {
      // Prevent accidental Cmd/Ctrl+Shift+D from stealing focus mid-interview
      if (windowController?.isCapturing()) {
        logService.log('info', 'Shortcuts', 'Blocked accidental openDashboard hotkey during active interview')
        return
      }
      windowController?.openDashboard()
    }
  })

  const regResult = shortcutManager.registerAll(initial.shortcuts)
  if (!regResult.success) {
    logService.log('warn', 'Shortcuts', regResult.error || 'Some shortcuts failed to register')
  }

  logService.log('success', 'System', `Interview Copilot v${app.getVersion()} started`)

  app.on('activate', () => {
    if (!windowController?.getOverlayWindow()) {
      const cur = settingsManager?.getSettings()
      windowController?.createOverlayWindow(cur?.windowOpacity ?? 1, cur?.alwaysOnTop ?? true)
    } else {
      windowController?.getOverlayWindow()?.showInactive()
    }
  })
})

app.on('window-all-closed', () => {
  shortcutManager.unregisterAll()
  cleanupIpcHandlers()
  windowController?.destroyAll()
  app.quit()
})

app.on('before-quit', () => {
  windowController?.setQuitting(true)
  shortcutManager.unregisterAll()
  cleanupIpcHandlers()
  windowController?.destroyAll()
})
