import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const createdWindows: Array<{ opts: Record<string, unknown>; instance: any }> = []

vi.mock('@electron-toolkit/utils', () => ({
  is: { dev: false }
}))

vi.mock('electron', () => {
  class MockBrowserWindow {
    opts: Record<string, unknown>
    visible = false
    opacity = 1
    destroyed = false
    focused = false
    setSkipTaskbar = vi.fn()
    setContentProtection = vi.fn()
    setAlwaysOnTop = vi.fn()
    setVisibleOnAllWorkspaces = vi.fn()
    setFullScreenable = vi.fn()
    setOpacity = vi.fn((val: number) => {
      this.opacity = val
    })
    getOpacity = vi.fn(() => this.opacity)
    setIgnoreMouseEvents = vi.fn()
    setIcon = vi.fn()
    setBounds = vi.fn()
    getBounds = vi.fn(() => ({ x: 100, y: 100, width: 420, height: 600 }))
    isDestroyed = vi.fn(() => this.destroyed)
    isVisible = vi.fn(() => this.visible)
    isFocused = vi.fn(() => this.focused)
    isMinimized = vi.fn(() => false)
    blur = vi.fn(() => {
      this.focused = false
    })
    focus = vi.fn(() => {
      this.focused = true
    })
    restore = vi.fn()
    show = vi.fn(() => {
      this.visible = true
    })
    showInactive = vi.fn(() => {
      this.visible = true
    })
    hide = vi.fn(() => {
      this.visible = false
    })
    on = vi.fn()
    once = vi.fn()
    loadFile = vi.fn()
    loadURL = vi.fn()
    webContents = {
      setWindowOpenHandler: vi.fn(),
      send: vi.fn()
    }
    constructor(opts: Record<string, unknown>) {
      this.opts = opts
      createdWindows.push({ opts, instance: this })
    }
  }

  return {
    app: { dock: undefined },
    BrowserWindow: MockBrowserWindow,
    Menu: { buildFromTemplate: vi.fn() },
    nativeImage: {
      createFromPath: vi.fn(() => ({
        isEmpty: () => true,
        resize: () => ({ setTemplateImage: vi.fn() })
      }))
    },
    screen: {
      getPrimaryDisplay: () => ({
        id: 1,
        scaleFactor: 1,
        bounds: { x: 0, y: 0, width: 1920, height: 1080 },
        workArea: { x: 0, y: 0, width: 1920, height: 1040 },
        workAreaSize: { width: 1920, height: 1040 }
      }),
      getDisplayMatching: () => ({
        id: 1,
        scaleFactor: 1,
        bounds: { x: 0, y: 0, width: 1920, height: 1080 },
        workArea: { x: 0, y: 0, width: 1920, height: 1040 },
        workAreaSize: { width: 1920, height: 1040 }
      }),
      getCursorScreenPoint: () => ({ x: 100, y: 100 })
    },
    shell: { openExternal: vi.fn() },
    Tray: vi.fn()
  }
})

import { WindowController } from '../src/main/services/windowController'

describe('WindowController Windows taskbar & stealth hiding', () => {
  const originalPlatform = process.platform

  beforeEach(() => {
    createdWindows.length = 0
    Object.defineProperty(process, 'platform', { value: 'win32', configurable: true })
  })

  afterEach(() => {
    Object.defineProperty(process, 'platform', { value: originalPlatform, configurable: true })
  })

  function makeController(): WindowController {
    return new WindowController({
      onToggleCapture: vi.fn(),
      onTriggerScreenshot: vi.fn(),
      onRegionSelected: vi.fn(),
      onRegionCanceled: vi.fn(),
      onPreviewAnalyze: vi.fn(),
      onPreviewDismiss: vi.fn(),
      onQuit: vi.fn()
    })
  }

  it('defaults to hiding both Overlay and Dashboard from taskbar on Windows and respects toggles', () => {
    const wc = makeController()

    const overlay = wc.createOverlayWindow(1, true) as any
    const dashboard = wc.openDashboard() as any

    expect(createdWindows[0].opts.skipTaskbar).toBe(true)
    expect(createdWindows[1].opts.skipTaskbar).toBe(true)
    expect(overlay.setSkipTaskbar).toHaveBeenCalledWith(true)
    expect(dashboard.setSkipTaskbar).toHaveBeenCalledWith(true)

    wc.applyDockVisibility(false)
    expect(overlay.setSkipTaskbar).toHaveBeenLastCalledWith(false)
    expect(dashboard.setSkipTaskbar).toHaveBeenLastCalledWith(false)

    wc.applyDockVisibility(true)
    expect(overlay.setSkipTaskbar).toHaveBeenLastCalledWith(true)
    expect(dashboard.setSkipTaskbar).toHaveBeenLastCalledWith(true)
  })

  it('re-enforces skipTaskbar after showInactive/show on ready-to-show and focus on Windows', () => {
    const wc = makeController()
    const overlay = wc.createOverlayWindow(1, true) as any
    const readyCall = overlay.on.mock.calls.find(([ev]: [string]) => ev === 'ready-to-show')
    const focusCall = overlay.on.mock.calls.find(([ev]: [string]) => ev === 'focus')
    expect(readyCall).toBeTruthy()
    expect(focusCall).toBeTruthy()

    overlay.showInactive.mockClear()
    overlay.setSkipTaskbar.mockClear()
    readyCall[1]()
    expect(overlay.showInactive).toHaveBeenCalledTimes(1)
    expect(overlay.setSkipTaskbar).toHaveBeenCalledWith(true)
    expect(overlay.showInactive.mock.invocationCallOrder[0]).toBeLessThan(
      overlay.setSkipTaskbar.mock.invocationCallOrder[0]
    )

    overlay.setSkipTaskbar.mockClear()
    focusCall[1]()
    expect(overlay.setSkipTaskbar).toHaveBeenCalledWith(true)
  })

  it('hides Overlay from taskbar and Alt+Tab on Windows panic-hide and restores on unhide or opacityUp', () => {
    const wc = makeController()
    wc.applyDockVisibility(false)
    const overlay = wc.createOverlayWindow(0.8, true) as any
    const dashboard = wc.openDashboard() as any
    overlay.visible = true
    dashboard.visible = true

    expect(wc.toggleStealthVisibility()).toBe(true)
    expect(overlay.setSkipTaskbar).toHaveBeenLastCalledWith(true)
    expect(overlay.hide).toHaveBeenCalledTimes(1)
    expect(dashboard.hide).toHaveBeenCalledTimes(1)

    // Unhiding via toggle restores taskbar preference & visibility
    expect(wc.toggleStealthVisibility()).toBe(false)
    expect(overlay.setSkipTaskbar).toHaveBeenLastCalledWith(false)
    expect(overlay.showInactive).toHaveBeenCalledTimes(1)

    // Panic-hide again, then recover via opacityUp
    expect(wc.toggleStealthVisibility()).toBe(true)
    expect(overlay.hide).toHaveBeenCalledTimes(2)
    wc.adjustOpacity(0.15)
    expect(overlay.setSkipTaskbar).toHaveBeenLastCalledWith(false)
    expect(overlay.showInactive).toHaveBeenCalledTimes(2)
    expect(overlay.setContentProtection).toHaveBeenLastCalledWith(true)
  })
})
