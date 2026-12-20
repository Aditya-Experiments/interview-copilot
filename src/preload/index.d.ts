import type { ElectronAPI } from '@electron-toolkit/preload'
import type { PreloadApi } from './index'

export * from '../shared/types'

declare global {
  interface Window {
    electron: ElectronAPI
    api: PreloadApi
  }
}
