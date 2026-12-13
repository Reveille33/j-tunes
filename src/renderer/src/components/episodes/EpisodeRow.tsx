import { memo, useEffect, useRef, useState } from 'react'
import { useUiStore } from '../../state/uiStore'
import { useEpisodeStore } from '../../state/episodeStore'
import { usePlayerStore } from '../../state/playerStore'
import { useDownloadStore } from '../../state/downloadStore'
import { useQueueStore } from '../../state/queueStore'
import { formatDate, formatDuration } from '../../utils/format'
import { episodeDescriptionDisplay } from '@shared/descriptionDisplay'
import { searchSnippet } from '@shared/searchText'
import {
  IconCheck,
  IconCheckCircle,
  IconCircle,
  IconDownload,
  IconFolder,
  IconInfo,
  IconListMusic,
  IconMoreHorizontal,
  IconMusic,
  IconPause,
  IconPauseFilled,
  IconPlay,
  IconPlayFilled,
  IconRotateCcw,
  IconStar,
  IconStarFilled,
  IconTrash,
  IconX
} from '../Icons'
import type { DownloadState, Episode } from '@shared/types'

export interface EpisodeRowProps {
  episode: Episode
  onPlay: (episode: Episode) => void
  onSelect?: (episodeId: number, shiftKey: boolean) => void
  onRequestDeleteDownload?: (episode: Episode) => void
  /** When set, the row can drop this episode from the open playlist. */
  onRemove?: () => void
}

/**
 * A single row in the virtualised episode list.
 *
 * Subscribes granularly to player and download state so only the active
 * episode(s) re-render during playback or download progress updates.
 */
export const EpisodeRow = memo(function EpisodeRow({
  episode,
  onPlay,
  onSelect,
  onRequestDeleteDownload,
  onRemove
}: EpisodeRowProps) {
  const isCurrentEpisode = usePlayerStore((s) => s.episodeId === episode.id)
  const isPlaying = usePlayerStore((s) => s.episodeId === episode.id && s.playing)
  const downloadItem = useDownloadStore((s) => s.items[episode.id])
  const hasAnySelection = useUiStore((s) => s.selectedEpisodeIds.size > 0)

  const descriptionsVisible = useUiStore((s) => s.descriptionsVisible)
  const searchTerm = useUiStore((s) => s.searchTerm)
  const descriptionsFull = useUiStore((s) => s.descriptionsFull)
  const expanded = useUiStore((s) => s.expandedEpisodes.has(episode.id))
  const toggleEpisodeExpanded = useUiStore((s) => s.toggleEpisodeExpanded)
  const showToast = useUiStore((s) => s.showToast)
  const selected = useUiStore((s) => s.selectedEpisodeIds.has(episode.id))
  const toggleSelected = useUiStore((s) => s.toggleEpisodeSelected)
  const openContextMenu = useUiStore((s) => s.openContextMenu)
  const openEpisodeDetails = useUiStore((s) => s.openEpisodeDetails)

  const patchEpisode = useEpisodeStore((s) => s.patchEpisode)
  const addToQueue = useQueueStore((s) => s.add)

  const artworkUrl = episode.artworkUrl ?? episode.podcastArtworkUrl
  const [artFailed, setArtFailed] = useState(false)
  const shiftKeyRef = useRef(false)

  useEffect(() => {
    setArtFailed(false)
  }, [artworkUrl])

  const effectiveDownloadState: DownloadState = downloadItem?.state ?? episode.downloadState
  const effectiveDownloadError = downloadItem?.error ?? episode.downloadError
  const isDownloaded = effectiveDownloadState === 'done'
  const descriptionMode = episodeDescriptionDisplay(descriptionsVisible, descriptionsFull, expanded)
  const snippet = searchTerm.trim() ? searchSnippet(episode, searchTerm) : null
  const isExpanded = descriptionMode === 'capped' || descriptionMode === 'full'
  const playable = isDownloaded || episode.isImported || Boolean(episode.mediaUrl)

  const showPlayProgress = episode.playPosition > 0 && !episode.played
  const playPercent =
    showPlayProgress && episode.durationSecs && episode.durationSecs > 0
      ? Math.min(100, Math.max(0, Math.round((episode.playPosition / episode.durationSecs) * 100)))
      : null

  const showDownloadProgress =
    downloadItem !== undefined &&
    (downloadItem.state === 'downloading' ||
      downloadItem.state === 'queued' ||
      downloadItem.state === 'paused')
  const downloadPercent = showDownloadProgress
    ? Math.max(0, Math.min(100, Math.round(downloadItem.progress * 100)))
    : 0

  const handlePlay = () => {
    if (!playable) {
      showToast('This episode has no playable audio', 'info')
      return
    }
    onPlay(episode)
  }

  const handleTogglePlayed = async () => {
    const played = !episode.played
    const prevPosition = episode.playPosition
    patchEpisode(episode.id, { played, playPosition: 0 })
    try {
      await window.api.setPlayed(episode.id, played)
    } catch (error) {
      patchEpisode(episode.id, { played: !played, playPosition: prevPosition })
      showToast((error as Error).message, 'error')
    }
  }

  const handleToggleFavorite = async () => {
    const next = !episode.favorite
    patchEpisode(episode.id, { favorite: next })
    try {
      await window.api.setFavorite(episode.id, next)
    } catch (error) {
      patchEpisode(episode.id, { favorite: !next })
      showToast((error as Error).message, 'error')
    }
  }

  const handleDownload = async () => {
    const state = effectiveDownloadState
    try {
      if (state === 'done') {
        if (onRequestDeleteDownload) {
          onRequestDeleteDownload(episode)
          return
        }
        await window.api.deleteDownload(episode.id, 'trash')
        patchEpisode(episode.id, {
          downloadState: 'none',
          filePath: null,
          fileSize: null
        })
        showToast('Download removed', 'success')
        return
      }
      if (state === 'downloading') {
        patchEpisode(episode.id, { downloadState: 'paused' })
        await window.api.pauseDownload(episode.id)
        return
      }
      if (state === 'paused') {
        patchEpisode(episode.id, { downloadState: 'queued', downloadError: null })
        await window.api.resumeDownload(episode.id)
        return
      }
      if (state === 'error') {
        patchEpisode(episode.id, {
          downloadState: 'queued',
          downloadError: null,
          filePath: null,
          fileSize: null
        })
        await window.api.redownloadEpisode(episode.id)
        return
      }
      if (state === 'queued') {
        patchEpisode(episode.id, { downloadState: 'none', downloadError: null })
        await window.api.cancelDownload(episode.id)
        return
      }
      if (!episode.mediaUrl) {
        showToast('This episode has no downloadable media URL', 'info')
        return
      }
      patchEpisode(episode.id, { downloadState: 'queued', downloadError: null })
      await window.api.enqueueDownload(episode.id)
    } catch (error) {
      showToast((error as Error).message, 'error')
    }
  }

  const handleCancelDownload = async () => {
    try {
      patchEpisode(episode.id, { downloadState: 'none', downloadError: null })
      await window.api.cancelDownload(episode.id)
    } catch (error) {
      showToast((error as Error).message, 'error')
    }
  }

  const handleQueue = async () => {
    try {
      await addToQueue(episode.id)
      showToast('Added to Up Next', 'success')
    } catch (error) {
      showToast((error as Error).message, 'error')
    }
  }

  const handleMoreClick = (event: React.MouseEvent<HTMLButtonElement>) => {
    event.stopPropagation()
    const rect = event.currentTarget.getBoundingClientRect()
    openContextMenu({
      x: rect.left,
      y: rect.bottom + 4,
      kind: 'episode',
      episode
    })
  }

  const actionsAlwaysVisible =
    effectiveDownloadState === 'queued' ||
    effectiveDownloadState === 'downloading' ||
    effectiveDownloadState === 'paused' ||
    effectiveDownloadState === 'error'

  const rowClassName = [
    'episode-row',
    episode.played ? 'is-played' : '',
    isCurrentEpisode ? 'is-playing' : '',
    selected ? 'is-selected' : '',
    hasAnySelection ? 'has-selection' : ''
  ]
    .filter(Boolean)
    .join(' ')

  return (
    <div
      className={rowClassName}
      onContextMenu={(event) => {
        event.preventDefault()
        openContextMenu({
          x: event.clientX,
          y: event.clientY,
          kind: 'episode',
          episode
        })
      }}
    >
      <label className="episode-row-select" onClick={(event) => event.stopPropagation()}>
        <input
          type="checkbox"
          checked={selected}
          onClick={(event) => {
            shiftKeyRef.current = event.shiftKey
          }}
          onChange={() => {
            const shiftKey = shiftKeyRef.current
            shiftKeyRef.current = false
            if (onSelect) {
              onSelect(episode.id, shiftKey)
            } else {
              toggleSelected(episode.id)
            }
          }}
          aria-label={selected ? 'Deselect episode' : 'Select episode'}
        />
      </label>

      <button
        type="button"
        className="episode-row-play"
        onClick={handlePlay}
        aria-label={isPlaying ? `Pause ${episode.title}` : `Play ${episode.title}`}
        title={isPlaying ? 'Pause' : isDownloaded || episode.isImported ? 'Play' : 'Stream'}
      >
        {isPlaying ? (
          <IconPauseFilled size={13} />
        ) : episode.played && !isCurrentEpisode ? (
          <IconCheck size={14} className="icon-play-done" />
        ) : (
          <IconPlayFilled size={13} />
        )}
      </button>

      {artworkUrl && !artFailed ? (
        <img
          className="episode-row-art"
          src={artworkUrl}
          alt=""
          loading="lazy"
          decoding="async"
          onError={() => setArtFailed(true)}
        />
      ) : (
        <div className="episode-row-art episode-row-art-placeholder" aria-hidden="true">
          <IconMusic size={16} />
        </div>
      )}

      <div className="episode-row-main">
        <div className="episode-row-title" title={episode.title}>
          {episode.title}
        </div>

        <div className="episode-row-meta">
          <span className="episode-row-podcast" title={episode.podcastTitle}>
            {episode.podcastTitle}
          </span>
          <span className="dot">·</span>
          <span>{formatDate(episode.releaseDate)}</span>
          {episode.durationSecs ? (
            <>
              <span className="dot">·</span>
              <span>{formatDuration(episode.durationSecs)}</span>
            </>
          ) : null}
          {episode.isImported ? (
            <span className="episode-badge-local" title="Imported local file">
              <IconFolder size={11} />
            </span>
          ) : isDownloaded ? (
            <span className="episode-badge-local" title="Downloaded">
              <IconCheck size={11} />
            </span>
          ) : null}
          {showPlayProgress ? (
            <>
              <span className="dot">·</span>
              <span className="episode-row-progress">
                {formatDuration(episode.playPosition)} played
              </span>
            </>
          ) : null}
        </div>

        {snippet ? (
          <p className="episode-search-snippet">
            <span className="episode-search-snippet-label">
              {snippet.source === 'notes' ? 'Notes' : 'File'}
            </span>
            {snippet.truncatedStart ? '…' : ''}
            {snippet.before}
            <mark>{snippet.match}</mark>
            {snippet.after}
            {snippet.truncatedEnd ? '…' : ''}
          </p>
        ) : null}

        {showPlayProgress && playPercent !== null ? (
          <div className="episode-row-progress-bar" aria-hidden="true">
            <div className="episode-row-progress-fill" style={{ width: `${playPercent}%` }} />
          </div>
        ) : null}

        {showDownloadProgress ? (
          <div className="episode-row-download-progress">
            <div className="episode-row-download-track" aria-hidden="true">
              <div
                className={`episode-row-download-fill is-${downloadItem.state}`}
                style={{ width: `${downloadPercent}%` }}
              />
            </div>
            <span className="episode-row-download-pct">
              {downloadItem.state === 'queued'
                ? 'Queued'
                : downloadItem.state === 'paused'
                  ? `Paused · ${downloadPercent}%`
                  : `${downloadPercent}%`}
            </span>
          </div>
        ) : null}

        {descriptionMode !== 'hidden' && episode.description ? (
          <div
            className={`episode-row-description${isExpanded ? ' is-expanded' : ''}${
              descriptionMode === 'full' ? ' is-full' : ''
            }`}
            onClick={(event) => {
              event.stopPropagation()
              toggleEpisodeExpanded(episode.id)
            }}
            role="button"
            tabIndex={0}
            onKeyDown={(event) => {
              if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault()
                toggleEpisodeExpanded(episode.id)
              }
            }}
            title={isExpanded ? undefined : 'Click to expand'}
          >
            {descriptionMode === 'full' ? (
              <div className="episode-row-description-full is-full">{episode.description}</div>
            ) : isExpanded ? (
              <div className="episode-row-description-full">{episode.description}</div>
            ) : (
              <div className="description-brief">{episode.description}</div>
            )}
          </div>
        ) : null}
      </div>

      <div className={`episode-row-actions${actionsAlwaysVisible ? ' is-visible' : ''}`}>
        {onRemove ? (
          <button
            type="button"
            className="icon-button"
            onClick={onRemove}
            title="Remove from playlist"
            aria-label="Remove from playlist"
          >
            <IconX size={15} />
          </button>
        ) : null}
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
          onClick={() => void handleQueue()}
          title="Add to Up Next"
          aria-label="Add to Up Next"
        >
          <IconListMusic size={15} />
        </button>

        <button
          type="button"
          className="icon-button"
          onClick={() => void handleTogglePlayed()}
          title={episode.played ? 'Mark as unplayed' : 'Mark as played'}
          aria-label={episode.played ? 'Mark as unplayed' : 'Mark as played'}
          aria-pressed={episode.played}
        >
          {episode.played ? <IconCheckCircle size={15} /> : <IconCircle size={15} />}
        </button>

        <button
          type="button"
          className="icon-button"
          onClick={() => void handleDownload()}
          disabled={effectiveDownloadState === 'none' && !episode.mediaUrl}
          title={downloadButtonTitle(effectiveDownloadState, effectiveDownloadError)}
          aria-label={downloadButtonTitle(effectiveDownloadState, effectiveDownloadError)}
        >
          {downloadButtonIcon(effectiveDownloadState)}
        </button>

        {effectiveDownloadState === 'downloading' || effectiveDownloadState === 'paused' ? (
          <button
            type="button"
            className="icon-button"
            onClick={() => void handleCancelDownload()}
            title="Cancel download"
            aria-label="Cancel download"
          >
            <IconX size={15} />
          </button>
        ) : null}

        <button
          type="button"
          className="icon-button"
          onClick={() => openEpisodeDetails(episode.id)}
          title="Episode details & show notes"
          aria-label="Episode details and show notes"
        >
          <IconInfo size={15} />
        </button>

        <button
          type="button"
          className="icon-button"
          onClick={handleMoreClick}
          title="More actions"
          aria-label="More actions"
          aria-haspopup="menu"
        >
          <IconMoreHorizontal size={15} />
        </button>
      </div>
    </div>
  )
})

function downloadButtonTitle(state: DownloadState, error: string | null): string {
  switch (state) {
    case 'done':
      return 'Delete download…'
    case 'downloading':
      return 'Pause download'
    case 'paused':
      return 'Resume download'
    case 'error':
      return error ? `Retry download: ${error}` : 'Retry download'
    case 'queued':
      return 'Cancel download'
    default:
      return 'Download'
  }
}

function downloadButtonIcon(state: DownloadState): React.JSX.Element {
  switch (state) {
    case 'done':
      return <IconTrash size={15} />
    case 'downloading':
      return <IconPause size={15} />
    case 'paused':
      return <IconPlay size={15} />
    case 'error':
      return <IconRotateCcw size={15} />
    case 'queued':
      return <IconX size={15} />
    default:
      return <IconDownload size={15} />
  }
}
