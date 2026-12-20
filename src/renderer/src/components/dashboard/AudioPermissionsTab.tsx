import { AlertTriangle, CheckCircle, ExternalLink, Mic, RefreshCw, ShieldCheck, Volume2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import {
  AppSettings,
  AudioConfig,
  AudioSource,
  PermissionAccessState,
  PermissionStatus
} from '../../../../shared/types'

export function AudioPermissionsTab(): React.JSX.Element {
  const [permissions, setPermissions] = useState<PermissionStatus | null>(null)
  const [settings, setSettings] = useState<AppSettings | null>(null)
  const [mics, setMics] = useState<MediaDeviceInfo[]>([])
  const [sources, setSources] = useState<AudioSource[]>([])
  const [testingMic, setTestingMic] = useState(false)
  const [micLevel, setMicLevel] = useState(0)
  const [savedToast, setSavedToast] = useState(false)
  const testCleanupRef = useRef<(() => void) | null>(null)

  const refresh = async (): Promise<void> => {
    const [perm, curSettings, audioSources] = await Promise.all([
      window.api.getPermissions(),
      window.api.getSettings(),
      window.api.getAudioSources().catch(() => [])
    ])
    setPermissions(perm)
    setSettings(curSettings)
    setSources(audioSources)
    try {
      const devices = await navigator.mediaDevices.enumerateDevices()
      setMics(devices.filter((d) => d.kind === 'audioinput'))
    } catch {
      // ignore if permission not granted yet
    }
  }

  useEffect(() => {
    refresh()
    return () => {
      testCleanupRef.current?.()
    }
  }, [])

  const updateAudio = async (patch: Partial<AudioConfig>): Promise<void> => {
    if (!settings) return
    const nextAudio: AudioConfig = { ...settings.audioConfig, ...patch }
    const updated = await window.api.updateSettings({ audioConfig: nextAudio })
    setSettings(updated)
    setSavedToast(true)
    setTimeout(() => setSavedToast(false), 1200)
  }

  const toggleMicTest = async (): Promise<void> => {
    if (testingMic) {
      testCleanupRef.current?.()
      testCleanupRef.current = null
      setTestingMic(false)
      setMicLevel(0)
      return
    }
    try {
      const constraint: MediaTrackConstraints = settings?.audioConfig.micDeviceId
        ? { deviceId: { exact: settings.audioConfig.micDeviceId } }
        : {}
      const stream = await navigator.mediaDevices.getUserMedia({ audio: constraint })
      const ctx = new AudioContext()
      const src = ctx.createMediaStreamSource(stream)
      const analyser = ctx.createAnalyser()
      analyser.fftSize = 256
      src.connect(analyser)
      const buf = new Uint8Array(analyser.frequencyBinCount)
      let active = true

      const tick = (): void => {
        if (!active) return
        analyser.getByteFrequencyData(buf)
        const avg = buf.reduce((a, b) => a + b, 0) / buf.length
        setMicLevel(Math.min(100, Math.round((avg / 128) * 100)))
        requestAnimationFrame(tick)
      }
      tick()

      testCleanupRef.current = () => {
        active = false
        stream.getTracks().forEach((t) => t.stop())
        ctx.close().catch(() => undefined)
      }
      setTestingMic(true)
    } catch (err) {
      console.error('Mic test failed:', err)
    }
  }

  const badge = (state?: PermissionAccessState) => {
    if (state === 'granted') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
          <CheckCircle size={12} /> Granted
        </span>
      )
    }
    if (state === 'denied' || state === 'restricted') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] bg-red-500/15 text-red-300 border border-red-500/30">
          <AlertTriangle size={12} /> {state}
        </span>
      )
    }
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] bg-amber-500/15 text-amber-300 border border-amber-500/30">
        {state || 'unknown'}
      </span>
    )
  }

  return (
    <div className="h-full overflow-y-auto p-6 space-y-6 custom-scrollbar max-w-4xl">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-base font-semibold text-dark-100">Audio &amp; System Permissions</h2>
          <p className="text-xs text-dark-400">
            Verify OS permissions, pick input devices, and run a live microphone check before an interview.
          </p>
        </div>
        <button
          onClick={refresh}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-dark-700 bg-dark-800 text-xs text-dark-200 hover:bg-dark-700"
        >
          <RefreshCw size={13} /> Refresh
        </button>
      </div>

      {permissions?.devCaveat && (
        <div className="p-3.5 rounded-xl bg-amber-950/40 border border-amber-600/30 text-xs text-amber-200 flex items-start gap-2.5">
          <AlertTriangle size={15} className="shrink-0 mt-0.5 text-amber-400" />
          <span>{permissions.devCaveat}</span>
        </div>
      )}

      {/* Permissions Card */}
      <div className="p-5 rounded-xl border border-dark-700 bg-dark-800/40 space-y-4">
        <div className="flex items-center gap-2">
          <ShieldCheck size={16} className="text-emerald-400" />
          <h3 className="text-sm font-semibold text-dark-100">OS Permissions ({permissions?.platform})</h3>
        </div>

        <div className="divide-y divide-dark-700/60">
          <div className="py-3 flex items-center justify-between gap-4">
            <div>
              <div className="text-xs font-semibold text-dark-100">Microphone Access</div>
              <div className="text-[11px] text-dark-400">
                Required for candidate voice detection (Both mode) and Mock Practice.
              </div>
            </div>
            <div className="flex items-center gap-2">
              {badge(permissions?.microphone)}
              <button
                onClick={async () => {
                  await window.api.requestMicrophonePermission()
                  refresh()
                }}
                className="px-2.5 py-1 rounded bg-blue-600 hover:bg-blue-500 text-[11px] text-white"
              >
                Request
              </button>
              <button
                onClick={() => window.api.openSystemSettings('microphone')}
                className="p-1.5 rounded border border-dark-700 hover:bg-dark-700 text-dark-300"
                title="Open OS Settings"
              >
                <ExternalLink size={12} />
              </button>
            </div>
          </div>

          <div className="py-3 flex items-center justify-between gap-4">
            <div>
              <div className="text-xs font-semibold text-dark-100">Screen &amp; System Audio Recording</div>
              <div className="text-[11px] text-dark-400">
                Required for system loopback audio and screenshot question solving.
              </div>
            </div>
            <div className="flex items-center gap-2">
              {badge(permissions?.screen)}
              {permissions?.platform === 'win32' && (
                <button
                  onClick={() => window.api.openSystemSettings('audio')}
                  className="flex items-center gap-1 px-2.5 py-1 rounded border border-dark-700 bg-dark-900 hover:bg-dark-700 text-[11px] text-dark-200"
                >
                  Sound Settings <ExternalLink size={11} />
                </button>
              )}
              <button
                onClick={() => window.api.openSystemSettings('screen')}
                className="flex items-center gap-1 px-2.5 py-1 rounded border border-dark-700 bg-dark-900 hover:bg-dark-700 text-[11px] text-dark-200"
              >
                Open Settings <ExternalLink size={11} />
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Audio Configuration */}
      {settings && (
        <div className="p-5 rounded-xl border border-dark-700 bg-dark-800/40 space-y-5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Volume2 size={16} className="text-blue-400" />
              <h3 className="text-sm font-semibold text-dark-100">Capture Devices &amp; Channels</h3>
            </div>
            {savedToast && <span className="text-xs text-emerald-400">Saved</span>}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-dark-300">Microphone Input Device</label>
              <select
                value={settings.audioConfig.micDeviceId || ''}
                onChange={(e) => updateAudio({ micDeviceId: e.target.value })}
                className="w-full px-3 py-2 rounded-lg bg-dark-900 border border-dark-600 text-xs text-dark-100"
              >
                <option value="">System Default Microphone</option>
                {mics.map((m) => (
                  <option key={m.deviceId} value={m.deviceId}>
                    {m.label || `Microphone ${m.deviceId.slice(0, 6)}`}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-dark-300">System Audio / Screen Source</label>
              <select
                value={settings.audioConfig.systemSourceId || ''}
                onChange={(e) => updateAudio({ systemSourceId: e.target.value })}
                className="w-full px-3 py-2 rounded-lg bg-dark-900 border border-dark-600 text-xs text-dark-100"
              >
                <option value="">Primary Display (Auto)</option>
                {sources.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs text-dark-200">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={settings.audioConfig.useSystemPicker}
                onChange={(e) => updateAudio({ useSystemPicker: e.target.checked })}
              />
              <span>Use native macOS picker (fix Core Audio Tap prompt issues)</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={settings.audioConfig.muteMic}
                onChange={(e) => updateAudio({ muteMic: e.target.checked })}
              />
              <span>Mute candidate mic channel</span>
            </label>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-dark-300">Candidate VAD Threshold (Dual-Channel Both Mode)</span>
              <span className="font-mono text-dark-400">{settings.audioConfig.candidateVadThreshold.toFixed(3)}</span>
            </div>
            <input
              type="range"
              min="0.01"
              max="0.15"
              step="0.005"
              value={settings.audioConfig.candidateVadThreshold}
              onChange={(e) => updateAudio({ candidateVadThreshold: Number(e.target.value) })}
              className="w-full accent-blue-500"
            />
            <p className="text-[11px] text-dark-500">
              Tip: Wear headphones when using Both mode so interviewer voice does not bleed into your mic.
            </p>
          </div>

          {/* Live Mic Test */}
          <div className="pt-4 border-t border-dark-700 space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-medium text-dark-200">
                <Mic size={14} className="text-amber-400" /> Live Microphone Level Test
              </div>
              <button
                onClick={toggleMicTest}
                className={`px-3 py-1 rounded-lg text-xs font-medium ${
                  testingMic
                    ? 'bg-red-500/20 text-red-300 border border-red-500/30'
                    : 'bg-blue-600 hover:bg-blue-500 text-white'
                }`}
              >
                {testingMic ? 'Stop Test' : 'Start Mic Test'}
              </button>
            </div>
            <div className="h-3 rounded-full bg-dark-950 border border-dark-700 overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-emerald-500 via-amber-400 to-rose-500 transition-all duration-75"
                style={{ width: `${micLevel}%` }}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
