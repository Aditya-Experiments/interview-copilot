import { app, shell, systemPreferences } from 'electron'
import { PermissionAccessState, PermissionStatus } from '../../shared/types'

function normalizeStatus(raw: string): PermissionAccessState {
  if (
    raw === 'granted' ||
    raw === 'denied' ||
    raw === 'restricted' ||
    raw === 'not-determined'
  ) {
    return raw
  }
  return 'unknown'
}

export class PermissionService {
  getStatus(): PermissionStatus {
    const platform = process.platform
    const isPackaged = app.isPackaged

    if (platform === 'darwin') {
      const microphone = normalizeStatus(systemPreferences.getMediaAccessStatus('microphone'))
      const screen = normalizeStatus(systemPreferences.getMediaAccessStatus('screen'))
      return {
        platform,
        microphone,
        screen,
        isPackaged,
        devCaveat: !isPackaged
          ? 'Running unpackaged: macOS attributes Core Audio / Screen Recording prompts to your terminal or IDE instead of Interview Copilot.'
          : undefined
      }
    }

    if (platform === 'win32') {
      let microphone: PermissionAccessState = 'unknown'
      try {
        microphone = normalizeStatus(systemPreferences.getMediaAccessStatus('microphone'))
      } catch {
        microphone = 'unknown'
      }
      return {
        platform,
        microphone,
        screen: 'granted',
        isPackaged
      }
    }

    return {
      platform,
      microphone: 'unknown',
      screen: 'unknown',
      isPackaged
    }
  }

  async requestMicrophone(): Promise<PermissionAccessState> {
    if (process.platform === 'darwin') {
      const granted = await systemPreferences.askForMediaAccess('microphone')
      return granted ? 'granted' : 'denied'
    }
    return this.getStatus().microphone
  }

  async openSystemSettings(kind: 'microphone' | 'screen' | 'audio'): Promise<boolean> {
    try {
      if (process.platform === 'darwin') {
        const urls: Record<typeof kind, string> = {
          microphone: 'x-apple.systempreferences:com.apple.preference.security?Privacy_Microphone',
          screen: 'x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture',
          audio: 'x-apple.systempreferences:com.apple.preference.security?Privacy_AudioCapture'
        }
        await shell.openExternal(urls[kind])
        return true
      }

      if (process.platform === 'win32') {
        const urls: Record<typeof kind, string> = {
          microphone: 'ms-settings:privacy-microphone',
          screen: 'ms-settings:privacy-graphicscaptureprogrammatic',
          audio: 'ms-settings:sound'
        }
        await shell.openExternal(urls[kind])
        return true
      }

      return false
    } catch {
      return false
    }
  }
}

export const permissionService = new PermissionService()
