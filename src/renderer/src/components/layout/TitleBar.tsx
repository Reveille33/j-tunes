import { useMemo } from 'react'
import { useUiStore } from '../../state/uiStore'
import { useQueueStore } from '../../state/queueStore'
import { useDownloadStore } from '../../state/downloadStore'
import {
  IconDownload,
  IconListMusic,
  IconMonitor,
  IconMoon,
  IconMusic,
  IconRefresh,
  IconSearch,
  IconSun,
  IconX
} from '../Icons'
import type { SearchScope, Theme } from '@shared/types'

export interface TitleBarProps {
  onCheckUpdates: () => void
  checking: boolean
  updateStatus: string | null
}

const SEARCH_SCOPES: { value: SearchScope; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'title', label: 'Title' },
  { value: 'description', label: 'Notes' },
  { value: 'file', label: 'File' }
]

/**
 * Top application bar: brand mark, unified scoped search, live download
 * activity pill, update trigger, theme toggle, and Right Drawer toggles.
 */
export function TitleBar({
  onCheckUpdates,
  checking,
  updateStatus
}: TitleBarProps): React.JSX.Element {
  const searchTerm = useUiStore((s) => s.searchTerm)
  const setSearchTerm = useUiStore((s) => s.setSearchTerm)
  const searchScope = useUiStore((s) => s.searchScope)
  const setSearchScope = useUiStore((s) => s.setSearchScope)
  const theme = useUiStore((s) => s.theme)
  const setTheme = useUiStore((s) => s.setTheme)
  const rightDrawer = useUiStore((s) => s.rightDrawer)
  const toggleRightDrawer = useUiStore((s) => s.toggleRightDrawer)

  const queueCount = useQueueStore((s) => s.items.length)
  const downloadItemsMap = useDownloadStore((s) => s.items)

  const downloadSummary = useMemo(() => {
    const items = Object.values(downloadItemsMap)
    if (items.length === 0) return null
    const active = items.filter((item) => item.state === 'downloading' || item.state === 'queued')
    const progressSource = active.length > 0 ? active : items
    const avgProgress =
      progressSource.reduce((sum, item) => sum + Math.max(0, Math.min(1, item.progress)), 0) /
      progressSource.length
    const hasErrors = items.some((item) => item.state === 'error')
    return {
      total: items.length,
      activeCount: active.length,
      percent: Math.round(avgProgress * 100),
      hasErrors
    }
  }, [downloadItemsMap])

  const handleToggleTheme = () => {
    let next: Theme
    if (theme === 'system') {
      const prefersDark =
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-color-scheme: dark)').matches
      next = prefersDark ? 'light' : 'dark'
    } else {
      next = theme === 'dark' ? 'light' : 'dark'
    }
    setTheme(next)
    void window.api.setSetting('theme', next)
  }

  const themeIcon =
    theme === 'system' ? (
      <IconMonitor size={16} />
    ) : theme === 'dark' ? (
      <IconSun size={16} />
    ) : (
      <IconMoon size={16} />
    )

  const themeTitle =
    theme === 'system'
      ? 'Theme: System (click to toggle dark/light)'
      : theme === 'dark'
        ? 'Switch to light theme'
        : 'Switch to dark theme'

  return (
    <header className="title-bar">
      <div className="title-bar-brand">
        <span className="brand-mark" aria-hidden="true">
          <IconMusic size={18} />
        </span>
        <span className="brand-name">j-Tunes</span>
      </div>

      <div className="title-bar-search">
        <div className="search-box">
          <span className="search-box-icon" aria-hidden="true">
            <IconSearch size={15} />
          </span>

          <input
            className="search-box-input"
            type="text"
            placeholder="Search episodes…"
            value={searchTerm}
            onChange={(event) => setSearchTerm(event.target.value)}
            aria-label="Search episodes"
          />

          {searchTerm ? (
            <button
              type="button"
              className="search-box-clear"
              onClick={() => setSearchTerm('')}
              title="Clear search"
              aria-label="Clear search"
            >
              <IconX size={14} />
            </button>
          ) : null}

          <div className="search-scope-group" role="group" aria-label="Search scope">
            {SEARCH_SCOPES.map((scope) => (
              <button
                key={scope.value}
                type="button"
                className={`search-scope-btn${searchScope === scope.value ? ' is-active' : ''}`}
                onClick={() => setSearchScope(scope.value)}
                aria-pressed={searchScope === scope.value}
                title={`Search in ${scope.label.toLowerCase()}`}
              >
                {scope.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="title-bar-actions">
        {downloadSummary ? (
          <button
            type="button"
            className={`download-activity-pill${
              rightDrawer === 'downloads' ? ' is-active' : ''
            }${downloadSummary.hasErrors ? ' has-error' : ''}`}
            onClick={() => toggleRightDrawer('downloads')}
            title="Show active downloads"
          >
            <IconDownload size={13} />
            <span>
              {downloadSummary.total} · {downloadSummary.percent}%
            </span>
          </button>
        ) : null}

        {updateStatus ? (
          <span className="update-status" title={updateStatus}>
            {updateStatus}
          </span>
        ) : null}

        <button
          type="button"
          className="button title-bar-update-btn"
          onClick={onCheckUpdates}
          disabled={checking}
          title="Check all podcasts for new episodes"
        >
          <IconRefresh size={14} className={checking ? 'is-spinning' : undefined} />
          <span>{checking ? 'Checking…' : 'Check for Updates'}</span>
        </button>

        <button
          type="button"
          className="icon-button theme-toggle"
          onClick={handleToggleTheme}
          title={themeTitle}
          aria-label="Toggle theme"
        >
          {themeIcon}
        </button>

        <button
          type="button"
          className={`icon-button drawer-toggle-btn${
            rightDrawer === 'queue' ? ' is-active' : ''
          }`}
          onClick={() => toggleRightDrawer('queue')}
          title="Up Next queue"
          aria-label="Toggle Up Next queue"
          aria-pressed={rightDrawer === 'queue'}
        >
          <IconListMusic size={16} />
          {queueCount > 0 ? <span className="icon-badge">{queueCount}</span> : null}
        </button>

        <button
          type="button"
          className={`icon-button drawer-toggle-btn${
            rightDrawer === 'downloads' ? ' is-active' : ''
          }`}
          onClick={() => toggleRightDrawer('downloads')}
          title="Active downloads"
          aria-label="Toggle Active Downloads"
          aria-pressed={rightDrawer === 'downloads'}
        >
          <IconDownload size={16} />
          {downloadSummary && downloadSummary.total > 0 ? (
            <span className="icon-badge">{downloadSummary.total}</span>
          ) : null}
        </button>
      </div>
    </header>
  )
}
