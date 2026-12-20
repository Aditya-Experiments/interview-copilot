import { app, shell } from 'electron'
import { UpdateState } from '../../shared/types'

const GITHUB_OWNER = 'Aditya-Experiments'
const GITHUB_REPO = 'interview-copilot'
const RELEASES_API = `https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}/releases/latest`

function parseSemver(v: string): [number, number, number] {
  const clean = v.replace(/^v/i, '').split('-')[0]
  const parts = clean.split('.').map((n) => parseInt(n, 10) || 0)
  return [parts[0] || 0, parts[1] || 0, parts[2] || 0]
}

export function isNewerVersion(latest: string, current: string): boolean {
  const [la, lb, lc] = parseSemver(latest)
  const [ca, cb, cc] = parseSemver(current)
  if (la !== ca) return la > ca
  if (lb !== cb) return lb > cb
  return lc > cc
}

/**
 * Dual-path UpdateService:
 * - On Windows/Linux (and signed macOS builds), delegates to electron-updater.
 * - On unsigned macOS builds (where Squirrel.Mac rejects updates), falls back to
 *   checking GitHub Releases API and opening the download page/asset safely.
 */
export class UpdateService {
  private state: UpdateState
  private listeners = new Set<(state: UpdateState) => void>()
  private autoUpdaterRef: any = null

  constructor() {
    const canAutoInstall =
      app.isPackaged && (process.platform !== 'darwin' || Boolean(process.env.CSC_LINK))
    this.state = {
      status: 'idle',
      currentVersion: app.getVersion(),
      canAutoInstall
    }
  }

  subscribe(listener: (state: UpdateState) => void): () => void {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  getState(): UpdateState {
    return { ...this.state }
  }

  private emitState(patch: Partial<UpdateState>): UpdateState {
    this.state = { ...this.state, ...patch }
    for (const l of this.listeners) {
      try {
        l({ ...this.state })
      } catch {
        // ignore listener failure
      }
    }
    return this.getState()
  }

  private async ensureAutoUpdater(): Promise<any | null> {
    if (!this.state.canAutoInstall) return null
    if (this.autoUpdaterRef) return this.autoUpdaterRef
    try {
      const mod = await import('electron-updater')
      const autoUpdater = mod.autoUpdater
      autoUpdater.autoDownload = false
      autoUpdater.autoInstallOnAppQuit = true

      autoUpdater.on('update-available', (info: any) => {
        this.emitState({
          status: 'available',
          latestVersion: info.version,
          releaseNotes:
            typeof info.releaseNotes === 'string'
              ? info.releaseNotes
              : Array.isArray(info.releaseNotes)
                ? info.releaseNotes.map((r: any) => r.note).join('\n')
                : undefined
        })
      })
      autoUpdater.on('update-not-available', () => {
        this.emitState({ status: 'not-available', checkedAt: Date.now() })
      })
      autoUpdater.on('download-progress', (prog: any) => {
        this.emitState({
          status: 'downloading',
          progressPercent: Math.round(prog.percent || 0)
        })
      })
      autoUpdater.on('update-downloaded', () => {
        this.emitState({ status: 'downloaded', progressPercent: 100 })
      })
      autoUpdater.on('error', (err: Error) => {
        this.emitState({ status: 'error', error: err.message })
      })

      this.autoUpdaterRef = autoUpdater
      return autoUpdater
    } catch {
      return null
    }
  }

  async checkForUpdates(): Promise<UpdateState> {
    this.emitState({ status: 'checking', error: undefined, checkedAt: Date.now() })

    if (this.state.canAutoInstall) {
      const updater = await this.ensureAutoUpdater()
      if (updater) {
        try {
          await updater.checkForUpdates()
          return this.getState()
        } catch (err) {
          // Fall through to GitHub Releases API if updater feed (.yml) is missing
          console.warn('[UpdateService] electron-updater check failed, using GitHub API:', err)
        }
      }
    }

    // Fallback: GitHub Releases API check (works for dev & unsigned macOS)
    try {
      const res = await fetch(RELEASES_API, {
        headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'interview-copilot' }
      })
      if (!res.ok) {
        throw new Error(`GitHub Releases responded with ${res.status}`)
      }
      const data = (await res.json()) as {
        tag_name?: string
        html_url?: string
        body?: string
        assets?: Array<{ name: string; browser_download_url: string }>
      }
      const latest = (data.tag_name || '').replace(/^v/i, '')
      const asset = this.pickPlatformAsset(data.assets || [])

      if (latest && isNewerVersion(latest, this.state.currentVersion)) {
        return this.emitState({
          status: 'available',
          latestVersion: latest,
          releaseNotes: data.body || '',
          releaseUrl: data.html_url || `https://github.com/${GITHUB_OWNER}/${GITHUB_REPO}/releases`,
          downloadUrl: asset?.browser_download_url || data.html_url,
          checkedAt: Date.now()
        })
      }

      return this.emitState({
        status: 'not-available',
        latestVersion: latest || this.state.currentVersion,
        releaseUrl: data.html_url,
        checkedAt: Date.now()
      })
    } catch (err) {
      return this.emitState({
        status: 'error',
        error: err instanceof Error ? err.message : 'Unable to check for updates',
        checkedAt: Date.now()
      })
    }
  }

  private pickPlatformAsset(
    assets: Array<{ name: string; browser_download_url: string }>
  ): { name: string; browser_download_url: string } | undefined {
    if (process.platform === 'darwin') {
      return assets.find((a) => a.name.endsWith('.dmg')) || assets.find((a) => a.name.endsWith('.zip'))
    }
    if (process.platform === 'win32') {
      return assets.find((a) => a.name.endsWith('.exe'))
    }
    return assets.find((a) => a.name.endsWith('.AppImage')) || assets.find((a) => a.name.endsWith('.deb'))
  }

  async downloadUpdate(): Promise<UpdateState> {
    if (this.state.canAutoInstall && this.autoUpdaterRef) {
      try {
        this.emitState({ status: 'downloading', progressPercent: 0 })
        await this.autoUpdaterRef.downloadUpdate()
        return this.getState()
      } catch (err) {
        this.emitState({
          status: 'error',
          error: err instanceof Error ? err.message : 'Download failed'
        })
      }
    }

    const url = this.state.downloadUrl || this.state.releaseUrl
    if (url) {
      await shell.openExternal(url)
    }
    return this.getState()
  }

  installUpdate(): void {
    if (this.state.canAutoInstall && this.autoUpdaterRef && this.state.status === 'downloaded') {
      this.autoUpdaterRef.quitAndInstall()
    }
  }
}

export const updateService = new UpdateService()
