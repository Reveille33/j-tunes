import { useEffect, useRef, useState } from 'react'
import { usePodcastStore } from '../../state/podcastStore'
import { useUiStore } from '../../state/uiStore'
import { formatDate } from '../../utils/format'
import {
  IconCheckCircle,
  IconCircle,
  IconDownload,
  IconExternalLink,
  IconInfo,
  IconMoreHorizontal,
  IconMusic,
  IconRefresh,
  IconTrash
} from '../Icons'
import type { Podcast } from '@shared/types'

export interface PodcastDetailProps {
  podcast: Podcast
  checking?: boolean
  onCheckUpdates: (podcastId: number) => void
  onUnsubscribe: (podcastId: number) => void
  onChanged: () => void
}

function isHttpUrl(url: string | null | undefined): url is string {
  if (!url) return false
  return /^https?:\/\//i.test(url.trim())
}

/**
 * Header shown above the episode list when a single podcast is selected.
 *
 * Displays artwork, expandable description, primary feed actions, and a
 * dismissible overflow menu for bulk and external actions.
 */
export function PodcastDetail({
  podcast,
  checking = false,
  onCheckUpdates,
  onUnsubscribe,
  onChanged
}: PodcastDetailProps): React.JSX.Element {
  const updatePodcast = usePodcastStore((s) => s.updatePodcast)
  const showToast = useUiStore((s) => s.showToast)

  const [busy, setBusy] = useState(false)
  const [queueingAll, setQueueingAll] = useState(false)
  const [descExpanded, setDescExpanded] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const [artFailed, setArtFailed] = useState(false)

  const menuContainerRef = useRef<HTMLDivElement>(null)

  const isLocalImport = podcast.feedUrl.startsWith('import://')
  const hasFeedUrl = isHttpUrl(podcast.feedUrl)
  const hasWebsite = isHttpUrl(podcast.link)
  const descriptionLong = Boolean(podcast.description && podcast.description.length > 180)

  useEffect(() => {
    setDescExpanded(false)
    setMenuOpen(false)
    setArtFailed(false)
  }, [podcast.id])

  // Close overflow menu on outside click or Escape.
  useEffect(() => {
    if (!menuOpen) return

    const onMouseDown = (event: MouseEvent): void => {
      if (
        menuContainerRef.current &&
        !menuContainerRef.current.contains(event.target as Node)
      ) {
        setMenuOpen(false)
      }
    }

    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.preventDefault()
        setMenuOpen(false)
      }
    }

    document.addEventListener('mousedown', onMouseDown, true)
    window.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('mousedown', onMouseDown, true)
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [menuOpen])

  const toggleAutoDownload = async () => {
    const next = !podcast.autoDownload
    updatePodcast({ ...podcast, autoDownload: next })
    try {
      await window.api.setAutoDownload(podcast.id, next)
    } catch (error) {
      updatePodcast(podcast)
      showToast((error as Error).message, 'error')
    }
  }

  /** Queues every not-yet-downloaded episode of this podcast. */
  const downloadAll = async () => {
    setMenuOpen(false)
    setQueueingAll(true)
    try {
      await window.api.enqueuePodcastDownloads(podcast.id)
      showToast('Queued every undownloaded episode', 'success')
    } catch (error) {
      showToast((error as Error).message, 'error')
    } finally {
      setQueueingAll(false)
    }
  }

  const markAll = async (played: boolean) => {
    setMenuOpen(false)
    setBusy(true)
    try {
      await window.api.setPlayedMany({
        podcastId: podcast.id,
        played,
        onlyUnplayed: played
      })
      showToast(
        played ? 'Marked all episodes as played' : 'Marked all episodes as unplayed',
        'success'
      )
      onChanged()
    } catch (error) {
      showToast((error as Error).message, 'error')
    } finally {
      setBusy(false)
    }
  }

  const copyFeedUrl = async () => {
    setMenuOpen(false)
    try {
      await navigator.clipboard.writeText(podcast.feedUrl)
      showToast('Feed URL copied to clipboard', 'success')
    } catch (error) {
      showToast((error as Error).message, 'error')
    }
  }

  const openWebsite = async () => {
    setMenuOpen(false)
    if (!podcast.link) return
    try {
      await window.api.openExternal(podcast.link)
    } catch (error) {
      showToast((error as Error).message, 'error')
    }
  }

  return (
    <section className="podcast-detail">
      {podcast.artworkUrl && !artFailed ? (
        <img
          className="podcast-art"
          src={podcast.artworkUrl}
          alt=""
          onError={() => setArtFailed(true)}
        />
      ) : (
        <div className="podcast-art podcast-art-placeholder" aria-hidden="true">
          <IconMusic size={32} />
        </div>
      )}

      <div className="podcast-detail-body">
        <h2 className="podcast-detail-title">{podcast.title}</h2>

        <div className="podcast-detail-meta">
          {podcast.author ? (
            <>
              <span>{podcast.author}</span>
              <span className="dot">·</span>
            </>
          ) : null}
          <span>
            {podcast.episodeCount.toLocaleString()}{' '}
            {podcast.episodeCount === 1 ? 'episode' : 'episodes'}
          </span>
          {podcast.lastCheckedAt ? (
            <>
              <span className="dot">·</span>
              <span>Checked {formatDate(podcast.lastCheckedAt)}</span>
            </>
          ) : null}
        </div>

        {podcast.description ? (
          <div className="podcast-detail-desc-wrap">
            <p
              className={`podcast-detail-description${descExpanded ? ' is-expanded' : ''}`}
              onClick={descriptionLong ? () => setDescExpanded((v) => !v) : undefined}
            >
              {podcast.description}
            </p>
            {descriptionLong ? (
              <button
                type="button"
                className="podcast-detail-desc-toggle"
                onClick={() => setDescExpanded((v) => !v)}
              >
                {descExpanded ? 'Show less' : 'Show more'}
              </button>
            ) : null}
          </div>
        ) : null}

        <div className="podcast-detail-actions">
          {!isLocalImport ? (
            <button
              type="button"
              className="button title-bar-update-btn"
              onClick={() => onCheckUpdates(podcast.id)}
              disabled={checking}
            >
              <IconRefresh size={14} className={checking ? 'is-spinning' : undefined} />
              <span>{checking ? 'Checking…' : 'Check for Updates'}</span>
            </button>
          ) : null}

          {!isLocalImport ? (
            <label className="podcast-toggle">
              <input
                type="checkbox"
                checked={podcast.autoDownload}
                onChange={() => void toggleAutoDownload()}
              />
              <span>Auto-download</span>
            </label>
          ) : null}

          <div className="podcast-detail-overflow" ref={menuContainerRef}>
            <button
              type="button"
              className="icon-button podcast-detail-more-btn"
              onClick={() => setMenuOpen((open) => !open)}
              title="More podcast actions"
              aria-label="More podcast actions"
              aria-haspopup="menu"
              aria-expanded={menuOpen}
            >
              <IconMoreHorizontal size={16} />
            </button>

            {menuOpen ? (
              <div className="podcast-detail-menu" role="menu" aria-label="Podcast actions">
                <button
                  type="button"
                  className="context-menu-item"
                  role="menuitem"
                  disabled={busy}
                  onClick={() => void markAll(true)}
                >
                  <span className="context-menu-icon">
                    <IconCheckCircle size={15} />
                  </span>
                  <span>Mark all played</span>
                </button>

                <button
                  type="button"
                  className="context-menu-item"
                  role="menuitem"
                  disabled={busy}
                  onClick={() => void markAll(false)}
                >
                  <span className="context-menu-icon">
                    <IconCircle size={15} />
                  </span>
                  <span>Mark all unplayed</span>
                </button>

                {!isLocalImport ? (
                  <button
                    type="button"
                    className="context-menu-item"
                    role="menuitem"
                    disabled={queueingAll}
                    onClick={() => void downloadAll()}
                  >
                    <span className="context-menu-icon">
                      <IconDownload size={15} />
                    </span>
                    <span>{queueingAll ? 'Queueing…' : 'Download all'}</span>
                  </button>
                ) : null}

                {hasFeedUrl || hasWebsite ? (
                  <div className="context-menu-separator" role="separator" />
                ) : null}

                {hasFeedUrl ? (
                  <button
                    type="button"
                    className="context-menu-item"
                    role="menuitem"
                    onClick={() => void copyFeedUrl()}
                  >
                    <span className="context-menu-icon">
                      <IconInfo size={15} />
                    </span>
                    <span>Copy feed URL</span>
                  </button>
                ) : null}

                {hasWebsite ? (
                  <button
                    type="button"
                    className="context-menu-item"
                    role="menuitem"
                    onClick={() => void openWebsite()}
                  >
                    <span className="context-menu-icon">
                      <IconExternalLink size={15} />
                    </span>
                    <span>Open website</span>
                  </button>
                ) : null}

                <div className="context-menu-separator" role="separator" />

                <button
                  type="button"
                  className="context-menu-item context-menu-item-danger"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false)
                    onUnsubscribe(podcast.id)
                  }}
                >
                  <span className="context-menu-icon">
                    <IconTrash size={15} />
                  </span>
                  <span>Unsubscribe…</span>
                </button>
              </div>
            ) : null}
          </div>
        </div>
      </div>
    </section>
  )
}
