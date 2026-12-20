import { ZipArchive } from 'archiver'
import { app, dialog, shell } from 'electron'
import log from 'electron-log/main'
import * as fs from 'fs'
import * as path from 'path'
import { AppLogEntry, DiagnosticExportResult, PermissionStatus } from '../../shared/types'

const MAX_MEMORY_LOGS = 500

const SECRET_PATTERNS: Array<{ regex: RegExp; replacement: string }> = [
  { regex: /\bgsk_[A-Za-z0-9_-]{8,}\b/g, replacement: '[REDACTED_GROQ_KEY]' },
  { regex: /\bsk-[A-Za-z0-9_-]{8,}\b/g, replacement: '[REDACTED_OPENAI_KEY]' },
  { regex: /\bAIza[0-9A-Za-z_-]{16,}\b/g, replacement: '[REDACTED_GEMINI_KEY]' },
  { regex: /\bAQ\.[0-9A-Za-z._-]{12,}\b/g, replacement: '[REDACTED_GEMINI_KEY]' },
  { regex: /\bghp_[A-Za-z0-9]{16,}\b/g, replacement: '[REDACTED_GITHUB_TOKEN]' },
  { regex: /\bgithub_pat_[A-Za-z0-9_]{16,}\b/g, replacement: '[REDACTED_GITHUB_PAT]' },
  {
    regex: /([?&]key=)[^&\s"']+/gi,
    replacement: '$1[REDACTED]'
  },
  {
    regex: /(Authorization["']?\s*[:=]\s*["']?(?:Bearer|Token)\s+)[^\s"',}]+/gi,
    replacement: '$1[REDACTED]'
  },
  {
    regex: /("(?:apiKey|api_key|deepgramApiKey|token|password|secret)"\s*:\s*")[^"]+(")/gi,
    replacement: '$1[REDACTED]$2'
  }
]

export function redactSecrets(input: string): string {
  let out = input
  for (const { regex, replacement } of SECRET_PATTERNS) {
    out = out.replace(regex, replacement)
  }
  return out
}

export class LogService {
  private memoryLogs: AppLogEntry[] = []
  private listeners: Set<(entry: AppLogEntry) => void> = new Set()
  private initialized = false

  init(): void {
    if (this.initialized) return
    this.initialized = true

    try {
      log.initialize()
      log.transports.file.maxSize = 5 * 1024 * 1024
      log.transports.file.format = '[{y}-{m}-{d} {h}:{i}:{s}.{ms}] [{level}] {text}'
      log.transports.file.level = 'info'
      log.transports.console.level = process.env.NODE_ENV === 'development' ? 'debug' : 'info'

      // Redact secrets before writing to disk or console
      log.hooks.push((message) => {
        if (Array.isArray(message.data)) {
          message.data = message.data.map((item) =>
            typeof item === 'string'
              ? redactSecrets(item)
              : item instanceof Error
                ? redactSecrets(`${item.name}: ${item.message}`)
                : item
          )
        }
        return message
      })
    } catch (err) {
      console.error('[LogService] Failed to initialize electron-log:', err)
    }
  }

  subscribe(listener: (entry: AppLogEntry) => void): () => void {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  getRecentLogs(): AppLogEntry[] {
    return [...this.memoryLogs]
  }

  clearMemoryLogs(): void {
    this.memoryLogs = []
  }

  getLogDirectory(): string {
    try {
      const file = log.transports.file.getFile()
      return path.dirname(file.path)
    } catch {
      return app.getPath('logs')
    }
  }

  openLogDirectory(): void {
    const dir = this.getLogDirectory()
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true })
    }
    shell.openPath(dir)
  }

  log(
    level: AppLogEntry['level'],
    source: string,
    rawMessage: string
  ): AppLogEntry {
    const message = redactSecrets(String(rawMessage || ''))
    const entry: AppLogEntry = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      timestamp: Date.now(),
      level,
      source,
      message
    }

    this.memoryLogs.push(entry)
    if (this.memoryLogs.length > MAX_MEMORY_LOGS) {
      this.memoryLogs = this.memoryLogs.slice(-MAX_MEMORY_LOGS)
    }

    try {
      const formatted = `[${source}] ${message}`
      if (level === 'error') log.error(formatted)
      else if (level === 'warn') log.warn(formatted)
      else log.info(formatted)
    } catch {
      // Ignore file logger failure
    }

    for (const listener of this.listeners) {
      try {
        listener(entry)
      } catch {
        // Ignore broken listener
      }
    }

    return entry
  }

  async exportDiagnosticsZip(
    permissions: PermissionStatus,
    extraMeta: Record<string, unknown> = {}
  ): Promise<DiagnosticExportResult> {
    try {
      const defaultName = `interview-copilot-diagnostics-${new Date().toISOString().replace(/[:.]/g, '-')}.zip`
      const { canceled, filePath } = await dialog.showSaveDialog({
        title: 'Export Diagnostic Logs (API keys redacted)',
        defaultPath: path.join(app.getPath('downloads'), defaultName),
        filters: [{ name: 'ZIP Archive', extensions: ['zip'] }]
      })

      if (canceled || !filePath) {
        return { success: false, canceled: true }
      }

      const logDir = this.getLogDirectory()
      const meta = {
        appVersion: app.getVersion(),
        electronVersion: process.versions.electron,
        nodeVersion: process.versions.node,
        platform: process.platform,
        arch: process.arch,
        isPackaged: app.isPackaged,
        exportedAt: new Date().toISOString(),
        permissions,
        ...extraMeta
      }

      await new Promise<void>((resolve, reject) => {
        const output = fs.createWriteStream(filePath)
        const archive = new ZipArchive({ zlib: { level: 9 } })

        output.on('close', () => resolve())
        archive.on('error', (err) => reject(err))
        archive.pipe(output)

        archive.append(JSON.stringify(meta, null, 2), { name: 'diagnostics.json' })
        archive.append(
          this.memoryLogs
            .map(
              (l) =>
                `[${new Date(l.timestamp).toISOString()}] [${l.level.toUpperCase()}] [${l.source}] ${redactSecrets(l.message)}`
            )
            .join('\n'),
          { name: 'session-logs.txt' }
        )

        if (fs.existsSync(logDir)) {
          const files = fs.readdirSync(logDir)
          for (const file of files) {
            if (!file.endsWith('.log') && !file.endsWith('.txt')) continue
            const fullPath = path.join(logDir, file)
            try {
              const stat = fs.statSync(fullPath)
              if (stat.isFile() && stat.size < 10 * 1024 * 1024) {
                const raw = fs.readFileSync(fullPath, 'utf-8')
                archive.append(redactSecrets(raw), { name: `logs/${file}` })
              }
            } catch {
              // Skip unreadable file
            }
          }
        }

        archive.finalize()
      })

      this.log('success', 'Diagnostics', `Exported redacted diagnostics bundle to ${path.basename(filePath)}`)
      return { success: true, filePath }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to export diagnostics'
      this.log('error', 'Diagnostics', msg)
      return { success: false, error: msg }
    }
  }
}

export const logService = new LogService()
