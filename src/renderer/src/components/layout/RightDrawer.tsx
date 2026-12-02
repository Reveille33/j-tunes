import { Fragment, useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { useUiStore } from '../../state/uiStore'
import type { RightDrawerTab } from '../../state/uiStore'
import { useQueueStore } from '../../state/queueStore'
import { useDownloadStore } from '../../state/downloadStore'
import { useEpisodeStore } from '../../state/episodeStore'
import { usePlayerStore } from '../../state/playerStore'
import { formatBytes, formatDate, formatDuration, formatDurationLong } from '../../utils/format'
import { getRevealLabel } from '../ContextMenu'
import {
  IconChapters,
  IconChevronDown,
  IconChevronUp,
  IconDownload,
  IconFolderOpen,
  IconGripVertical,
  IconHardDrive,
  IconInfo,
  IconListMusic,
  IconMusic,
  IconPause,
  IconPauseFilled,
  IconPlay,
  IconPlayFilled,
  IconPlus,
  IconRotateCcw,
  IconStar,
  IconStarFilled,
  IconTrash,
  IconX
} from '../Icons'
import type { Chapter, DownloadQueueItem, Episode, EpisodeDetails } from '@shared/types'

export interface RightDrawerProps {
  onPlay: (episode: Episode) => void
  onSeek: (position: number) => void
  onPlayAt: (episode: Episode, positionSecs: number) => void
  onRequestDeleteDownload: (episode: Episode) => void
}

/**
 * Collapsible right-hand drawer housing three tabs:
 * - Up Next (drag-and-drop play queue)
 * - Downloads (live active/paused/failed download queue)
 * - Details (episode show notes, chapters, and file actions)
 */
export function RightDrawer({
  onPlay,
  onSeek,
  onPlayAt,
  onRequestDeleteDownload
}: RightDrawerProps): React.JSX.Element | null {
  const rightDrawer = useUiStore((s) => s.rightDrawer)
  const toggleRightDrawer = useUiStore((s) => s.toggleRightDrawer)
  const closeRightDrawer = useUiStore((s) => s.closeRightDrawer)

  const queueCount = useQueueStore((s) => s.items.length)
  const downloadCount = useDownloadStore((s) => Object.keys(s.items).length)

  if (rightDrawer === null) return null

  const selectTab = (tab: RightDrawerTab) => {
    if (rightDrawer !== tab) {
      toggleRightDrawer(tab)
    }
  }

  return (
    <aside className="right-drawer" aria-label="Details and queues">
      <div className="right-drawer-header">
        <div className="right-drawer-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={rightDrawer === 'queue'}
            className={`right-drawer-tab${rightDrawer === 'queue' ? ' is-active' : ''}`}
            onClick={() => selectTab('queue')}
          >
            <span>Up Next</span>
            {queueCount > 0 ? <span className="drawer-tab-badge">{queueCount}</span> : null}
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={rightDrawer === 'downloads'}
            className={`right-drawer-tab${rightDrawer === 'downloads' ? ' is-active' : ''}`}
            onClick={() => selectTab('downloads')}
          >
            <span>Downloads</span>
            {downloadCount > 0 ? <span className="drawer-tab-badge">{downloadCount}</span> : null}
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={rightDrawer === 'details'}
            className={`right-drawer-tab${rightDrawer === 'details' ? ' is-active' : ''}`}
            onClick={() => selectTab('details')}
          >
            <span>Details</span>
          </button>
        </div>

        <button
          type="button"
          className="icon-button"
          onClick={closeRightDrawer}
          title="Close panel"
          aria-label="Close panel"
        >
          <IconX size={16} />
        </button>
      </div>

      <div className="right-drawer-body">
        {rightDrawer === 'queue' ? <UpNextTab onPlay={onPlay} /> : null}
        {rightDrawer === 'downloads' ? <DownloadsTab /> : null}
        {rightDrawer === 'details' ? (
          <DetailsTab
            onPlay={onPlay}
            onSeek={onSeek}
            onPlayAt={onPlayAt}
            onRequestDeleteDownload={onRequestDeleteDownload}
          />
        ) : null}
      </div>
    </aside>
  )
}

/* -------------------------------------------------------------------------- */
/* Up Next Tab                                                                */
/* -------------------------------------------------------------------------- */

function UpNextTab({ onPlay }: { onPlay: (episode: Episode) => void }): React.JSX.Element {
  const items = useQueueStore((s) => s.items)
  const move = useQueueStore((s) => s.move)
  const reorder = useQueueStore((s) => s.reorder)
  const remove = useQueueStore((s) => s.remove)
  const clear = useQueueStore((s) => s.clear)
  const openEpisodeDetails = useUiStore((s) => s.openEpisodeDetails)
  const showToast = useUiStore((s) => s.showToast)

  const currentEpisodeId = usePlayerStore((s) => s.episodeId)
  const playing = usePlayerStore((s) => s.playing)

  const [draggedId, setDraggedId] = useState<number | null>(null)
  const [dragOverId, setDragOverId] = useState<number | null>(null)

  const totalDuration = useMemo(
    () => items.reduce((sum, ep) => sum + (ep.durationSecs ?? 0), 0),
    [items]
  )

  const handleDrop = (targetId: number) => {
    if (draggedId === null || draggedId === targetId) {
      setDraggedId(null)
      setDragOverId(null)
      return
    }
    const ids = items.map((item) => item.id)
    const fromIdx = ids.indexOf(draggedId)
    const toIdx = ids.indexOf(targetId)
    if (fromIdx < 0 || toIdx < 0) {
      setDraggedId(null)
      setDragOverId(null)
      return
    }
    ids.splice(fromIdx, 1)
    ids.splice(toIdx, 0, draggedId)
    setDraggedId(null)
    setDragOverId(null)
    void reorder(ids)
  }

  if (items.length === 0) {
    return (
      <div className="drawer-empty">
        <IconListMusic size={28} className="drawer-empty-icon" />
        <p className="drawer-empty-title">Up Next is empty</p>
        <p className="drawer-empty-hint">
          Right-click any episode or click its queue button to line up what plays next.
        </p>
      </div>
    )
  }

  const durationLabel = formatDurationLong(totalDuration)

  return (
    <div className="drawer-section">
      <div className="drawer-toolbar">
        <span className="drawer-summary">
          {items.length} {items.length === 1 ? 'episode' : 'episodes'}
          {durationLabel ? ` · ${durationLabel}` : ''}
        </span>
        <button
          type="button"
          className="button button-small"
          onClick={() => {
            void clear().then(() => showToast('Cleared Up Next queue', 'info'))
          }}
        >
          Clear
        </button>
      </div>

      <ul className="queue-list">
        {items.map((episode, index) => {
          const isPlayingThis = currentEpisodeId === episode.id && playing
          const isDragOver = dragOverId === episode.id && draggedId !== episode.id
          return (
            <li
              key={episode.id}
              className={`queue-row${draggedId === episode.id ? ' is-dragging' : ''}${
                isDragOver ? ' is-drag-over' : ''
              }`}
              draggable
              onDragStart={(event) => {
                setDraggedId(episode.id)
                event.dataTransfer.effectAllowed = 'move'
                event.dataTransfer.setData('text/plain', String(episode.id))
              }}
              onDragOver={(event) => {
                event.preventDefault()
                event.dataTransfer.dropEffect = 'move'
                if (dragOverId !== episode.id) setDragOverId(episode.id)
              }}
              onDragLeave={() => {
                if (dragOverId === episode.id) setDragOverId(null)
              }}
              onDrop={(event) => {
                event.preventDefault()
                handleDrop(episode.id)
              }}
              onDragEnd={() => {
                setDraggedId(null)
                setDragOverId(null)
              }}
            >
              <span className="queue-drag-handle" title="Drag to reorder" aria-hidden="true">
                <IconGripVertical size={14} />
              </span>

              <button
                type="button"
                className="icon-button queue-play-btn"
                onClick={() => onPlay(episode)}
                title={isPlayingThis ? 'Pause' : `Play ${episode.title}`}
                aria-label={isPlayingThis ? `Pause ${episode.title}` : `Play ${episode.title}`}
              >
                {isPlayingThis ? <IconPauseFilled size={14} /> : <IconPlayFilled size={14} />}
              </button>

              <button
                type="button"
                className="queue-row-main"
                onClick={() => openEpisodeDetails(episode.id)}
                title={episode.title}
              >
                <span className="queue-row-title truncate">{episode.title}</span>
                <span className="queue-row-meta truncate">
                  {episode.podcastTitle}
                  {episode.durationSecs ? ` · ${formatDuration(episode.durationSecs)}` : ''}
                </span>
              </button>

              <div className="queue-row-actions">
                <button
                  type="button"
                  className="icon-button icon-button-sm"
                  onClick={() => void move(episode.id, -1)}
                  disabled={index === 0}
                  title="Move up"
                  aria-label={`Move ${episode.title} up`}
                >
                  <IconChevronUp size={14} />
                </button>
                <button
                  type="button"
                  className="icon-button icon-button-sm"
                  onClick={() => void move(episode.id, 1)}
                  disabled={index === items.length - 1}
                  title="Move down"
                  aria-label={`Move ${episode.title} down`}
                >
                  <IconChevronDown size={14} />
                </button>
                <button
                  type="button"
                  className="icon-button icon-button-sm"
                  onClick={() => void remove(episode.id)}
                  title="Remove from Up Next"
                  aria-label={`Remove ${episode.title} from Up Next`}
                >
                  <IconX size={14} />
                </button>
              </div>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

/* -------------------------------------------------------------------------- */
/* Downloads Tab                                                              */
/* -------------------------------------------------------------------------- */

function DownloadsTab(): React.JSX.Element {
  const itemsMap = useDownloadStore((s) => s.items)
  const setStorageOpen = useUiStore((s) => s.setStorageOpen)
  const showToast = useUiStore((s) => s.showToast)

  const items = useMemo(() => {
    const order: Record<DownloadQueueItem['state'], number> = {
      downloading: 0,
      queued: 1,
      paused: 2,
      error: 3,
      done: 4,
      none: 5
    }
    return Object.values(itemsMap).sort((a, b) => order[a.state] - order[b.state])
  }, [itemsMap])

  const hasActiveOrQueued = items.some(
    (item) => item.state === 'downloading' || item.state === 'queued'
  )
  const hasPaused = items.some((item) => item.state === 'paused')
  const hasFailed = items.some((item) => item.state === 'error')

  const runAction = (fn: () => Promise<void>) => {
    void fn().catch((error: unknown) => {
      showToast(error instanceof Error ? error.message : 'Download action failed', 'error')
    })
  }

  if (items.length === 0) {
    return (
      <div className="drawer-empty">
        <IconDownload size={28} className="drawer-empty-icon" />
        <p className="drawer-empty-title">No active downloads</p>
        <p className="drawer-empty-hint">
          Downloads in progress, paused, or needing retry will appear here.
        </p>
        <button
          type="button"
          className="button"
          onClick={() => setStorageOpen(true)}
        >
          <IconHardDrive size={14} />
          <span>Manage Storage…</span>
        </button>
      </div>
    )
  }

  return (
    <div className="drawer-section">
      <div className="drawer-toolbar drawer-toolbar-wrap">
        <div className="drawer-toolbar-group">
          <button
            type="button"
            className="button button-small"
            disabled={!hasActiveOrQueued}
            onClick={() => runAction(() => window.api.pauseAllDownloads())}
          >
            Pause All
          </button>
          <button
            type="button"
            className="button button-small"
            disabled={!hasPaused}
            onClick={() => runAction(() => window.api.resumeAllDownloads())}
          >
            Resume All
          </button>
          {hasFailed ? (
            <button
              type="button"
              className="button button-small"
              onClick={() => runAction(() => window.api.retryFailedDownloads())}
            >
              Retry Failed
            </button>
          ) : null}
          <button
            type="button"
            className="button button-small"
            onClick={() => runAction(() => window.api.cancelAllDownloads())}
          >
            Cancel All
          </button>
        </div>

        <button
          type="button"
          className="button button-small"
          onClick={() => setStorageOpen(true)}
        >
          Manage Storage…
        </button>
      </div>

      <ul className="download-queue-list">
        {items.map((item) => {
          const pct = Math.max(0, Math.min(100, Math.round(item.progress * 100)))
          const doneText = formatBytes(item.bytesDone) || '0 B'
          const totalText = item.totalBytes ? formatBytes(item.totalBytes) : null

          return (
            <li key={item.episodeId} className={`download-row is-${item.state}`}>
              <div className="download-row-top">
                <div className="download-row-info">
                  <div className="download-row-title truncate" title={item.episodeTitle}>
                    {item.episodeTitle}
                  </div>
                  <div className="download-row-podcast truncate" title={item.podcastTitle}>
                    {item.podcastTitle}
                  </div>
                </div>

                <span className={`download-state-badge badge-${item.state}`}>
                  {downloadStateLabel(item.state)}
                </span>
              </div>

              <div className="download-progress-track" aria-hidden="true">
                <div
                  className={`download-progress-fill is-${item.state}`}
                  style={{ width: `${pct}%` }}
                />
              </div>

              <div className="download-row-bottom">
                <span className="download-row-bytes">
                  {pct}% · {totalText ? `${doneText} / ${totalText}` : doneText}
                </span>

                <div className="download-row-actions">
                  {item.state === 'downloading' ? (
                    <button
                      type="button"
                      className="icon-button icon-button-sm"
                      onClick={() => runAction(() => window.api.pauseDownload(item.episodeId))}
                      title="Pause download"
                      aria-label={`Pause ${item.episodeTitle}`}
                    >
                      <IconPause size={14} />
                    </button>
                  ) : null}

                  {item.state === 'paused' ? (
                    <button
                      type="button"
                      className="icon-button icon-button-sm"
                      onClick={() => runAction(() => window.api.resumeDownload(item.episodeId))}
                      title="Resume download"
                      aria-label={`Resume ${item.episodeTitle}`}
                    >
                      <IconPlay size={14} />
                    </button>
                  ) : null}

                  {item.state === 'error' ? (
                    <button
                      type="button"
                      className="icon-button icon-button-sm"
                      onClick={() => runAction(() => window.api.redownloadEpisode(item.episodeId))}
                      title="Retry download"
                      aria-label={`Retry ${item.episodeTitle}`}
                    >
                      <IconRotateCcw size={14} />
                    </button>
                  ) : null}

                  <button
                    type="button"
                    className="icon-button icon-button-sm"
                    onClick={() => runAction(() => window.api.cancelDownload(item.episodeId))}
                    title="Cancel download"
                    aria-label={`Cancel ${item.episodeTitle}`}
                  >
                    <IconX size={14} />
                  </button>
                </div>
              </div>

              {item.state === 'error' && item.error ? (
                <div className="download-row-error" title={item.error}>
                  {item.error}
                </div>
              ) : null}
            </li>
          )
        })}
      </ul>
    </div>
  )
}

function downloadStateLabel(state: DownloadQueueItem['state']): string {
  switch (state) {
    case 'downloading':
      return 'Downloading'
    case 'queued':
      return 'Queued'
    case 'paused':
      return 'Paused'
    case 'error':
      return 'Failed'
    default:
      return state
  }
}

/* -------------------------------------------------------------------------- */
/* Episode Details & Show Notes Tab                                           */
/* -------------------------------------------------------------------------- */

function DetailsTab({
  onPlay,
  onSeek,
  onPlayAt,
  onRequestDeleteDownload
}: RightDrawerProps): React.JSX.Element {
  const detailEpisodeId = useUiStore((s) => s.detailEpisodeId)
  const selectPodcast = useUiStore((s) => s.selectPodcast)
  const showToast = useUiStore((s) => s.showToast)

  const episodeFromList = useEpisodeStore((s) =>
    detailEpisodeId !== null ? s.episodes.find((e) => e.id === detailEpisodeId) : undefined
  )
  const episodeFromQueue = useQueueStore((s) =>
    detailEpisodeId !== null ? s.items.find((e) => e.id === detailEpisodeId) : undefined
  )
  const patchEpisode = useEpisodeStore((s) => s.patchEpisode)

  const addToQueue = useQueueStore((s) => s.add)
  const addNextToQueue = useQueueStore((s) => s.addNext)

  const currentEpisodeId = usePlayerStore((s) => s.episodeId)
  const playing = usePlayerStore((s) => s.playing)
  const position = usePlayerStore((s) => s.position)

  // Retain the last matched episode object if list filters change while reading show notes.
  const cachedEpisodeRef = useRef<Episode | null>(null)
  const matchedEpisode = episodeFromList ?? episodeFromQueue ?? null
  if (matchedEpisode) {
    cachedEpisodeRef.current = matchedEpisode
  } else if (cachedEpisodeRef.current?.id !== detailEpisodeId) {
    cachedEpisodeRef.current = null
  }
  const episode = matchedEpisode ?? cachedEpisodeRef.current

  const [details, setDetails] = useState<EpisodeDetails | null>(null)
  const [chapters, setChapters] = useState<Chapter[]>([])
  const [loading, setLoading] = useState(false)
  const [artFailed, setArtFailed] = useState(false)

  useEffect(() => {
    setArtFailed(false)
  }, [detailEpisodeId])

  useEffect(() => {
    if (detailEpisodeId === null) {
      setDetails(null)
      setChapters([])
      setLoading(false)
      return
    }

    let cancelled = false
    setLoading(true)

    void Promise.all([
      window.api.getEpisodeDetails(detailEpisodeId).catch(() => null),
      window.api.getChapters(detailEpisodeId).catch(() => [])
    ]).then(([loadedDetails, loadedChapters]) => {
      if (cancelled) return
      setDetails(loadedDetails)
      setChapters(loadedChapters)
      setLoading(false)
    })

    return () => {
      cancelled = true
    }
  }, [detailEpisodeId])

  if (detailEpisodeId === null || !episode) {
    return (
      <div className="drawer-empty">
        <IconInfo size={28} className="drawer-empty-icon" />
        <p className="drawer-empty-title">No episode selected</p>
        <p className="drawer-empty-hint">
          Select an episode or right-click and choose “Episode Details &amp; Show Notes” to read
          show notes and chapters.
        </p>
      </div>
    )
  }

  const isCurrentEpisode = currentEpisodeId === episode.id
  const isPlayingThis = isCurrentEpisode && playing
  const artworkUrl = episode.artworkUrl ?? episode.podcastArtworkUrl
  const hasLocalRecord = episode.downloadState === 'done' || episode.isImported
  const effectiveFileSize = episode.fileSize ?? (hasLocalRecord ? details?.fileSize ?? null : null)
  const canReveal = hasLocalRecord || Boolean(episode.filePath)
  const playable = hasLocalRecord || Boolean(episode.mediaUrl)

  const seasonEpisodePill = formatSeasonEpisode(episode.seasonNumber, episode.episodeNumber)

  const handleJumpToSeconds = (secs: number) => {
    if (isCurrentEpisode) {
      onSeek(secs)
    } else {
      onPlayAt(episode, secs)
    }
  }

  const handleToggleFavorite = async () => {
    const next = !episode.favorite
    patchEpisode(episode.id, { favorite: next })
    try {
      await window.api.setFavorite(episode.id, next)
      showToast(next ? 'Added to Favorites' : 'Removed from Favorites', 'success')
    } catch (error) {
      patchEpisode(episode.id, { favorite: !next })
      showToast((error as Error).message, 'error')
    }
  }

  const handleDownloadAction = async () => {
    try {
      switch (episode.downloadState) {
        case 'done':
          onRequestDeleteDownload(episode)
          return
        case 'downloading':
          patchEpisode(episode.id, { downloadState: 'paused' })
          await window.api.pauseDownload(episode.id)
          return
        case 'paused':
          patchEpisode(episode.id, { downloadState: 'queued', downloadError: null })
          await window.api.resumeDownload(episode.id)
          return
        case 'queued':
          patchEpisode(episode.id, { downloadState: 'none', downloadError: null })
          await window.api.cancelDownload(episode.id)
          return
        case 'error':
          patchEpisode(episode.id, {
            downloadState: 'queued',
            downloadError: null,
            filePath: null,
            fileSize: null
          })
          await window.api.redownloadEpisode(episode.id)
          return
        default:
          patchEpisode(episode.id, { downloadState: 'queued', downloadError: null })
          await window.api.enqueueDownload(episode.id)
      }
    } catch (error) {
      showToast((error as Error).message, 'error')
    }
  }

  const handleReveal = async () => {
    try {
      const result = await window.api.revealEpisodeFile(episode.id)
      if (!result.ok) {
        showToast(result.message ?? 'File not found on disk', 'error')
      }
    } catch (error) {
      showToast((error as Error).message, 'error')
    }
  }

  const descriptionHtml = details?.descriptionHtml ?? episode.descriptionHtml
  const descriptionText = details?.description ?? episode.description
  const revealLabel = getRevealLabel()

  return (
    <div className="episode-details">
      <div className="episode-details-hero">
        {artworkUrl && !artFailed ? (
          <img
            className="episode-details-art"
            src={artworkUrl}
            alt=""
            onError={() => setArtFailed(true)}
          />
        ) : (
          <div className="episode-details-art episode-details-art-placeholder">
            <IconMusic size={24} />
          </div>
        )}

        <div className="episode-details-heading">
          <h3 className="episode-details-title">{episode.title}</h3>
          <button
            type="button"
            className="episode-details-podcast"
            onClick={() => selectPodcast(episode.podcastId)}
            title={`Show episodes from ${episode.podcastTitle}`}
          >
            {episode.podcastTitle}
          </button>

          <div className="episode-details-meta">
            {seasonEpisodePill ? (
              <span className="episode-pill">{seasonEpisodePill}</span>
            ) : null}
            <span>{formatDate(episode.releaseDate)}</span>
            {episode.durationSecs ? (
              <>
                <span className="dot">·</span>
                <span>{formatDuration(episode.durationSecs)}</span>
              </>
            ) : null}
            {effectiveFileSize ? (
              <>
                <span className="dot">·</span>
                <span>{formatBytes(effectiveFileSize)}</span>
              </>
            ) : null}
          </div>
        </div>
      </div>

      <div className="episode-details-actions">
        <button
          type="button"
          className="button button-primary button-small"
          disabled={!playable}
          onClick={() => onPlay(episode)}
        >
          {isPlayingThis ? <IconPauseFilled size={13} /> : <IconPlayFilled size={13} />}
          <span>{isPlayingThis ? 'Pause' : 'Play'}</span>
        </button>

        <button
          type="button"
          className="button button-small"
          onClick={() =>
            void addNextToQueue(episode.id)
              .then(() => showToast('Added to Play Next', 'success'))
              .catch((err: Error) => showToast(err.message, 'error'))
          }
          title="Play Next"
        >
          <IconListMusic size={14} />
          <span>Play Next</span>
        </button>

        <button
          type="button"
          className="button button-small"
          onClick={() =>
            void addToQueue(episode.id)
              .then(() => showToast('Added to Up Next', 'success'))
              .catch((err: Error) => showToast(err.message, 'error'))
          }
          title="Add to Up Next"
        >
          <IconPlus size={14} />
          <span>Queue</span>
        </button>

        <button
          type="button"
          className={`icon-button${episode.favorite ? ' is-starred' : ''}`}
          onClick={() => void handleToggleFavorite()}
          title={episode.favorite ? 'Remove from Favorites' : 'Add to Favorites'}
          aria-label={episode.favorite ? 'Remove from Favorites' : 'Add to Favorites'}
          aria-pressed={episode.favorite}
        >
          {episode.favorite ? <IconStarFilled size={15} /> : <IconStar size={15} />}
        </button>

        <button
          type="button"
          className="icon-button"
          onClick={() => void handleDownloadAction()}
          disabled={episode.downloadState === 'none' && !episode.mediaUrl}
          title={detailsDownloadLabel(episode.downloadState)}
          aria-label={detailsDownloadLabel(episode.downloadState)}
        >
          {detailsDownloadIcon(episode.downloadState)}
        </button>

        {canReveal ? (
          <button
            type="button"
            className="button button-small"
            onClick={() => void handleReveal()}
            title={revealLabel}
          >
            <IconFolderOpen size={14} />
            <span>{revealLabel}</span>
          </button>
        ) : null}
      </div>

      {chapters.length > 0 ? (
        <section className="details-section">
          <h4 className="details-section-title">
            <IconChapters size={14} />
            <span>Chapters ({chapters.length})</span>
          </h4>
          <ul className="details-chapters">
            {chapters.map((chapter, idx) => {
              const nextStart = chapters[idx + 1]?.startSecs ?? Infinity
              const isActive =
                isCurrentEpisode && position >= chapter.startSecs && position < nextStart
              return (
                <li key={chapter.id}>
                  <button
                    type="button"
                    className={`details-chapter-row${isActive ? ' is-active' : ''}`}
                    onClick={() => handleJumpToSeconds(chapter.startSecs)}
                  >
                    <span className="details-chapter-time">
                      {formatDuration(chapter.startSecs)}
                    </span>
                    <span className="details-chapter-title truncate">{chapter.title}</span>
                  </button>
                </li>
              )
            })}
          </ul>
        </section>
      ) : null}

      <section className="details-section">
        <h4 className="details-section-title">Show Notes</h4>
        {loading && !descriptionHtml && !descriptionText ? (
          <p className="details-muted">Loading show notes…</p>
        ) : descriptionHtml ? (
          <div className="show-notes">
            <SanitizedShowNotes
              html={descriptionHtml}
              onSeekTimestamp={handleJumpToSeconds}
            />
          </div>
        ) : descriptionText ? (
          <div className="show-notes">
            <PlainShowNotes text={descriptionText} onSeekTimestamp={handleJumpToSeconds} />
          </div>
        ) : (
          <p className="details-muted">No show notes available for this episode.</p>
        )}
      </section>
    </div>
  )
}

function formatSeasonEpisode(
  season: number | null,
  episode: number | null
): string | null {
  if (season != null && episode != null) return `S${season} · E${episode}`
  if (season != null) return `S${season}`
  if (episode != null) return `E${episode}`
  return null
}

function detailsDownloadLabel(state: Episode['downloadState']): string {
  switch (state) {
    case 'done':
      return 'Delete download…'
    case 'downloading':
      return 'Pause download'
    case 'paused':
      return 'Resume download'
    case 'queued':
      return 'Cancel download'
    case 'error':
      return 'Retry download'
    default:
      return 'Download episode'
  }
}

function detailsDownloadIcon(state: Episode['downloadState']): React.JSX.Element {
  switch (state) {
    case 'done':
      return <IconTrash size={15} />
    case 'downloading':
      return <IconPause size={15} />
    case 'paused':
      return <IconPlay size={15} />
    case 'queued':
      return <IconX size={15} />
    case 'error':
      return <IconRotateCcw size={15} />
    default:
      return <IconDownload size={15} />
  }
}

/* -------------------------------------------------------------------------- */
/* Safe HTML Show-Notes Sanitizer + Clickable Timestamps                      */
/* -------------------------------------------------------------------------- */

const DROPPED_TAGS = new Set([
  'script',
  'style',
  'iframe',
  'object',
  'embed',
  'noscript',
  'template',
  'svg',
  'math',
  'head',
  'form',
  'input',
  'button',
  'textarea',
  'select',
  'option',
  'img',
  'picture',
  'video',
  'audio',
  'source',
  'canvas',
  'link',
  'meta',
  'base'
])

const ALLOWED_TAGS = new Set([
  'p',
  'br',
  'ul',
  'ol',
  'li',
  'strong',
  'b',
  'em',
  'i',
  'code',
  'pre',
  'blockquote',
  'h3',
  'h4',
  'hr'
])

const TIMESTAMP_RE = /\b(\d{1,2}):([0-5]\d)(?::([0-5]\d))?\b/g
const PLAIN_URL_RE = /(https?:\/\/[^\s<>()]+[^\s<>().,;!?'"`])/gi

function safeHttpHref(raw: string | null): string | null {
  if (!raw) return null
  try {
    const parsed = new URL(raw.trim())
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString()
    }
  } catch {
    // Ignore malformed or relative URLs.
  }
  return null
}

function parseTimestampSeconds(
  first: string,
  second: string,
  third: string | undefined
): number {
  const a = Number.parseInt(first, 10)
  const b = Number.parseInt(second, 10)
  if (third !== undefined) {
    const c = Number.parseInt(third, 10)
    return a * 3600 + b * 60 + c
  }
  return a * 60 + b
}

function linkifyTimestamps(
  text: string,
  keyPrefix: string,
  onSeekTimestamp: (seconds: number) => void
): ReactNode {
  TIMESTAMP_RE.lastIndex = 0
  const nodes: ReactNode[] = []
  let lastIndex = 0
  let match: RegExpExecArray | null

  while ((match = TIMESTAMP_RE.exec(text)) !== null) {
    const [full, p1, p2, p3] = match
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index))
    }
    const seconds = parseTimestampSeconds(p1, p2, p3)
    nodes.push(
      <button
        key={`${keyPrefix}-ts-${match.index}`}
        type="button"
        className="timestamp-link"
        onClick={() => onSeekTimestamp(seconds)}
        title={`Jump to ${full}`}
      >
        {full}
      </button>
    )
    lastIndex = match.index + full.length
  }

  if (nodes.length === 0) return text
  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex))
  }
  return nodes
}

function SanitizedShowNotes({
  html,
  onSeekTimestamp
}: {
  html: string
  onSeekTimestamp: (seconds: number) => void
}): React.JSX.Element {
  const rendered = useMemo(() => {
    const doc = new DOMParser().parseFromString(html, 'text/html')

    const walk = (node: ChildNode, key: string, inLink: boolean): ReactNode => {
      if (node.nodeType === Node.TEXT_NODE) {
        const text = node.textContent ?? ''
        if (!text) return null
        return inLink ? text : linkifyTimestamps(text, key, onSeekTimestamp)
      }

      if (node.nodeType !== Node.ELEMENT_NODE) return null
      const el = node as Element
      const tag = el.tagName.toLowerCase()

      if (DROPPED_TAGS.has(tag)) return null
      if (tag === 'br') return <br key={key} />
      if (tag === 'hr') return <hr key={key} />

      const childNodes = Array.from(el.childNodes)

      if (tag === 'a') {
        const safeHref = safeHttpHref(el.getAttribute('href'))
        const children = childNodes.map((child, i) => walk(child, `${key}-${i}`, true))
        if (!safeHref) {
          return <Fragment key={key}>{children}</Fragment>
        }
        return (
          <a
            key={key}
            href={safeHref}
            rel="noopener noreferrer"
            title={safeHref}
            onClick={(event) => {
              event.preventDefault()
              void window.api.openExternal(safeHref)
            }}
          >
            {children}
          </a>
        )
      }

      const children = childNodes.map((child, i) => walk(child, `${key}-${i}`, inLink))

      if (tag === 'h1' || tag === 'h2') return <h3 key={key}>{children}</h3>
      if (tag === 'h5' || tag === 'h6') return <h4 key={key}>{children}</h4>
      if (tag === 'div' || tag === 'section' || tag === 'article') {
        return <div key={key}>{children}</div>
      }

      if (ALLOWED_TAGS.has(tag)) {
        switch (tag) {
          case 'p':
            return <p key={key}>{children}</p>
          case 'ul':
            return <ul key={key}>{children}</ul>
          case 'ol':
            return <ol key={key}>{children}</ol>
          case 'li':
            return <li key={key}>{children}</li>
          case 'strong':
            return <strong key={key}>{children}</strong>
          case 'b':
            return <b key={key}>{children}</b>
          case 'em':
            return <em key={key}>{children}</em>
          case 'i':
            return <i key={key}>{children}</i>
          case 'code':
            return <code key={key}>{children}</code>
          case 'pre':
            return <pre key={key}>{children}</pre>
          case 'blockquote':
            return <blockquote key={key}>{children}</blockquote>
          case 'h3':
            return <h3 key={key}>{children}</h3>
          case 'h4':
            return <h4 key={key}>{children}</h4>
          default:
            return <Fragment key={key}>{children}</Fragment>
        }
      }

      return <Fragment key={key}>{children}</Fragment>
    }

    return Array.from(doc.body.childNodes).map((child, idx) => walk(child, `sn-${idx}`, false))
  }, [html, onSeekTimestamp])

  return <>{rendered}</>
}

function PlainShowNotes({
  text,
  onSeekTimestamp
}: {
  text: string
  onSeekTimestamp: (seconds: number) => void
}): React.JSX.Element {
  const paragraphs = useMemo(() => text.split(/\n{2,}/), [text])

  const renderLine = (line: string, lineKey: string): ReactNode => {
    PLAIN_URL_RE.lastIndex = 0
    const parts: ReactNode[] = []
    let lastIndex = 0
    let match: RegExpExecArray | null

    while ((match = PLAIN_URL_RE.exec(line)) !== null) {
      if (match.index > lastIndex) {
        parts.push(
          <Fragment key={`${lineKey}-t-${lastIndex}`}>
            {linkifyTimestamps(line.slice(lastIndex, match.index), `${lineKey}-${lastIndex}`, onSeekTimestamp)}
          </Fragment>
        )
      }
      const url = safeHttpHref(match[0])
      if (url) {
        parts.push(
          <a
            key={`${lineKey}-u-${match.index}`}
            href={url}
            rel="noopener noreferrer"
            title={url}
            onClick={(event) => {
              event.preventDefault()
              void window.api.openExternal(url)
            }}
          >
            {match[0]}
          </a>
        )
      } else {
        parts.push(match[0])
      }
      lastIndex = match.index + match[0].length
    }

    if (lastIndex < line.length) {
      parts.push(
        <Fragment key={`${lineKey}-t-${lastIndex}`}>
          {linkifyTimestamps(line.slice(lastIndex), `${lineKey}-${lastIndex}`, onSeekTimestamp)}
        </Fragment>
      )
    }

    return parts
  }

  return (
    <>
      {paragraphs.map((para, pIdx) => {
        const lines = para.split('\n')
        return (
          <p key={`p-${pIdx}`}>
            {lines.map((line, lIdx) => (
              <Fragment key={`p-${pIdx}-l-${lIdx}`}>
                {lIdx > 0 ? <br /> : null}
                {renderLine(line, `p-${pIdx}-l-${lIdx}`)}
              </Fragment>
            ))}
          </p>
        )
      })}
    </>
  )
}
