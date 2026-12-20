import './assets/main.css'
import './i18n'

import * as Tabs from '@radix-ui/react-tabs'
import {
  Activity,
  AlertTriangle,
  BookOpen,
  GraduationCap,
  History,
  Keyboard,
  Mic,
  Settings,
  ShieldCheck
} from 'lucide-react'
import { StrictMode, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { AppSettings, SecurityWarning } from '../../shared/types'
import { AudioPermissionsTab } from './components/dashboard/AudioPermissionsTab'
import { DiagnosticsUpdatesTab } from './components/dashboard/DiagnosticsUpdatesTab'
import { KnowledgeBaseTab } from './components/dashboard/KnowledgeBaseTab'
import { PracticeTab } from './components/dashboard/PracticeTab'
import { SessionsTab } from './components/dashboard/SessionsTab'
import { ShortcutsTab } from './components/dashboard/ShortcutsTab'
import { SettingsForm } from './components/SettingsModal'
import i18n from './i18n'

const NAV = [
  { id: 'sessions', label: 'Sessions', icon: History },
  { id: 'knowledge', label: 'Knowledge Base', icon: BookOpen },
  { id: 'practice', label: 'Mock Practice', icon: GraduationCap },
  { id: 'permissions', label: 'Audio & Permissions', icon: ShieldCheck },
  { id: 'shortcuts', label: 'Shortcuts', icon: Keyboard },
  { id: 'diagnostics', label: 'Logs & Updates', icon: Activity },
  { id: 'settings', label: 'Settings', icon: Settings }
] as const

function DashboardApp(): React.JSX.Element {
  const [activeTab, setActiveTab] = useState<string>('sessions')
  const [settings, setSettings] = useState<AppSettings | null>(null)
  const [warning, setWarning] = useState<SecurityWarning | null>(null)

  useEffect(() => {
    window.api.getSettingsSnapshot().then((snap) => {
      setSettings(snap.settings)
      setWarning(snap.securityWarning)
      if (snap.settings.uiLanguage) i18n.changeLanguage(snap.settings.uiLanguage)
    })
    const u1 = window.api.onSettingsUpdated((next) => {
      setSettings(next)
      if (next.uiLanguage) i18n.changeLanguage(next.uiLanguage)
    })
    const u2 = window.api.onDashboardNavigate((tab) => {
      if (NAV.some((n) => n.id === tab)) setActiveTab(tab)
    })
    return () => {
      u1()
      u2()
    }
  }, [])

  return (
    <Tabs.Root
      value={activeTab}
      onValueChange={setActiveTab}
      orientation="vertical"
      className="flex h-screen bg-dark-950 text-dark-100 overflow-hidden"
    >
      {/* Sidebar */}
      <aside className="w-56 shrink-0 border-r border-dark-800 bg-dark-900 flex flex-col">
        <div className="px-4 py-4 border-b border-dark-800 flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-600 shadow">
            <Mic className="h-4 w-4 text-white" />
          </div>
          <div>
            <div className="text-xs font-bold text-dark-100">Interview Copilot</div>
            <div className="text-[10px] text-dark-400">Local-First Dashboard</div>
          </div>
        </div>

        <Tabs.List className="flex-1 p-2.5 space-y-1">
          {NAV.map((item) => {
            const Icon = item.icon
            return (
              <Tabs.Trigger
                key={item.id}
                value={item.id}
                className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium text-dark-400 hover:text-dark-100 hover:bg-dark-800/70 data-[state=active]:bg-blue-600/20 data-[state=active]:text-blue-300 data-[state=active]:border data-[state=active]:border-blue-500/30 transition-colors"
              >
                <Icon size={15} />
                <span>{item.label}</span>
              </Tabs.Trigger>
            )
          })}
        </Tabs.List>

        <div className="p-3 border-t border-dark-800 space-y-1.5">
          {(settings?.hideDashboardFromCapture ?? true) ? (
            <div className="flex items-center gap-1.5 text-[10px] text-emerald-300 bg-emerald-500/10 border border-emerald-500/20 rounded-md px-2 py-1">
              <ShieldCheck size={12} className="shrink-0" />
              <span>Hidden from screen share</span>
            </div>
          ) : (
            <div className="flex items-center gap-1.5 text-[10px] text-amber-300 bg-amber-500/10 border border-amber-500/20 rounded-md px-2 py-1">
              <AlertTriangle size={12} className="shrink-0" />
              <span>Visible in screen share!</span>
            </div>
          )}
          <div className="text-[10px] text-dark-500">
            BYOK · Zero telemetry · Local storage
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 min-w-0 min-h-0 overflow-hidden">
        <Tabs.Content value="sessions" className="h-full outline-none">
          <SessionsTab />
        </Tabs.Content>
        <Tabs.Content value="knowledge" className="h-full outline-none">
          <KnowledgeBaseTab />
        </Tabs.Content>
        <Tabs.Content value="practice" className="h-full outline-none">
          <PracticeTab />
        </Tabs.Content>
        <Tabs.Content value="permissions" className="h-full outline-none">
          <AudioPermissionsTab />
        </Tabs.Content>
        <Tabs.Content value="shortcuts" className="h-full outline-none">
          <ShortcutsTab />
        </Tabs.Content>
        <Tabs.Content value="diagnostics" className="h-full outline-none">
          <DiagnosticsUpdatesTab />
        </Tabs.Content>
        <Tabs.Content value="settings" className="h-full outline-none">
          {settings && (
            <SettingsForm
              embedded
              initialSettings={settings}
              securityWarning={warning}
              onSaved={(saved) => setSettings(saved)}
            />
          )}
        </Tabs.Content>
      </main>
    </Tabs.Root>
  )
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <DashboardApp />
  </StrictMode>
)
