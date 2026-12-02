import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { openEpisodePlaylistMenu } from '../playlistActions'
import { useUiStore } from '../state/uiStore'
import { useEpisodeStore } from '../state/episodeStore'
import { usePodcastStore } from '../state/podcastStore'
import { usePlayerStore } from '../state/playerStore'
import { useQueueStore } from '../state/queueStore'
import {
  IconCheck,
  IconCheckCircle,
  IconCircle,
  IconDownload,
  IconExternalLink,
  IconFolderOpen,
  IconInfo,
  IconList,
  IconListMusic,
  IconPause,
  IconPlay,
  IconPlus,
  IconRefresh,
  IconRotateCcw,
  IconStar,
  IconStarFilled,
  IconTrash,
  IconX
} from './Icons'
import type { Episode } from '@shared/types'

export interface ContextMenuProps {
  onPlay: (episode: Episode) => void
  onRequestDeleteDownload: (episode: Episode) => void
  onCheckPodcastUpdates: (podcastId: number) => void
  onUnsubscribe: (podcastId: number) => void
  onLibraryChanged: () => void
}

/** Returns the platform-appropriate label for revealing a file in the OS file manager. */
export function getRevealLabel(platform = window.api.platform): string {
  if (platform === 'darwin') return 'Reveal in Finder'
  if (platform === 'win32') return 'Reveal in Explorer'
  return 'Show in Folder'
}

function isHttpUrl(url: string | null | undefined): url is string {
  if (!url) return false
  return /^https?:\/\//i.test(url.trim())
}

const VIEWPORT_PADDING = 8

/**
 * Floating right-click context menu for episodes and podcasts.
 *
 * Clamps itself to the viewport bounds on open and dismisses on outside click,
 * Escape, scroll, window blur, or resize.
 */
export function ContextMenu({
  onPlay,
  onRequestDeleteDownload,
  onCheckPodcastUpdates,
  onUnsubscribe,
  onLibraryChanged
}: ContextMenuProps): React.JSX.Element | null {
  const menu = useUiStore((s) => s.contextMenu)
  const closeContextMenu = useUiStore((s) => s.closeContextMenu)
  const openEpisodeDetails = useUiStore((s) => s.openEpisodeDetails)
  const showToast = useUiStore((s) => s.showToast)

  const liveEpisode = useEpisodeStore((s) =>
    menu?.kind === 'episode' ? s.episodes.find((e) => e.id === menu.episode.id) : undefined
  )
  const patchEpisode = useEpisodeStore((s) => s.patchEpisode)

  const livePodcast = usePodcastStore((s) =>
    menu?.kind === 'podcast' ? s.podcasts.find((p) => p.id === menu.podcast.id) : undefined
  )
  const updatePodcast = usePodcastStore((s) => s.updatePodcast)

  const currentEpisodeId = usePlayerStore((s) => s.episodeId)
  const playing = usePlayerStore((s) => s.playing)

  const addToQueue = useQueueStore((s) => s.add)
  const addNextToQueue = useQueueStore((s) => s.addNext)

  const menuRef = useRef<HTMLDivElement>(null)
  const [position, setPosition] = useState<{ left: number; top: number }>({ left: 0, top: 0 })

  // Clamp coordinates so the menu never overflows the right or bottom edge of the viewport.
  useLayoutEffect(() => {
    if (!menu) return
    const el = menuRef.current
    if (!el) {
      setPosition({ left: menu.x, top: menu.y })
      return
    }

    const rect = el.getBoundingClientRect()
    const maxLeft = Math.max(VIEWPORT_PADDING, window.innerWidth - rect.width - VIEWPORT_PADDING)
    const maxTop = Math.max(VIEWPORT_PADDING, window.innerHeight - rect.height - VIEWPORT_PADDING)
    const left = Math.max(VIEWPORT_PADDING, Math.min(menu.x, maxLeft))
    const top = Math.max(VIEWPORT_PADDING, Math.min(menu.y, maxTop))
    setPosition({ left, top })
  }, [menu])

  // Dismiss on outside click, Escape, scroll, window blur, or resize.
  useEffect(() => {
    if (!menu) return

    const onPointerDown = (event: MouseEvent): void => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        closeContextMenu()
      }
    }

    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.preventDefault()
        closeContextMenu()
      }
    }

    const onScroll = (event: Event): void => {
      if (menuRef.current && event.target instanceof Node && menuRef.current.contains(event.target)) {
        return
      }
      closeContextMenu()
    }

    const onBlur = (): void => closeContextMenu()
    const onResize = (): void => closeContextMenu()

    document.addEventListener('mousedown', onPointerDown, true)
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('scroll', onScroll, true)
    window.addEventListener('blur', onBlur)
    window.addEventListener('resize', onResize)

    return () => {
      document.removeEventListener('mousedown', onPointerDown, true)
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('scroll', onScroll, true)
      window.removeEventListener('blur', onBlur)
      window.removeEventListener('resize', onResize)
    }
  }, [menu, closeContextMenu])

  if (!menu) return null

  const revealLabel = getRevealLabel()

  const runAndClose = (action: () => void | Promise<void>) => {
    closeContextMenu()
    void Promise.resolve(action()).catch((error: unknown) => {
      const message = error instanceof Error ? error.message : 'Action failed'
      showToast(message, 'error')
    })
  }

  if (menu.kind === 'episode') {
    const episode = liveEpisode ?? menu.episode
    const isPlayingThis = currentEpisodeId === episode.id && playing
    const canReveal =
      episode.downloadState === 'done' || episode.isImported || Boolean(episode.filePath)
    const playable =
      episode.downloadState === 'done' || episode.isImported || Boolean(episode.mediaUrl)

    const handleTogglePlayed = async () => {
      const next = !episode.played
      const prevPosition = episode.playPosition
      patchEpisode(episode.id, { played: next, playPosition: 0 })
      try {
        await window.api.setPlayed(episode.id, next)
        onLibraryChanged()
      } catch (error) {
        patchEpisode(episode.id, { played: !next, playPosition: prevPosition })
        throw error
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
        throw error
      }
    }

    const handleReveal = async () => {
      const result = await window.api.revealEpisodeFile(episode.id)
      if (!result.ok) {
        showToast(result.message ?? 'File not found on disk', 'error')
      }
    }

    return (
      <div
        ref={menuRef}
        className="context-menu"
        role="menu"
        aria-label="Episode actions"
        style={{ left: `${position.left}px`, top: `${position.top}px` }}
        onContextMenu={(event) => event.preventDefault()}
      >
        <button
          type="button"
          className="context-menu-item"
          role="menuitem"
          disabled={!playable}
          onClick={() => runAndClose(() => onPlay(episode))}
        >
          <span className="context-menu-icon">
            {isPlayingThis ? <IconPause size={15} /> : <IconPlay size={15} />}
          </span>
          <span>{isPlayingThis ? 'Pause' : 'Play'}</span>
        </button>

        <button
          type="button"
          className="context-menu-item"
          role="menuitem"
          onClick={() =>
            runAndClose(async () => {
              await addNextToQueue(episode.id)
              showToast('Added to Play Next', 'success')
            })
          }
        >
          <span className="context-menu-icon">
            <IconListMusic size={15} />
          </span>
          <span>Play Next</span>
        </button>

        <button
          type="button"
          className="context-menu-item"
          role="menuitem"
          onClick={() =>
            runAndClose(async () => {
              await addToQueue(episode.id)
              showToast('Added to Up Next', 'success')
            })
          }
        >
          <span className="context-menu-icon">
            <IconPlus size={15} />
          </span>
          <span>Add to Up Next</span>
        </button>

        <button
          type="button"
          className="context-menu-item"
          role="menuitem"
          onClick={() => {
            const selected = useUiStore.getState().selectedEpisodeIds
            closeContextMenu()
            openEpisodePlaylistMenu(episode.id, selected)
          }}
        >
          <span className="context-menu-icon">
            <IconList size={15} />
          </span>
          <span>Add to playlist</span>
        </button>

        <div className="context-menu-separator" role="separator" />

        <button
          type="button"
          className="context-menu-item"
          role="menuitem"
          onClick={() => runAndClose(handleTogglePlayed)}
        >
          <span className="context-menu-icon">
            {episode.played ? <IconCircle size={15} /> : <IconCheckCircle size={15} />}
          </span>
          <span>{episode.played ? 'Mark as Unplayed' : 'Mark as Played'}</span>
        </button>

        <button
          type="button"
          className="context-menu-item"
          role="menuitem"
          onClick={() => runAndClose(handleToggleFavorite)}
        >
          <span className="context-menu-icon">
            {episode.favorite ? <IconStarFilled size={15} /> : <IconStar size={15} />}
          </span>
          <span>{episode.favorite ? 'Remove from Favorites' : 'Add to Favorites'}</span>
        </button>

        <div className="context-menu-separator" role="separator" />

        {episode.downloadState === 'none' ? (
          <button
            type="button"
            className="context-menu-item"
            role="menuitem"
            disabled={!episode.mediaUrl}
            onClick={() =>
              runAndClose(async () => {
                patchEpisode(episode.id, { downloadState: 'queued', downloadError: null })
                await window.api.enqueueDownload(episode.id)
              })
            }
          >
            <span className="context-menu-icon">
              <IconDownload size={15} />
            </span>
            <span>Download</span>
          </button>
        ) : null}

        {episode.downloadState === 'downloading' ? (
          <>
            <button
              type="button"
              className="context-menu-item"
              role="menuitem"
              onClick={() =>
                runAndClose(async () => {
                  patchEpisode(episode.id, { downloadState: 'paused' })
                  await window.api.pauseDownload(episode.id)
                })
              }
            >
              <span className="context-menu-icon">
                <IconPause size={15} />
              </span>
              <span>Pause download</span>
            </button>
            <button
              type="button"
              className="context-menu-item"
              role="menuitem"
              onClick={() =>
                runAndClose(async () => {
                  patchEpisode(episode.id, { downloadState: 'none', downloadError: null })
                  await window.api.cancelDownload(episode.id)
                })
              }
            >
              <span className="context-menu-icon">
                <IconX size={15} />
              </span>
              <span>Cancel download</span>
            </button>
          </>
        ) : null}

        {episode.downloadState === 'paused' ? (
          <>
            <button
              type="button"
              className="context-menu-item"
              role="menuitem"
              onClick={() =>
                runAndClose(async () => {
                  patchEpisode(episode.id, { downloadState: 'queued', downloadError: null })
                  await window.api.resumeDownload(episode.id)
                })
              }
            >
              <span className="context-menu-icon">
                <IconPlay size={15} />
              </span>
              <span>Resume download</span>
            </button>
            <button
              type="button"
              className="context-menu-item"
              role="menuitem"
              onClick={() =>
                runAndClose(async () => {
                  patchEpisode(episode.id, { downloadState: 'none', downloadError: null })
                  await window.api.cancelDownload(episode.id)
                })
              }
            >
              <span className="context-menu-icon">
                <IconX size={15} />
              </span>
              <span>Cancel download</span>
            </button>
          </>
        ) : null}

        {episode.downloadState === 'queued' ? (
          <button
            type="button"
            className="context-menu-item"
            role="menuitem"
            onClick={() =>
              runAndClose(async () => {
                patchEpisode(episode.id, { downloadState: 'none', downloadError: null })
                await window.api.cancelDownload(episode.id)
              })
            }
          >
            <span className="context-menu-icon">
              <IconX size={15} />
            </span>
            <span>Cancel download</span>
          </button>
        ) : null}

        {episode.downloadState === 'error' ? (
          <button
            type="button"
            className="context-menu-item"
            role="menuitem"
            onClick={() =>
              runAndClose(async () => {
                patchEpisode(episode.id, {
                  downloadState: 'queued',
                  downloadError: null,
                  filePath: null,
                  fileSize: null
                })
                await window.api.redownloadEpisode(episode.id)
              })
            }
          >
            <span className="context-menu-icon">
              <IconRotateCcw size={15} />
            </span>
            <span>Retry download</span>
          </button>
        ) : null}

        {episode.downloadState === 'done' ? (
          <button
            type="button"
            className="context-menu-item context-menu-item-danger"
            role="menuitem"
            onClick={() => runAndClose(() => onRequestDeleteDownload(episode))}
          >
            <span className="context-menu-icon">
              <IconTrash size={15} />
            </span>
            <span>Delete download…</span>
          </button>
        ) : null}

        {canReveal ? (
          <button
            type="button"
            className="context-menu-item"
            role="menuitem"
            onClick={() => runAndClose(handleReveal)}
          >
            <span className="context-menu-icon">
              <IconFolderOpen size={15} />
            </span>
            <span>{revealLabel}</span>
          </button>
        ) : null}

        <div className="context-menu-separator" role="separator" />

        <button
          type="button"
          className="context-menu-item"
          role="menuitem"
          onClick={() => runAndClose(() => openEpisodeDetails(episode.id))}
        >
          <span className="context-menu-icon">
            <IconInfo size={15} />
          </span>
          <span>Episode Details &amp; Show Notes</span>
        </button>
      </div>
    )
  }

  // Podcast context menu
  const podcast = livePodcast ?? menu.podcast
  const isLocalImport = podcast.feedUrl == null || podcast.feedUrl.startsWith('import://')
  const hasFeedUrl = isHttpUrl(podcast.feedUrl)
  const hasWebsite = isHttpUrl(podcast.link)

  return (
    <div
      ref={menuRef}
      className="context-menu"
      role="menu"
      aria-label="Podcast actions"
      style={{ left: `${position.left}px`, top: `${position.top}px` }}
      onContextMenu={(event) => event.preventDefault()}
    >
      {!isLocalImport ? (
        <button
          type="button"
          className="context-menu-item"
          role="menuitem"
          onClick={() => runAndClose(() => onCheckPodcastUpdates(podcast.id))}
        >
          <span className="context-menu-icon">
            <IconRefresh size={15} />
          </span>
          <span>Check for Updates</span>
        </button>
      ) : null}

      <button
        type="button"
        className="context-menu-item"
        role="menuitem"
        onClick={() =>
          runAndClose(async () => {
            await window.api.setPlayedMany({
              podcastId: podcast.id,
              played: true,
              onlyUnplayed: true
            })
            showToast(`Marked all episodes of “${podcast.title}” as played`, 'success')
            onLibraryChanged()
          })
        }
      >
        <span className="context-menu-icon">
          <IconCheckCircle size={15} />
        </span>
        <span>Mark All Played</span>
      </button>

      {!isLocalImport ? (
        <button
          type="button"
          className="context-menu-item"
          role="menuitem"
          onClick={() =>
            runAndClose(async () => {
              const next = !podcast.autoDownload
              updatePodcast({ ...podcast, autoDownload: next })
              try {
                await window.api.setAutoDownload(podcast.id, next)
                showToast(
                  next ? `Auto-download enabled for “${podcast.title}”` : `Auto-download disabled for “${podcast.title}”`,
                  'info'
                )
              } catch (error) {
                updatePodcast(podcast)
                throw error
              }
            })
          }
        >
          <span className="context-menu-icon">
            {podcast.autoDownload ? <IconCheck size={15} /> : <IconDownload size={15} />}
          </span>
          <span>{podcast.autoDownload ? 'Disable Auto-Download' : 'Enable Auto-Download'}</span>
        </button>
      ) : null}

      {!isLocalImport ? (
        <button
          type="button"
          className="context-menu-item"
          role="menuitem"
          onClick={() =>
            runAndClose(async () => {
              await window.api.enqueuePodcastDownloads(podcast.id)
              showToast(`Queued undownloaded episodes for “${podcast.title}”`, 'success')
            })
          }
        >
          <span className="context-menu-icon">
            <IconDownload size={15} />
          </span>
          <span>Download All Undownloaded</span>
        </button>
      ) : null}

      {hasFeedUrl || hasWebsite ? <div className="context-menu-separator" role="separator" /> : null}

      {hasFeedUrl ? (
        <button
          type="button"
          className="context-menu-item"
          role="menuitem"
          onClick={() =>
            runAndClose(async () => {
              if (podcast.feedUrl) await navigator.clipboard.writeText(podcast.feedUrl)
              showToast('Feed URL copied to clipboard', 'success')
            })
          }
        >
          <span className="context-menu-icon">
            <IconInfo size={15} />
          </span>
          <span>Copy Feed URL</span>
        </button>
      ) : null}

      {hasWebsite ? (
        <button
          type="button"
          className="context-menu-item"
          role="menuitem"
          onClick={() =>
            runAndClose(async () => {
              await window.api.openExternal(podcast.link!)
            })
          }
        >
          <span className="context-menu-icon">
            <IconExternalLink size={15} />
          </span>
          <span>Open Website</span>
        </button>
      ) : null}

      <div className="context-menu-separator" role="separator" />

      <button
        type="button"
        className="context-menu-item context-menu-item-danger"
        role="menuitem"
        onClick={() => runAndClose(() => onUnsubscribe(podcast.id))}
      >
        <span className="context-menu-icon">
          <IconTrash size={15} />
        </span>
        <span>Unsubscribe…</span>
      </button>
    </div>
  )
}
