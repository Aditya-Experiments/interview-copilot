import { BrowserWindow, desktopCapturer, nativeImage, screen } from 'electron'
import { CropBounds, ScreenshotResult } from '../../shared/types'

export interface OpacityController {
  isStealthHidden(): boolean
  getLogicalOpacity(): number
}

/**
 * Captures full displays, cropped DPI-scaled regions, or fallback windows.
 * Uses OpacityController so triggering capture while stealth-hidden never clobbers saved opacity to 0.
 */
export class ScreenshotService {
  private appWindow?: BrowserWindow
  private appWindowTitle?: string
  private opacityController?: OpacityController

  constructor(appWindow?: BrowserWindow, opacityController?: OpacityController) {
    this.appWindow = appWindow
    this.opacityController = opacityController
    if (appWindow && !appWindow.isDestroyed()) {
      this.appWindowTitle = appWindow.getTitle()
    }
  }

  public setWindow(appWindow: BrowserWindow): void {
    this.appWindow = appWindow
    if (!appWindow.isDestroyed()) {
      this.appWindowTitle = appWindow.getTitle()
    }
  }

  public setOpacityController(controller: OpacityController): void {
    this.opacityController = controller
  }

  async captureActiveWindow(): Promise<ScreenshotResult> {
    const win = this.appWindow && !this.appWindow.isDestroyed() ? this.appWindow : null
    const wasHidden = this.opacityController?.isStealthHidden() ?? false
    const logicalOpacity = this.opacityController?.getLogicalOpacity() ?? (win?.getOpacity() || 1)
    let fadedOut = false

    try {
      if (win && !wasHidden && win.getOpacity() > 0) {
        fadedOut = true
        win.setOpacity(0)
        await new Promise((resolve) => setTimeout(resolve, 80))
      }

      const targetDisplay = win
        ? screen.getDisplayMatching(win.getBounds())
        : screen.getDisplayNearestPoint(screen.getCursorScreenPoint()) || screen.getPrimaryDisplay()

      const scaleFactor = targetDisplay.scaleFactor || 2
      const captureWidth = Math.round(targetDisplay.bounds.width * scaleFactor)
      const captureHeight = Math.round(targetDisplay.bounds.height * scaleFactor)

      const screenSources = await desktopCapturer.getSources({
        types: ['screen'],
        thumbnailSize: { width: captureWidth, height: captureHeight },
        fetchWindowIcons: false
      })

      if (screenSources.length > 0) {
        const matchingSource =
          screenSources.find((s) => s.display_id === targetDisplay.id.toString()) || screenSources[0]
        if (matchingSource?.thumbnail && !matchingSource.thumbnail.isEmpty()) {
          return {
            success: true,
            imageData: matchingSource.thumbnail.toDataURL()
          }
        }
      }

      // Fallback: capture individual non-chat, non-copilot window
      const windowSources = await desktopCapturer.getSources({
        types: ['window'],
        thumbnailSize: { width: 1920, height: 1080 },
        fetchWindowIcons: false
      })

      const winTitle = this.appWindowTitle?.toLowerCase() || ''
      const filtered = windowSources.filter((s) => {
        const name = s.name.toLowerCase()
        return (
          !name.includes('interview copilot') &&
          !name.includes('interview-copilot') &&
          !name.includes('electron') &&
          (!winTitle || !name.includes(winTitle))
        )
      })
      const nonChat = filtered.filter((s) => {
        const name = s.name.toLowerCase()
        return !['whatsapp', 'telegram', 'discord', 'slack', 'spotify'].some((k) =>
          name.includes(k)
        )
      })
      const browserKeywords = ['chrome', 'edge', 'firefox', 'safari', 'opera', 'brave', 'leetcode', 'interview', 'test']
      const best =
        nonChat.find((s) => browserKeywords.some((k) => s.name.toLowerCase().includes(k))) ||
        nonChat[0] ||
        filtered[0]

      if (best?.thumbnail && !best.thumbnail.isEmpty()) {
        return {
          success: true,
          imageData: best.thumbnail.toDataURL()
        }
      }

      return { success: false, error: 'No active display or window found to capture.' }
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error occurred'
      }
    } finally {
      if (win && !win.isDestroyed() && fadedOut && !wasHidden) {
        win.setOpacity(Math.max(0.15, Math.min(1, logicalOpacity)))
      }
    }
  }

  /**
   * Crops a previously captured display data URL using DPI-aware bounds.
   */
  cropImageData(imageData: string, bounds: CropBounds): ScreenshotResult {
    try {
      const img = nativeImage.createFromDataURL(imageData)
      if (img.isEmpty()) {
        return { success: false, error: 'Captured image buffer was empty.' }
      }
      const size = img.getSize()
      const scale = bounds.scaleFactor || 1

      const x = Math.max(0, Math.min(size.width - 1, Math.round(bounds.x * scale)))
      const y = Math.max(0, Math.min(size.height - 1, Math.round(bounds.y * scale)))
      const width = Math.max(1, Math.min(size.width - x, Math.round(bounds.width * scale)))
      const height = Math.max(1, Math.min(size.height - y, Math.round(bounds.height * scale)))

      if (width < 10 || height < 10) {
        return { success: false, canceled: true, error: 'Selected region was too small.' }
      }

      const cropped = img.crop({ x, y, width, height })
      return { success: true, imageData: cropped.toDataURL() }
    } catch (err) {
      return {
        success: false,
        error: err instanceof Error ? err.message : 'Failed to crop screenshot'
      }
    }
  }
}
