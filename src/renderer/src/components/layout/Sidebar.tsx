import { useMemo, useRef, useState } from 'react'
import { useUiStore } from '../../state/uiStore'
import type { PodcastSort, ViewFilter } from '../../state/uiStore'
import { usePodcastStore } from '../../state/podcastStore'
import { usePlaylistStore } from '../../state/playlistStore'
import {
  IconBarChart,
  IconCircle,
  IconDownload,
  IconHardDrive,
  IconList,
  IconMoreHorizontal,
  IconMusic,
  IconPlus,
  IconSettings,
  IconStar
} from '../Icons'
import type { Podcast } from '@shared/types'

export interface SidebarProps {
  onAddPodcast: () => void
}

const MIN_SIDEBAR_WIDTH = 200
const MAX_SIDEBAR_WIDTH = 420
const DEFAULT_SIDEBAR_WIDTH = 260

const LIBRARY_VIEWS: {
  id: ViewFilter
  label: string
  icon: (props: { size?: number }) => React.JSX.Element
}[] = [
  { id: 'all', label: 'All Episodes', icon: IconList },
  { id: 'unplayed', label: 'Unplayed', icon: IconCircle },
  { id: 'downloaded', label: 'Downloaded', icon: IconDownload },
  { id: 'favorites', label: 'Favorites', icon: IconStar }
]

const PODCAST_SORT_OPTIONS: { value: PodcastSort; label: string }[] = [
  { value: 'name', label: 'A–Z' },
  { value: 'recent', label: 'Recent' },
  { value: 'unplayed', label: 'Unplayed' }
]

/**
 * Resizable left navigation sidebar: Library smart views, independently
 * scrollable subscribed podcasts list, and compact utility footer.
 */
export function Sidebar({ onAddPodcast }: SidebarProps): React.JSX.Element {
  const podcasts = usePodcastStore((s) => s.podcasts)

  const sidebarWidth = useUiStore((s) => s.sidebarWidth)
  const setSidebarWidth = useUiStore((s) => s.setSidebarWidth)
  const selectedPodcastId = useUiStore((s) => s.selectedPodcastId)
  const selectedPlaylistId = useUiStore((s) => s.selectedPlaylistId)
  const selectPodcast = useUiStore((s) => s.selectPodcast)
  const selectPlaylist = useUiStore((s) => s.selectPlaylist)
  const playlists = usePlaylistStore((s) => s.playlists)
  const setItunesImportOpen = useUiStore((s) => s.setItunesImportOpen)
  const viewFilter = useUiStore((s) => s.viewFilter)
  const setViewFilter = useUiStore((s) => s.setViewFilter)
  const podcastSort = useUiStore((s) => s.podcastSort)
  const setPodcastSort = useUiStore((s) => s.setPodcastSort)
  const openContextMenu = useUiStore((s) => s.openContextMenu)
  const setStatsOpen = useUiStore((s) => s.setStatsOpen)
  const setStorageOpen = useUiStore((s) => s.setStorageOpen)
  const setSettingsOpen = useUiStore((s) => s.setSettingsOpen)

  const [failedArtIds, setFailedArtIds] = useState<Set<number>>(() => new Set())
  const [resizing, setResizing] = useState(false)
  const latestWidthRef = useRef(sidebarWidth)
  latestWidthRef.current = sidebarWidth

  const sortedPodcasts = useMemo(() => {
    const copy = podcasts.slice()
    copy.sort((a, b) => {
      if (podcastSort === 'recent') {
        const diff = (b.lastEpisodeAt ?? 0) - (a.lastEpisodeAt ?? 0)
        if (diff !== 0) return diff
      } else if (podcastSort === 'unplayed') {
        const diff = b.unplayedCount - a.unplayedCount
        if (diff !== 0) return diff
      }
      return a.title.localeCompare(b.title, undefined, { sensitivity: 'base' })
    })
    return copy
  }, [podcasts, podcastSort])

  const handleSelectLibraryView = (filter: ViewFilter) => {
    selectPodcast(null)
    setViewFilter(filter)
  }

  const handleArtError = (podcastId: number) => {
    setFailedArtIds((prev) => {
      if (prev.has(podcastId)) return prev
      const next = new Set(prev)
      next.add(podcastId)
      return next
    })
  }

  const openPodcastMenuAt = (podcast: Podcast, x: number, y: number) => {
    openContextMenu({ x, y, kind: 'podcast', podcast })
  }

  const handleResizeStart = (event: React.PointerEvent<HTMLDivElement>) => {
    event.preventDefault()
    const startX = event.clientX
    const startWidth = latestWidthRef.current
    setResizing(true)

    const prevCursor = document.body.style.cursor
    const prevSelect = document.body.style.userSelect
    document.body.style.cursor = 'col-resize'
    document.body.style.userSelect = 'none'

    const onMove = (moveEvent: PointerEvent) => {
      const delta = moveEvent.clientX - startX
      const next = Math.max(MIN_SIDEBAR_WIDTH, Math.min(MAX_SIDEBAR_WIDTH, Math.round(startWidth + delta)))
      latestWidthRef.current = next
      setSidebarWidth(next)
    }

    const onUp = () => {
      setResizing(false)
      document.body.style.cursor = prevCursor
      document.body.style.userSelect = prevSelect
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onUp)
      void window.api.setSetting('sidebarWidth', latestWidthRef.current)
    }

    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onUp)
  }

  const handleResizeReset = () => {
    setSidebarWidth(DEFAULT_SIDEBAR_WIDTH)
    void window.api.setSetting('sidebarWidth', DEFAULT_SIDEBAR_WIDTH)
  }

  return (
    <aside
      className={`sidebar${resizing ? ' is-resizing' : ''}`}
      style={{ width: `${sidebarWidth}px` }}
      aria-label="Library navigation"
    >
      <div className="sidebar-section sidebar-section-library">
        <div className="sidebar-section-header">
          <span>Library</span>
        </div>

        <nav className="sidebar-nav">
          {LIBRARY_VIEWS.map((view) => {
            const Icon = view.icon
            const isActive = selectedPodcastId === null && viewFilter === view.id
            return (
              <button
                key={view.id}
                type="button"
                className={`sidebar-item${isActive ? ' is-active' : ''}`}
                onClick={() => handleSelectLibraryView(view.id)}
              >
                <span className="sidebar-item-icon" aria-hidden="true">
                  <Icon size={15} />
                </span>
                <span className="sidebar-item-label">{view.label}</span>
              </button>
            )
          })}
        </nav>
      </div>

      <div className="sidebar-section sidebar-section-podcasts">
        <div className="sidebar-section-header">
          <span>Subscribed</span>
          <div className="sidebar-header-controls">
            <select
              className="sidebar-sort-select"
              value={podcastSort}
              onChange={(event) => setPodcastSort(event.target.value as PodcastSort)}
              aria-label="Sort podcasts"
              title="Sort subscribed podcasts"
            >
              {PODCAST_SORT_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
            <button
              type="button"
              className="sidebar-add"
              onClick={onAddPodcast}
              title="Add a podcast"
              aria-label="Add a podcast"
            >
              <IconPlus size={14} />
            </button>
          </div>
        </div>

        <div className="sidebar-podcasts-scroll">
          {sortedPodcasts.length === 0 ? (
            <p className="sidebar-empty">No podcasts yet.</p>
          ) : (
            <ul className="sidebar-list">
              {sortedPodcasts.map((podcast) => {
                const isSelected = selectedPodcastId === podcast.id
                const showArt = Boolean(podcast.artworkUrl) && !failedArtIds.has(podcast.id)
                const tooltip = `${podcast.title} — ${podcast.episodeCount} episode${
                  podcast.episodeCount === 1 ? '' : 's'
                }${podcast.unplayedCount > 0 ? ` (${podcast.unplayedCount} unplayed)` : ''}`

                return (
                  <li key={podcast.id}>
                    <div
                      className={`sidebar-item sidebar-podcast${isSelected ? ' is-active' : ''}`}
                      onContextMenu={(event) => {
                        event.preventDefault()
                        openPodcastMenuAt(podcast, event.clientX, event.clientY)
                      }}
                    >
                      <button
                        type="button"
                        className="sidebar-item-main"
                        onClick={() => selectPodcast(podcast.id)}
                        title={tooltip}
                      >
                        {showArt ? (
                          <img
                            className="sidebar-podcast-art"
                            src={podcast.artworkUrl!}
                            alt=""
                            loading="lazy"
                            onError={() => handleArtError(podcast.id)}
                          />
                        ) : (
                          <span
                            className="sidebar-podcast-art sidebar-podcast-art-placeholder"
                            aria-hidden="true"
                          >
                            <IconMusic size={13} />
                          </span>
                        )}

                        <span className="sidebar-item-label truncate">{podcast.title}</span>

                        {podcast.unplayedCount > 0 ? (
                          <span
                            className="sidebar-unplayed-pill"
                            aria-label={`${podcast.unplayedCount} unplayed`}
                          >
                            {podcast.unplayedCount}
                          </span>
                        ) : null}
                      </button>

                      <button
                        type="button"
                        className="sidebar-more-btn"
                        onClick={(event) => {
                          event.stopPropagation()
                          const rect = event.currentTarget.getBoundingClientRect()
                          openPodcastMenuAt(podcast, rect.left, rect.bottom + 4)
                        }}
                        title={`More options for ${podcast.title}`}
                        aria-label={`More options for ${podcast.title}`}
                      >
                        <IconMoreHorizontal size={14} />
                      </button>
                    </div>
                  </li>
                )
              })}
            </ul>
          )}
        </div>
      </div>

      <div className="sidebar-section sidebar-section-playlists">
        <div className="sidebar-section-header">
          <span>Playlists</span>
        </div>
        {playlists.length === 0 ? (
          <p className="sidebar-empty">No playlists yet.</p>
        ) : (
          <ul className="sidebar-list">
            {playlists.map((playlist) => (
              <li key={playlist.id}>
                <button
                  type="button"
                  className={`sidebar-item${selectedPlaylistId === playlist.id ? ' is-active' : ''}`}
                  onClick={() => selectPlaylist(playlist.id)}
                  title={playlist.name}
                >
                  <span className="sidebar-item-icon" aria-hidden="true">
                    <IconList size={15} />
                  </span>
                  <span className="sidebar-item-label truncate">{playlist.name}</span>
                  <span className="sidebar-item-count">{playlist.episodeCount}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="sidebar-section sidebar-section-bottom">
        <button
          type="button"
          className="sidebar-item"
          onClick={() => setItunesImportOpen(true)}
        >
          <span className="sidebar-item-icon" aria-hidden="true">
            <IconMusic size={15} />
          </span>
          <span className="sidebar-item-label">Import iTunes Library…</span>
        </button>

        <button
          type="button"
          className="sidebar-item"
          onClick={() => setStorageOpen(true)}
        >
          <span className="sidebar-item-icon" aria-hidden="true">
            <IconHardDrive size={15} />
          </span>
          <span className="sidebar-item-label">Manage Downloads</span>
        </button>

        <button
          type="button"
          className="sidebar-item"
          onClick={() => setStatsOpen(true)}
        >
          <span className="sidebar-item-icon" aria-hidden="true">
            <IconBarChart size={15} />
          </span>
          <span className="sidebar-item-label">Listening Stats</span>
        </button>

        <button
          type="button"
          className="sidebar-item"
          onClick={() => setSettingsOpen(true)}
        >
          <span className="sidebar-item-icon" aria-hidden="true">
            <IconSettings size={15} />
          </span>
          <span className="sidebar-item-label">Settings</span>
        </button>
      </div>

      <div
        className="sidebar-resize-handle"
        role="separator"
        aria-orientation="vertical"
        aria-label="Resize sidebar"
        onPointerDown={handleResizeStart}
        onDoubleClick={handleResizeReset}
        title="Drag to resize sidebar (double-click to reset)"
      />
    </aside>
  )
}
