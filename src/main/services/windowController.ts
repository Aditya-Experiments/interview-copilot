import { is } from '@electron-toolkit/utils'
import { app, BrowserWindow, Menu, nativeImage, screen, shell, Tray } from 'electron'
import { join } from 'path'
import icon from '../../../resources/icon.png?asset'
import { CropBounds, ScreenPreviewData } from '../../shared/types'

export interface WindowCallbacks {
  onToggleCapture: () => void
  onTriggerScreenshot: () => void
  onRegionSelected: (bounds: CropBounds, rawImage: string) => void
  onRegionCanceled: () => void
  onPreviewAnalyze: (data: ScreenPreviewData) => void
  onPreviewDismiss: () => void
  onQuit: () => void
}

export class WindowController {
  private overlayWindow: BrowserWindow | null = null
  private dashboardWindow: BrowserWindow | null = null
  private regionWindow: BrowserWindow | null = null
  private previewWindow: BrowserWindow | null = null
  private tray: Tray | null = null
  private callbacks: WindowCallbacks

  private _isStealthHidden = false
  private _savedOpacity = 1.0
  private _alwaysOnTop = true
  private _isClickThrough = false
  private _isQuitting = false
  private _isCapturing = false
  private _hideDashboardFromCapture = true
  private _hideDockIcon = true

  private enforceWin32Taskbar(win: BrowserWindow | null, hide: boolean): void {
    if (process.platform === 'win32' && win && !win.isDestroyed()) {
      win.setSkipTaskbar(Boolean(hide))
    }
  }

  private pendingRegionPayload: { imageData: string; displayId: string; scaleFactor: number } | null =
    null
  private pendingPreviewPayload: ScreenPreviewData | null = null

  constructor(callbacks: WindowCallbacks) {
    this.callbacks = callbacks
  }

  public isStealthHidden(): boolean {
    return this._isStealthHidden
  }

  public getLogicalOpacity(): number {
    return this._savedOpacity
  }

  public isAlwaysOnTop(): boolean {
    return this._alwaysOnTop
  }

  public isClickThrough(): boolean {
    return this._isClickThrough
  }

  public setQuitting(value: boolean): void {
    this._isQuitting = value
  }

  public isCapturing(): boolean {
    return this._isCapturing
  }

  public setCapturing(value: boolean): void {
    this._isCapturing = value
  }

  public setHideDashboardFromCapture(hide: boolean): void {
    this._hideDashboardFromCapture = Boolean(hide)
    const dash = this.getDashboardWindow()
    if (dash) {
      dash.setContentProtection(this._hideDashboardFromCapture)
    }
  }

  public hideDashboard(): void {
    const dash = this.getDashboardWindow()
    if (dash && dash.isVisible()) {
      dash.hide()
    }
  }

  public getOverlayWindow(): BrowserWindow | null {
    return this.overlayWindow && !this.overlayWindow.isDestroyed() ? this.overlayWindow : null
  }

  public getDashboardWindow(): BrowserWindow | null {
    return this.dashboardWindow && !this.dashboardWindow.isDestroyed() ? this.dashboardWindow : null
  }

  public getPendingRegionPayload(): {
    imageData: string
    displayId: string
    scaleFactor: number
  } | null {
    return this.pendingRegionPayload
  }

  public getPendingPreviewPayload(): ScreenPreviewData | null {
    return this.pendingPreviewPayload
  }

  public broadcast(channel: string, ...args: unknown[]): void {
    const targets = [this.getOverlayWindow(), this.getDashboardWindow()]
    for (const win of targets) {
      if (win && !win.webContents.isDestroyed()) {
        win.webContents.send(channel, ...args)
      }
    }
  }

  private loadRendererPage(win: BrowserWindow, page: string): void {
    if (is.dev && process.env['ELECTRON_RENDERER_URL']) {
      win.loadURL(`${process.env['ELECTRON_RENDERER_URL']}/${page}`)
    } else {
      win.loadFile(join(__dirname, `../renderer/${page}`))
    }
  }

  public createOverlayWindow(initialOpacity: number, alwaysOnTop: boolean): BrowserWindow {
    this._savedOpacity = Math.max(0.15, Math.min(1, initialOpacity || 1))
    this._alwaysOnTop = alwaysOnTop
    this._isStealthHidden = false

    const appIcon = nativeImage.createFromPath(icon)
    const { height: workAreaHeight } = screen.getPrimaryDisplay().workAreaSize
    const initialHeight = Math.max(550, Math.min(720, Math.floor(workAreaHeight * 0.92)))

    const win = new BrowserWindow({
      width: 620,
      height: initialHeight,
      minWidth: 380,
      minHeight: 460,
      show: false,
      autoHideMenuBar: true,
      frame: false,
      transparent: false,
      alwaysOnTop: false,
      skipTaskbar: process.platform === 'win32' ? this._hideDockIcon : false,
      resizable: true,
      icon: appIcon,
      webPreferences: {
        preload: join(__dirname, '../preload/index.js'),
        sandbox: false,
        contextIsolation: true,
        nodeIntegration: false
      }
    })

    this.overlayWindow = win
    this.applyOverlayLayering(win, alwaysOnTop)
    this.enforceWin32Taskbar(win, this._hideDockIcon)
    win.setContentProtection(true)
    win.setOpacity(this._savedOpacity)

    win.on('ready-to-show', () => {
      if (process.platform === 'win32' && !appIcon.isEmpty()) {
        win.setIcon(appIcon)
      }
      win.showInactive()
      win.setContentProtection(true)
      // Enforce after showInactive()/setIcon() so Windows 11 Explorer removes the taskbar tab reliably
      this.enforceWin32Taskbar(win, this._isStealthHidden ? true : this._hideDockIcon)
    })

    // Re-apply DWM content protection, taskbar state & topmost tier after Win32 restore/show/focus
    win.on('show', () => {
      win.setContentProtection(true)
      this.enforceWin32Taskbar(win, this._isStealthHidden ? true : this._hideDockIcon)
      if (this._alwaysOnTop) this.applyOverlayLayering(win, true)
    })
    win.on('restore', () => {
      win.setContentProtection(true)
      this.enforceWin32Taskbar(win, this._isStealthHidden ? true : this._hideDockIcon)
      if (this._alwaysOnTop) this.applyOverlayLayering(win, true)
    })
    win.on('focus', () => {
      if (process.platform === 'win32') {
        win.setContentProtection(true)
        this.enforceWin32Taskbar(win, this._isStealthHidden ? true : this._hideDockIcon)
      }
    })

    win.webContents.setWindowOpenHandler((details) => {
      shell.openExternal(details.url)
      return { action: 'deny' }
    })

    win.on('closed', () => {
      this.overlayWindow = null
    })

    this.loadRendererPage(win, 'index.html')
    return win
  }

  public applyOverlayLayering(win: BrowserWindow, alwaysOnTop: boolean): void {
    if (win.isDestroyed()) return
    if (alwaysOnTop) {
      win.setAlwaysOnTop(true, 'screen-saver')
      if (process.platform === 'darwin') {
        win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true })
        win.setFullScreenable(false)
      }
    } else {
      win.setAlwaysOnTop(false)
      if (process.platform === 'darwin') {
        win.setVisibleOnAllWorkspaces(false)
      }
    }
  }

  public reapplyPlatformProtections(): void {
    const win = this.getOverlayWindow()
    if (win) {
      win.setContentProtection(true)
      if (process.platform === 'win32') {
        win.setSkipTaskbar(this._isStealthHidden ? true : this._hideDockIcon)
      }
      if (this._alwaysOnTop) {
        this.applyOverlayLayering(win, true)
      }
      this.ensureOverlayOnScreen()
    }
    const dash = this.getDashboardWindow()
    if (dash) {
      dash.setContentProtection(this._hideDashboardFromCapture)
      if (process.platform === 'win32') {
        dash.setSkipTaskbar(this._hideDockIcon)
      }
    }
  }

  public ensureOverlayOnScreen(): void {
    const win = this.getOverlayWindow()
    if (!win) return
    const bounds = win.getBounds()
    const display = screen.getDisplayMatching(bounds)
    const wa = display.workArea
    const visibleX = bounds.x + bounds.width > wa.x + 40 && bounds.x < wa.x + wa.width - 40
    const visibleY = bounds.y + bounds.height > wa.y + 40 && bounds.y < wa.y + wa.height - 40
    if (!visibleX || !visibleY) {
      const width = Math.min(bounds.width, wa.width)
      const height = Math.min(bounds.height, wa.height)
      win.setBounds({
        x: Math.max(wa.x, Math.min(wa.x + wa.width - width, wa.x + Math.round((wa.width - width) / 2))),
        y: Math.max(wa.y, wa.y + 24),
        width,
        height
      })
    }
  }

  public setAlwaysOnTop(value: boolean): boolean {
    this._alwaysOnTop = value
    const win = this.getOverlayWindow()
    if (win) this.applyOverlayLayering(win, value)
    return value
  }

  public setOpacity(value: number): number {
    const clamped = Math.max(0.15, Math.min(1, Number.isFinite(value) ? value : 1))
    this._savedOpacity = clamped
    const win = this.getOverlayWindow()
    if (win && !this._isStealthHidden) {
      win.setOpacity(clamped)
    }
    return clamped
  }

  public setClickThrough(enabled: boolean): boolean {
    this._isClickThrough = enabled
    const win = this.getOverlayWindow()
    if (win) {
      win.setIgnoreMouseEvents(enabled, { forward: true })
    }
    this.broadcast('click-through-changed', enabled)
    return enabled
  }

  /**
   * Transient hit-test toggle while hovering interactive controls (header, buttons, modals).
   * Never mutates logical _isClickThrough state or broadcasts click-through-changed.
   */
  public setMousePassthrough(ignore: boolean, forward = true): void {
    const win = this.getOverlayWindow()
    if (win && !this._isStealthHidden) {
      win.setIgnoreMouseEvents(ignore, { forward })
    }
  }

  public toggleStealthVisibility(): boolean {
    const win = this.getOverlayWindow()
    if (!win) return false

    if (!this._isStealthHidden && win.isVisible() && win.getOpacity() > 0) {
      this._isStealthHidden = true
      if (win.isFocused()) win.blur()
      win.setOpacity(0)
      win.setIgnoreMouseEvents(true, { forward: true })
      if (process.platform === 'win32') {
        // On Windows, hide() + setSkipTaskbar(true) removes the overlay from both taskbar and Alt+Tab
        win.setSkipTaskbar(true)
        win.hide()
      }
      // Panic-hide Dashboard too so one hotkey clears everything from screen
      this.hideDashboard()
    } else {
      this._isStealthHidden = false
      if (!win.isVisible()) win.showInactive()
      this.applyOverlayLayering(win, this._alwaysOnTop)
      win.setContentProtection(true)
      win.setIgnoreMouseEvents(this._isClickThrough, { forward: true })
      win.setOpacity(Math.max(0.15, this._savedOpacity))
      this.enforceWin32Taskbar(win, this._hideDockIcon)
    }
    return this._isStealthHidden
  }

  public adjustOpacity(delta: number): number {
    const next = Math.max(0.15, Math.min(1, Math.round((this._savedOpacity + delta) * 100) / 100))
    this._savedOpacity = next
    const win = this.getOverlayWindow()
    if (win) {
      if (delta > 0 && this._isStealthHidden) {
        this._isStealthHidden = false
        if (!win.isVisible()) win.showInactive()
        this.applyOverlayLayering(win, this._alwaysOnTop)
        win.setContentProtection(true)
        win.setIgnoreMouseEvents(this._isClickThrough, { forward: true })
        this.enforceWin32Taskbar(win, this._hideDockIcon)
      }
      if (!this._isStealthHidden) {
        win.setOpacity(next)
      }
    }
    return next
  }

  public openDashboard(initialTab?: string): BrowserWindow {
    const existing = this.getDashboardWindow()
    if (existing) {
      existing.setContentProtection(this._hideDashboardFromCapture)
      if (existing.isMinimized()) existing.restore()
      existing.show()
      existing.focus()
      this.enforceWin32Taskbar(existing, this._hideDockIcon)
      if (initialTab) existing.webContents.send('dashboard-navigate', initialTab)
      return existing
    }

    const appIcon = nativeImage.createFromPath(icon)
    const win = new BrowserWindow({
      width: 1120,
      height: 760,
      minWidth: 820,
      minHeight: 560,
      show: false,
      skipTaskbar: process.platform === 'win32' ? this._hideDockIcon : false,
      title: 'Interview Copilot — Dashboard',
      backgroundColor: '#020617',
      icon: appIcon,
      webPreferences: {
        preload: join(__dirname, '../preload/index.js'),
        sandbox: false,
        contextIsolation: true,
        nodeIntegration: false
      }
    })

    this.dashboardWindow = win
    // Protect Dashboard from Zoom/Meet/Teams screen capture by default
    win.setContentProtection(this._hideDashboardFromCapture)
    this.enforceWin32Taskbar(win, this._hideDockIcon)

    win.on('show', () => {
      win.setContentProtection(this._hideDashboardFromCapture)
      this.enforceWin32Taskbar(win, this._hideDockIcon)
    })
    win.on('restore', () => {
      win.setContentProtection(this._hideDashboardFromCapture)
      this.enforceWin32Taskbar(win, this._hideDockIcon)
    })
    win.on('focus', () => {
      if (process.platform === 'win32') {
        win.setContentProtection(this._hideDashboardFromCapture)
        this.enforceWin32Taskbar(win, this._hideDockIcon)
      }
    })

    win.once('ready-to-show', () => {
      win.setContentProtection(this._hideDashboardFromCapture)
      win.show()
      // Enforce after show() so Windows 11 Explorer removes the taskbar tab reliably
      this.enforceWin32Taskbar(win, this._hideDockIcon)
      if (initialTab) {
        win.webContents.send('dashboard-navigate', initialTab)
      }
    })

    win.webContents.setWindowOpenHandler((details) => {
      shell.openExternal(details.url)
      return { action: 'deny' }
    })

    win.on('close', (e) => {
      if (!this._isQuitting && this.getOverlayWindow()) {
        e.preventDefault()
        win.hide()
      }
    })

    win.on('closed', () => {
      this.dashboardWindow = null
    })

    this.loadRendererPage(win, 'dashboard.html')
    return win
  }

  public openRegionSelector(imageData: string): BrowserWindow {
    this.closeRegionSelector()

    const overlay = this.getOverlayWindow()
    const targetDisplay = overlay
      ? screen.getDisplayMatching(overlay.getBounds())
      : screen.getDisplayNearestPoint(screen.getCursorScreenPoint()) || screen.getPrimaryDisplay()

    this.pendingRegionPayload = {
      imageData,
      displayId: targetDisplay.id.toString(),
      scaleFactor: targetDisplay.scaleFactor || 1
    }

    const { x, y, width, height } = targetDisplay.bounds
    const win = new BrowserWindow({
      x,
      y,
      width,
      height,
      frame: false,
      transparent: true,
      alwaysOnTop: true,
      skipTaskbar: true,
      resizable: false,
      movable: false,
      fullscreenable: false,
      hasShadow: false,
      roundedCorners: false,
      thickFrame: false,
      enableLargerThanScreen: true,
      webPreferences: {
        preload: join(__dirname, '../preload/index.js'),
        sandbox: false,
        contextIsolation: true,
        nodeIntegration: false
      }
    })

    // Explicitly lock bounds after creation so mixed-DPI Windows monitors align pixel-for-pixel
    win.setBounds({ x, y, width, height })
    this.regionWindow = win
    win.setAlwaysOnTop(true, 'screen-saver')
    if (process.platform === 'darwin') {
      win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true })
    }
    win.setContentProtection(true)

    win.on('closed', () => {
      this.regionWindow = null
      this.pendingRegionPayload = null
    })

    this.loadRendererPage(win, 'region-selector.html')
    return win
  }

  public completeRegionSelection(bounds: CropBounds): void {
    const raw = this.pendingRegionPayload?.imageData
    this.closeRegionSelector()
    if (raw) {
      this.callbacks.onRegionSelected(bounds, raw)
    }
  }

  public cancelRegionSelection(): void {
    this.closeRegionSelector()
    this.callbacks.onRegionCanceled()
  }

  public closeRegionSelector(): void {
    if (this.regionWindow && !this.regionWindow.isDestroyed()) {
      this.regionWindow.destroy()
    }
    this.regionWindow = null
    this.pendingRegionPayload = null
  }

  public openScreenPreview(data: ScreenPreviewData): BrowserWindow {
    this.closeScreenPreview()
    this.pendingPreviewPayload = data

    const overlay = this.getOverlayWindow()
    const display = overlay
      ? screen.getDisplayMatching(overlay.getBounds())
      : screen.getPrimaryDisplay()
    const wa = display.workArea
    const w = 360
    const h = 250

    const win = new BrowserWindow({
      x: wa.x + wa.width - w - 16,
      y: wa.y + wa.height - h - 16,
      width: w,
      height: h,
      frame: false,
      alwaysOnTop: true,
      skipTaskbar: true,
      resizable: false,
      backgroundColor: '#0f172a',
      webPreferences: {
        preload: join(__dirname, '../preload/index.js'),
        sandbox: false,
        contextIsolation: true,
        nodeIntegration: false
      }
    })

    this.previewWindow = win
    win.setAlwaysOnTop(true, 'floating')
    win.setContentProtection(true)

    win.on('closed', () => {
      this.previewWindow = null
      this.pendingPreviewPayload = null
    })

    this.loadRendererPage(win, 'screen-preview.html')
    return win
  }

  public closeScreenPreview(): void {
    if (this.previewWindow && !this.previewWindow.isDestroyed()) {
      this.previewWindow.destroy()
    }
    this.previewWindow = null
    this.pendingPreviewPayload = null
  }

  public applyDockVisibility(hide: boolean): void {
    this._hideDockIcon = Boolean(hide)
    if (process.platform === 'darwin' && app.dock) {
      if (this._hideDockIcon) app.dock.hide()
      else app.dock.show()
    } else if (process.platform === 'win32') {
      // Windows equivalent of hiding Dock icon: hide both Overlay and Dashboard from taskbar (stays in Tray)
      this.getOverlayWindow()?.setSkipTaskbar(this._isStealthHidden ? true : this._hideDockIcon)
      this.getDashboardWindow()?.setSkipTaskbar(this._hideDockIcon)
    }
  }

  public setupTray(): void {
    if (this.tray) return
    try {
      const baseImg = nativeImage.createFromPath(icon)
      const traySize = process.platform === 'win32' ? 32 : 16
      const trayIcon = baseImg.resize({ width: traySize, height: traySize })
      if (process.platform === 'darwin') {
        trayIcon.setTemplateImage(false)
      }
      this.tray = new Tray(trayIcon)
      this.tray.setToolTip('Interview Copilot')
      this.updateTrayMenu(false)
      if (process.platform === 'win32') {
        this.tray.on('double-click', () => {
          this.toggleStealthVisibility()
        })
      } else {
        this.tray.on('click', () => {
          this.toggleStealthVisibility()
        })
      }
    } catch (err) {
      console.warn('[WindowController] Tray setup failed:', err)
    }
  }

  public updateTrayMenu(isCapturing: boolean): void {
    if (!this.tray) return
    const menu = Menu.buildFromTemplate([
      {
        label: 'Show / Hide Overlay',
        click: () => this.toggleStealthVisibility()
      },
      {
        label: 'Open Dashboard',
        click: () => this.openDashboard()
      },
      { type: 'separator' },
      {
        label: isCapturing ? 'Stop Listening' : 'Start Listening',
        click: () => this.callbacks.onToggleCapture()
      },
      {
        label: 'Screenshot & Solve',
        click: () => this.callbacks.onTriggerScreenshot()
      },
      { type: 'separator' },
      {
        label: 'Knowledge Base',
        click: () => this.openDashboard('knowledge')
      },
      {
        label: 'Mock Practice',
        click: () => this.openDashboard('practice')
      },
      {
        label: 'Settings',
        click: () => this.openDashboard('settings')
      },
      { type: 'separator' },
      {
        label: 'Quit Interview Copilot',
        click: () => this.callbacks.onQuit()
      }
    ])
    this.tray.setContextMenu(menu)
  }

  public destroyAll(): void {
    this._isQuitting = true
    this.closeRegionSelector()
    this.closeScreenPreview()
    if (this.tray) {
      this.tray.destroy()
      this.tray = null
    }
  }
}
