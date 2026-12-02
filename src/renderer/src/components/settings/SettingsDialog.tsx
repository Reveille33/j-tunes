import { useEffect, useState } from 'react'
import { useUiStore } from '../../state/uiStore'
import { usePlayerStore } from '../../state/playerStore'
import { useEscapeKey } from '../../hooks/useEscapeKey'
import { PLAYBACK_SPEEDS } from '@shared/constants'
import { IconFolderOpen, IconX } from '../Icons'
import type { AppSettings, AutoDownloadOnSubscribe, Theme } from '@shared/types'

export interface SettingsDialogProps {
  onClose: () => void
}

type SettingsTab = 'general' | 'downloads' | 'playback' | 'library'

const TABS: { id: SettingsTab; label: string }[] = [
  { id: 'general', label: 'General' },
  { id: 'downloads', label: 'Downloads' },
  { id: 'playback', label: 'Playback' },
  { id: 'library', label: 'Library' }
]

const SKIP_BACK_PRESETS = [10, 15, 30, 45] as const
const SKIP_FORWARD_PRESETS = [15, 30, 45, 60] as const

const PERIODIC_UPDATE_OPTIONS: { value: number; label: string }[] = [
  { value: 0, label: 'Off' },
  { value: 30, label: 'Every 30 min' },
  { value: 60, label: 'Every 1 hour' },
  { value: 240, label: 'Every 4 hours' },
  { value: 720, label: 'Every 12 hours' }
]

/**
 * Application settings organised into General, Downloads, Playback, and Library
 * tabs. Changes persist immediately and mirror into the live stores.
 */
export function SettingsDialog({ onClose }: SettingsDialogProps): React.JSX.Element {
  useEscapeKey(onClose)

  const showToast = useUiStore((s) => s.showToast)
  const setTheme = useUiStore((s) => s.setTheme)
  const setDescriptionsVisible = useUiStore((s) => s.setDescriptionsVisible)
  const setImportOpen = useUiStore((s) => s.setImportOpen)
  const setOpmlImportOpen = useUiStore((s) => s.setOpmlImportOpen)
  const setSettingsDialogOpen = useUiStore((s) => s.setSettingsOpen)

  const setRate = usePlayerStore((s) => s.setRate)
  const setVolume = usePlayerStore((s) => s.setVolume)
  const setSkipBackSecs = usePlayerStore((s) => s.setSkipBackSecs)
  const setSkipForwardSecs = usePlayerStore((s) => s.setSkipForwardSecs)
  const setVoiceBoost = usePlayerStore((s) => s.setVoiceBoost)

  const [tab, setTab] = useState<SettingsTab>('general')
  const [settings, setSettings] = useState<AppSettings | null>(null)
  const [picking, setPicking] = useState(false)
  const [exporting, setExporting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Load the current settings when the dialog opens.
  useEffect(() => {
    let cancelled = false
    void (async () => {
      try {
        const loaded = await window.api.getSettings()
        if (!cancelled) setSettings(loaded)
      } catch (err) {
        if (!cancelled) setError((err as Error).message)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [])

  /** Persists a single setting and keeps the live UI in step with it. */
  const apply = async <K extends keyof AppSettings>(key: K, value: AppSettings[K]) => {
    setError(null)
    try {
      await window.api.setSetting(key, value)
      setSettings((current) => (current ? { ...current, [key]: value } : current))

      if (key === 'theme') setTheme(value as Theme)
      else if (key === 'globalDescriptionsVisible') setDescriptionsVisible(value as boolean)
      else if (key === 'lastPlaybackSpeed') setRate(value as number)
      else if (key === 'defaultVolume') setVolume(value as number)
      else if (key === 'skipBackSecs') setSkipBackSecs(value as number)
      else if (key === 'skipForwardSecs') setSkipForwardSecs(value as number)
      else if (key === 'voiceBoost') setVoiceBoost(value as boolean)
    } catch (err) {
      setError((err as Error).message)
    }
  }

  const openLegacyImport = (): void => {
    setSettingsDialogOpen(false)
    setImportOpen(true)
  }

  const openOpmlImport = (): void => {
    setSettingsDialogOpen(false)
    setOpmlImportOpen(true)
  }

  const exportOpml = async () => {
    setExporting(true)
    try {
      const result = await window.api.exportOpml()
      if (result.ok) {
        showToast(
          result.message ?? `Exported ${result.fileCount ?? 0} subscription(s)`,
          'success'
        )
      } else if (result.message && result.message !== 'Export cancelled') {
        showToast(result.message, 'error')
      }
    } catch (err) {
      showToast((err as Error).message, 'error')
    } finally {
      setExporting(false)
    }
  }

  const chooseDownloadDir = async () => {
    setError(null)
    setPicking(true)
    try {
      const picked = await window.api.pickFolder()
      if (picked.length > 0) {
        await apply('downloadDir', picked[0])
        showToast(`Downloads will be saved to ${picked[0]}`, 'info')
      }
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setPicking(false)
    }
  }

  const resetDownloadDir = async () => {
    await apply('downloadDir', '')
    showToast('Download location reset to the default app data folder', 'info')
  }

  const openDownloadFolder = async () => {
    try {
      const result = await window.api.openDownloadDir()
      if (!result.ok && result.message) {
        showToast(result.message, 'error')
      }
    } catch (err) {
      showToast((err as Error).message, 'error')
    }
  }

  return (
    <div className="dialog-backdrop" onClick={onClose}>
      <div
        className="dialog settings-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-dialog-title"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="dialog-header">
          <h2 id="settings-dialog-title">Settings</h2>
          <button type="button" className="icon-button" onClick={onClose} aria-label="Close">
            <IconX size={16} />
          </button>
        </div>

        <div className="settings-tabs" role="tablist" aria-label="Settings sections">
          {TABS.map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={tab === item.id}
              className={`settings-tab${tab === item.id ? ' is-active' : ''}`}
              onClick={() => setTab(item.id)}
            >
              {item.label}
            </button>
          ))}
        </div>

        {settings ? (
          <div className="dialog-body">
            {error ? <div className="dialog-error">{error}</div> : null}

            {tab === 'general' ? (
              <>
                <div className="dialog-section">
                  <label className="dialog-label" htmlFor="setting-theme">
                    Theme
                  </label>
                  <select
                    id="setting-theme"
                    className="dialog-input"
                    value={settings.theme}
                    onChange={(event) => void apply('theme', event.target.value as Theme)}
                  >
                    <option value="dark">Dark</option>
                    <option value="light">Light</option>
                    <option value="system">System</option>
                  </select>
                </div>

                <div className="dialog-section">
                  <label className="dialog-checkbox">
                    <input
                      type="checkbox"
                      checked={settings.checkUpdatesOnStartup}
                      onChange={(event) =>
                        void apply('checkUpdatesOnStartup', event.target.checked)
                      }
                    />
                    <span>Check for updates on startup</span>
                  </label>
                </div>

                <div className="dialog-section">
                  <label className="dialog-label" htmlFor="setting-periodic-updates">
                    Periodic background check
                  </label>
                  <select
                    id="setting-periodic-updates"
                    className="dialog-input"
                    value={String(settings.periodicUpdateMinutes)}
                    onChange={(event) =>
                      void apply('periodicUpdateMinutes', Number(event.target.value))
                    }
                  >
                    {PERIODIC_UPDATE_OPTIONS.map((opt) => (
                      <option key={opt.value} value={String(opt.value)}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="dialog-section">
                  <label className="dialog-checkbox">
                    <input
                      type="checkbox"
                      checked={settings.notifyOnNewEpisodes}
                      onChange={(event) => void apply('notifyOnNewEpisodes', event.target.checked)}
                    />
                    <span>Show notifications for new episodes</span>
                  </label>
                </div>

                <div className="dialog-section">
                  <label className="dialog-checkbox">
                    <input
                      type="checkbox"
                      checked={settings.globalDescriptionsVisible}
                      onChange={(event) =>
                        void apply('globalDescriptionsVisible', event.target.checked)
                      }
                    />
                    <span>Show descriptions in episode list</span>
                  </label>
                </div>
              </>
            ) : null}

            {tab === 'downloads' ? (
              <>
                <div className="dialog-section">
                  <label className="dialog-label" htmlFor="setting-download-dir">
                    Download location
                  </label>
                  <div className="dialog-row">
                    <input
                      id="setting-download-dir"
                      className="dialog-input"
                      type="text"
                      readOnly
                      value={settings.downloadDir || '(default: app data folder)'}
                      title={settings.downloadDir || '(default: app data folder)'}
                      aria-label="Download location"
                    />
                    <button
                      type="button"
                      className="button"
                      onClick={() => void chooseDownloadDir()}
                      disabled={picking}
                    >
                      {picking ? 'Choosing…' : 'Choose…'}
                    </button>
                    <button
                      type="button"
                      className="button"
                      onClick={() => void resetDownloadDir()}
                      disabled={!settings.downloadDir}
                      title="Reset to default folder"
                    >
                      Reset
                    </button>
                    <button
                      type="button"
                      className="button"
                      onClick={() => void openDownloadFolder()}
                      title="Open download folder"
                    >
                      <IconFolderOpen size={14} />
                      <span>Open folder</span>
                    </button>
                  </div>
                  <p className="dialog-hint">
                    New episode downloads are saved here. Reset to use the default app data folder.
                  </p>
                </div>

                <div className="dialog-section">
                  <label className="dialog-label" htmlFor="setting-auto-download-subscribe">
                    Auto-download on subscribe
                  </label>
                  <select
                    id="setting-auto-download-subscribe"
                    className="dialog-input"
                    value={settings.autoDownloadOnSubscribe}
                    onChange={(event) =>
                      void apply(
                        'autoDownloadOnSubscribe',
                        event.target.value as AutoDownloadOnSubscribe
                      )
                    }
                  >
                    <option value="none">None (Recommended)</option>
                    <option value="latest">Latest episode only</option>
                    <option value="all">All episodes</option>
                  </select>
                </div>

                <div className="dialog-section">
                  <label className="dialog-checkbox">
                    <input
                      type="checkbox"
                      checked={settings.autoDownloadDefault}
                      onChange={(event) => void apply('autoDownloadDefault', event.target.checked)}
                    />
                    <span>
                      Default auto-download for new podcasts
                      <span className="dialog-hint">
                        Sets the initial auto-download preference when you subscribe to a new
                        podcast. You can change auto-download per podcast at any time.
                      </span>
                    </span>
                  </label>
                </div>

                <div className="dialog-section">
                  <label className="dialog-checkbox">
                    <input
                      type="checkbox"
                      checked={settings.autoDeletePlayed}
                      onChange={(event) => void apply('autoDeletePlayed', event.target.checked)}
                    />
                    <span>Auto-delete downloaded file after finishing an episode</span>
                  </label>
                </div>
              </>
            ) : null}

            {tab === 'playback' ? (
              <>
                <div className="dialog-section">
                  <label className="dialog-label" htmlFor="setting-speed">
                    Default playback speed
                  </label>
                  <select
                    id="setting-speed"
                    className="dialog-input"
                    value={String(settings.lastPlaybackSpeed)}
                    onChange={(event) =>
                      void apply('lastPlaybackSpeed', Number(event.target.value))
                    }
                  >
                    {PLAYBACK_SPEEDS.map((speed) => (
                      <option key={speed} value={String(speed)}>
                        {speed}x
                      </option>
                    ))}
                  </select>
                </div>

                <div className="dialog-row settings-skip-row">
                  <div className="dialog-section settings-field-half">
                    <label className="dialog-label" htmlFor="setting-skip-back">
                      Skip back
                    </label>
                    <select
                      id="setting-skip-back"
                      className="dialog-input"
                      value={String(settings.skipBackSecs)}
                      onChange={(event) => void apply('skipBackSecs', Number(event.target.value))}
                    >
                      {SKIP_BACK_PRESETS.map((secs) => (
                        <option key={secs} value={String(secs)}>
                          {secs} seconds
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="dialog-section settings-field-half">
                    <label className="dialog-label" htmlFor="setting-skip-forward">
                      Skip forward
                    </label>
                    <select
                      id="setting-skip-forward"
                      className="dialog-input"
                      value={String(settings.skipForwardSecs)}
                      onChange={(event) =>
                        void apply('skipForwardSecs', Number(event.target.value))
                      }
                    >
                      {SKIP_FORWARD_PRESETS.map((secs) => (
                        <option key={secs} value={String(secs)}>
                          {secs} seconds
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="dialog-section">
                  <label className="dialog-checkbox">
                    <input
                      type="checkbox"
                      checked={settings.voiceBoost}
                      onChange={(event) => void apply('voiceBoost', event.target.checked)}
                    />
                    <span>
                      Voice Boost
                      <span className="dialog-hint">
                        Applies gentle dynamic compression and gain to make spoken voices clearer.
                      </span>
                    </span>
                  </label>
                </div>

                <div className="dialog-section">
                  <label className="dialog-label" htmlFor="setting-volume">
                    Default volume
                  </label>
                  <input
                    id="setting-volume"
                    className="settings-range"
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={settings.defaultVolume}
                    onChange={(event) => void apply('defaultVolume', Number(event.target.value))}
                    aria-label="Default volume"
                  />
                  <p className="dialog-hint">{Math.round(settings.defaultVolume * 100)}%</p>
                </div>
              </>
            ) : null}

            {tab === 'library' ? (
              <>
                <div className="dialog-section">
                  <label className="dialog-label">Legacy audio library</label>
                  <div className="dialog-row">
                    <button type="button" className="button" onClick={openLegacyImport}>
                      Import legacy audio library…
                    </button>
                  </div>
                  <p className="dialog-hint">
                    Scan folders of existing MP3, M4A, or WAV podcast files and match or add them
                    to your library.
                  </p>
                </div>

                <div className="dialog-divider">
                  <span>OPML subscriptions</span>
                </div>

                <div className="dialog-section">
                  <div className="dialog-row">
                    <button type="button" className="button" onClick={openOpmlImport}>
                      Import subscriptions (OPML)…
                    </button>
                    <button
                      type="button"
                      className="button"
                      onClick={() => void exportOpml()}
                      disabled={exporting}
                    >
                      {exporting ? 'Exporting…' : 'Export subscriptions (OPML)…'}
                    </button>
                  </div>
                  <p className="dialog-hint">
                    OPML is the standard format for moving your podcast subscriptions between apps.
                  </p>
                </div>
              </>
            ) : null}

            <div className="dialog-actions">
              <button type="button" className="button button-primary" onClick={onClose}>
                Done
              </button>
            </div>
          </div>
        ) : (
          <div className="dialog-body">
            <p className="dialog-hint">Loading…</p>
          </div>
        )}
      </div>
    </div>
  )
}
