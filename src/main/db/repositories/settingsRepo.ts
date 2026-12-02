import type { Db } from '../connection'
import type { AppSettings, AutoDownloadOnSubscribe, Theme } from '@shared/types'

export interface WindowBounds {
  x?: number
  y?: number
  width: number
  height: number
  maximized: boolean
}

const ALLOWED_DOWNLOAD_DIRS_KEY = '_allowedDownloadDirs'
const WINDOW_BOUNDS_KEY = '_windowBounds'

export const DEFAULT_SETTINGS: AppSettings = {
  theme: 'dark',
  downloadDir: '',
  autoDownloadDefault: true,
  globalDescriptionsVisible: false,
  showFullDescriptions: false,
  lastPlaybackSpeed: 1,
  defaultVolume: 1,
  checkUpdatesOnStartup: true,
  notifyOnNewEpisodes: true,
  skipBackSecs: 15,
  skipForwardSecs: 30,
  autoDownloadOnSubscribe: 'none',
  autoDeletePlayed: false,
  periodicUpdateMinutes: 60,
  voiceBoost: false,
  sidebarWidth: 260
}

function parseNumber(raw: string | undefined, fallback: number): number {
  if (raw === undefined) return fallback
  const value = Number(raw)
  return Number.isFinite(value) ? value : fallback
}

function parseBool(raw: string | undefined, fallback: boolean): boolean {
  if (raw === undefined) return fallback
  return raw === 'true'
}

export class SettingsRepo {
  constructor(private readonly db: Db) {}

  getRaw(key: string): string | null {
    const row = this.db.prepare('SELECT value FROM settings WHERE key = ?').get(key) as
      | { value: string }
      | undefined
    return row?.value ?? null
  }

  setRaw(key: string, value: string): void {
    this.db
      .prepare(
        `INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`
      )
      .run(key, value, Date.now())
  }

  /** Reads all settings, applying defaults for anything unset. */
  getAll(defaults: AppSettings = DEFAULT_SETTINGS): AppSettings {
    const rows = this.db.prepare('SELECT key, value FROM settings').all() as {
      key: string
      value: string
    }[]
    const map = new Map(rows.map((r) => [r.key, r.value]))

    const theme = map.get('theme')
    const autoOnSub = map.get('autoDownloadOnSubscribe')

    return {
      theme:
        theme === 'light' || theme === 'dark' || theme === 'system'
          ? (theme as Theme)
          : defaults.theme,
      downloadDir: map.get('downloadDir') ?? defaults.downloadDir,
      autoDownloadDefault: parseBool(map.get('autoDownloadDefault'), defaults.autoDownloadDefault),
      globalDescriptionsVisible: parseBool(
        map.get('globalDescriptionsVisible'),
        defaults.globalDescriptionsVisible
      ),
      showFullDescriptions: parseBool(map.get('showFullDescriptions'), defaults.showFullDescriptions),
      lastPlaybackSpeed: parseNumber(map.get('lastPlaybackSpeed'), defaults.lastPlaybackSpeed),
      defaultVolume: parseNumber(map.get('defaultVolume'), defaults.defaultVolume),
      checkUpdatesOnStartup: parseBool(
        map.get('checkUpdatesOnStartup'),
        defaults.checkUpdatesOnStartup
      ),
      notifyOnNewEpisodes: parseBool(map.get('notifyOnNewEpisodes'), defaults.notifyOnNewEpisodes),
      skipBackSecs: parseNumber(map.get('skipBackSecs'), defaults.skipBackSecs),
      skipForwardSecs: parseNumber(map.get('skipForwardSecs'), defaults.skipForwardSecs),
      autoDownloadOnSubscribe:
        autoOnSub === 'none' || autoOnSub === 'latest' || autoOnSub === 'all'
          ? (autoOnSub as AutoDownloadOnSubscribe)
          : defaults.autoDownloadOnSubscribe,
      autoDeletePlayed: parseBool(map.get('autoDeletePlayed'), defaults.autoDeletePlayed),
      periodicUpdateMinutes: parseNumber(
        map.get('periodicUpdateMinutes'),
        defaults.periodicUpdateMinutes
      ),
      voiceBoost: parseBool(map.get('voiceBoost'), defaults.voiceBoost),
      sidebarWidth: parseNumber(map.get('sidebarWidth'), defaults.sidebarWidth)
    }
  }

  set<K extends keyof AppSettings>(key: K, value: AppSettings[K]): void {
    this.setRaw(key as string, String(value))
  }

  /** Previously used download directories that remain authorized for playback. */
  getAllowedDownloadDirs(): string[] {
    const raw = this.getRaw(ALLOWED_DOWNLOAD_DIRS_KEY)
    if (!raw) return []
    try {
      const parsed = JSON.parse(raw)
      if (!Array.isArray(parsed)) return []
      return parsed.filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
    } catch {
      return []
    }
  }

  addAllowedDownloadDir(dir: string): void {
    const trimmed = dir.trim()
    if (!trimmed) return
    const existing = this.getAllowedDownloadDirs()
    if (existing.includes(trimmed)) return
    this.setRaw(ALLOWED_DOWNLOAD_DIRS_KEY, JSON.stringify([...existing, trimmed]))
  }

  getWindowBounds(): WindowBounds | null {
    const raw = this.getRaw(WINDOW_BOUNDS_KEY)
    if (!raw) return null
    try {
      const parsed = JSON.parse(raw) as Partial<WindowBounds>
      if (
        typeof parsed.width !== 'number' ||
        typeof parsed.height !== 'number' ||
        !Number.isFinite(parsed.width) ||
        !Number.isFinite(parsed.height)
      ) {
        return null
      }
      return {
        x: typeof parsed.x === 'number' && Number.isFinite(parsed.x) ? parsed.x : undefined,
        y: typeof parsed.y === 'number' && Number.isFinite(parsed.y) ? parsed.y : undefined,
        width: parsed.width,
        height: parsed.height,
        maximized: Boolean(parsed.maximized)
      }
    } catch {
      return null
    }
  }

  setWindowBounds(bounds: WindowBounds): void {
    this.setRaw(WINDOW_BOUNDS_KEY, JSON.stringify(bounds))
  }
}
