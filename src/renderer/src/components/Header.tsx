import {
  Ghost,
  History,
  LayoutDashboard,
  MessageSquare,
  Mic,
  Minus,
  MousePointer,
  Pin,
  PinOff,
  Settings,
  Terminal,
  X
} from 'lucide-react'
import { useState } from 'react'
import { useInterviewStore } from '../store/interviewStore'
import { ConfirmDialog } from './ui/ConfirmDialog'

export function Header(): React.JSX.Element {
  const {
    settings,
    isCapturing,
    updateSettings,
    setShowSettings,
    showHistory,
    setShowHistory,
    isClickThrough,
    toggleClickThrough,
    showDevLogs,
    setShowDevLogs
  } = useInterviewStore()
  const [confirmDashboardOpen, setConfirmDashboardOpen] = useState(false)

  const isAlwaysOnTop = settings.alwaysOnTop

  const handleToggleClickThrough = async (): Promise<void> => {
    const next = !isClickThrough
    toggleClickThrough()
    await window.api.setClickThroughMode(next)
  }

  const toggleAlwaysOnTop = async (): Promise<void> => {
    const newValue = !isAlwaysOnTop
    await window.api.setAlwaysOnTop(newValue)
    updateSettings({ alwaysOnTop: newValue })
  }

  return (
    <header
      data-interactive="true"
      className="flex items-center justify-between px-3 py-1.5 bg-dark-900 border-b border-dark-700 select-none app-drag"
    >
      <div className="flex items-center gap-2">
        <div className="flex h-6 w-6 items-center justify-center rounded-lg bg-primary shadow-sm">
          <Mic className="h-3.5 w-3.5 text-primary-foreground" />
        </div>
        <span className="text-xs font-bold text-dark-100 tracking-wide">Interview Copilot</span>
        {isClickThrough && (
          <span className="flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium bg-amber-500/15 text-amber-300 border border-amber-500/30 animate-pulse">
            <Ghost size={10} />
            <span>Ghost</span>
          </span>
        )}
      </div>

      <div className="flex items-center gap-1 app-no-drag">
        <button
          onClick={() => {
            if (isCapturing) setConfirmDashboardOpen(true)
            else window.api.openDashboard()
          }}
          className="p-1.5 rounded hover:bg-dark-700 transition-colors text-dark-400 hover:text-blue-400"
          title="Open Dashboard (Knowledge Base, Mock Practice, Sessions, Permissions)"
        >
          <LayoutDashboard size={14} />
        </button>

        <button
          onClick={handleToggleClickThrough}
          className={`p-1.5 rounded transition-all flex items-center justify-center ${
            isClickThrough
              ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40 shadow-sm'
              : 'text-dark-400 hover:text-dark-200 hover:bg-dark-800'
          }`}
          title={isClickThrough ? 'Disable Click-Through Mode' : 'Enable Click-Through Mode'}
        >
          {isClickThrough ? <Ghost size={14} className="text-amber-400" /> : <MousePointer size={14} />}
        </button>

        <button
          onClick={() => setShowDevLogs(!showDevLogs)}
          className={`p-1.5 rounded transition-all flex items-center justify-center ${
            showDevLogs
              ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40 shadow-sm'
              : 'text-dark-400 hover:text-emerald-400 hover:bg-dark-800'
          }`}
          title={showDevLogs ? 'Hide Developer Logs' : 'Developer Logs'}
        >
          <Terminal size={14} />
        </button>

        <button
          onClick={() => setShowHistory(!showHistory)}
          className={`p-1.5 rounded hover:bg-dark-700 transition-colors ${
            showHistory ? 'text-blue-400' : 'text-dark-400'
          } hover:text-blue-400`}
          title={showHistory ? 'Back to interview session' : 'Quick history'}
        >
          {showHistory ? <MessageSquare size={14} /> : <History size={14} />}
        </button>

        <button
          onClick={toggleAlwaysOnTop}
          className={`p-1.5 rounded hover:bg-dark-700 transition-colors ${
            isAlwaysOnTop ? 'text-blue-400' : 'text-dark-400'
          }`}
          title={isAlwaysOnTop ? 'Unpin window' : 'Pin window on top'}
        >
          {isAlwaysOnTop ? <Pin size={14} /> : <PinOff size={14} />}
        </button>

        <button
          onClick={() => setShowSettings(true)}
          className="p-1.5 rounded hover:bg-dark-700 transition-colors text-dark-400 hover:text-dark-200"
          title="Quick Settings"
        >
          <Settings size={14} />
        </button>

        <button
          onClick={() => window.api.minimizeWindow()}
          className="p-1.5 rounded hover:bg-dark-700 transition-colors text-dark-400 hover:text-dark-200"
          title="Minimize"
        >
          <Minus size={14} />
        </button>

        <button
          onClick={() => window.api.closeWindow()}
          className="p-1.5 rounded hover:bg-red-500/20 transition-colors text-dark-400 hover:text-red-400"
          title="Close"
        >
          <X size={14} />
        </button>
      </div>

      <ConfirmDialog
        open={confirmDashboardOpen}
        onOpenChange={setConfirmDashboardOpen}
        title="Open Dashboard during live interview?"
        description={
          (settings.hideDashboardFromCapture ?? true)
            ? 'Dashboard is hidden from screen sharing, but opening it will move keyboard focus away from your meeting/browser window.'
            : 'WARNING: Dashboard screen-share protection is currently OFF. Opening it will make it visible on screen share!'
        }
        confirmLabel="Open Anyway"
        danger={!(settings.hideDashboardFromCapture ?? true)}
        onConfirm={() => window.api.openDashboard()}
      />
    </header>
  )
}
