import { ipcMain, shell } from 'electron'
import { unlink } from 'node:fs/promises'
import { basename, extname } from 'node:path'
import { IPC } from '@shared/ipc'
import {
  episodeQuerySchema,
  setPlayedSchema,
  setFavoriteSchema,
  episodeIdSchema,
  bulkPlayedSchema,
  openExternalSchema,
  episodeYearsSchema,
  episodeYearCountsSchema
} from '@shared/validation'
import { AUDIO_MIME_TYPES } from '@shared/constants'
import { fetchChapters } from '../services/chapterService'
import { authorizeLocalFile, httpMediaUrl, mediaEpisodeUrl } from '../services/mediaAccess'
import { ensureDir } from '../util/fsHelpers'
import type { AppContext } from '../appContext'
import type { Chapter, EpisodeDetails, MediaSource, OperationResult } from '@shared/types'

async function trashFileOrUnlink(filePath: string): Promise<void> {
  try {
    await shell.trashItem(filePath)
  } catch {
    await unlink(filePath).catch(() => undefined)
  }
}

async function autoDeletePlayedDownloads(ctx: AppContext, episodeIds: number[]): Promise<void> {
  if (!ctx.getSettings().autoDeletePlayed || episodeIds.length === 0) return
  for (const id of episodeIds) {
    const ep = ctx.episodes.getById(id)
    if (!ep || ep.download_state !== 'done' || ep.is_imported !== 0 || !ep.file_path) continue
    const filePath = ctx.downloads.clearDownload(id)
    if (filePath) {
      await trashFileOrUnlink(filePath)
    }
  }
}

export function registerEpisodeHandlers(ctx: AppContext): void {
  ipcMain.handle(IPC.EPISODES_QUERY, (_event, raw: unknown) => {
    const query = episodeQuerySchema.parse(raw)
    return ctx.search.query(query)
  })

  ipcMain.handle(IPC.EPISODES_GET_DETAILS, (_event, raw: unknown): EpisodeDetails | null => {
    const { episodeId } = episodeIdSchema.parse(raw)
    return ctx.episodes.getDetails(episodeId)
  })

  ipcMain.handle(IPC.EPISODES_SET_PLAYED, async (_event, raw: unknown) => {
    const { episodeId, played } = setPlayedSchema.parse(raw)
    ctx.episodes.setPlayed(episodeId, played)
    if (played) {
      await autoDeletePlayedDownloads(ctx, [episodeId])
    }
  })

  ipcMain.handle(IPC.EPISODES_SET_FAVORITE, (_event, raw: unknown) => {
    const { episodeId, favorite } = setFavoriteSchema.parse(raw)
    ctx.episodes.setFavorite(episodeId, favorite)
  })

  ipcMain.handle(IPC.EPISODES_YEARS, (_event, raw: unknown) => {
    const podcastId = episodeYearsSchema.parse(raw ?? null)
    return ctx.episodes.listYears(podcastId ?? null)
  })

  ipcMain.handle(IPC.EPISODES_YEAR_COUNTS, (_event, raw: unknown) => {
    const filters = episodeYearCountsSchema.parse(raw ?? {})
    return ctx.search.countByYear(filters ?? {})
  })

  /** Episodes that were started but not finished, for Continue Listening. */
  ipcMain.handle(IPC.EPISODES_IN_PROGRESS, () => ctx.search.listInProgress(8))

  /** Marks many episodes played/unplayed, or a whole podcast in one call. */
  ipcMain.handle(IPC.EPISODES_SET_PLAYED_MANY, async (_event, raw: unknown) => {
    const request = bulkPlayedSchema.parse(raw)
    if (request.episodeIds && request.episodeIds.length > 0) {
      ctx.episodes.setPlayedMany(request.episodeIds, request.played)
      if (request.played) {
        await autoDeletePlayedDownloads(ctx, request.episodeIds)
      }
      return
    }
    if (request.podcastId != null) {
      let autoDeleteIds: number[] = []
      if (request.played && ctx.getSettings().autoDeletePlayed) {
        const downloadedIds = ctx.episodes.listDownloadedIdsForPodcast(request.podcastId)
        if (request.onlyUnplayed) {
          autoDeleteIds = downloadedIds.filter((id) => ctx.episodes.getById(id)?.played === 0)
        } else {
          autoDeleteIds = downloadedIds
        }
      }
      ctx.episodes.setPlayedForPodcast(
        request.podcastId,
        request.played,
        Boolean(request.onlyUnplayed)
      )
      if (autoDeleteIds.length > 0) {
        await autoDeletePlayedDownloads(ctx, autoDeleteIds)
      }
    }
  })

  /**
   * Returns an episode's chapters, fetching and caching the feed's chapters
   * document on first use. Missing or malformed documents yield an empty list
   * rather than an error, so the player degrades gracefully.
   */
  ipcMain.handle(IPC.EPISODES_CHAPTERS, async (_event, raw: unknown): Promise<Chapter[]> => {
    const { episodeId } = episodeIdSchema.parse(raw)

    const cached = ctx.chapters.list(episodeId)
    if (cached.length > 0) return cached

    const url = ctx.episodes.getChaptersUrl(episodeId)
    if (!url) return []

    try {
      const fetched = await fetchChapters(url)
      if (fetched.length > 0) ctx.chapters.replaceForEpisode(episodeId, fetched)
      return ctx.chapters.list(episodeId)
    } catch {
      return []
    }
  })

  /**
   * Hands the renderer a playable URL for an episode.
   *
   * A local file is addressed as `media://episode/<id>`. The protocol handler
   * resolves that id to the stored path and refuses anything outside the
   * allowed download directories, unless the episode is an imported file.
   * Remote playback is limited to http and https URLs.
   */
  ipcMain.handle(IPC.EPISODE_MEDIA_URL, async (_event, raw: unknown): Promise<MediaSource> => {
    const { episodeId } = episodeIdSchema.parse(raw)
    const episode = ctx.episodes.getById(episodeId)
    if (!episode) throw new Error('Episode not found')

    const duration = episode.duration_secs ?? episode.duration_known ?? null
    const playPosition = episode.play_position ?? 0

    const local = await authorizeLocalFile({
      filePath: episode.file_path,
      downloadDir: ctx.getDownloadDir(),
      allowedDirs: ctx.getAllowedDownloadDirs(),
      imported: episode.is_imported === 1
    })
    if (local.ok) {
      const extension = extname(local.path).toLowerCase()
      return {
        url: mediaEpisodeUrl(episode.id),
        mime: AUDIO_MIME_TYPES[extension] ?? 'audio/mpeg',
        duration,
        fileName: basename(local.path),
        streaming: false,
        playPosition
      }
    }

    const remote = httpMediaUrl(episode.media_url)
    if (remote) {
      let fileName = 'episode'
      try {
        fileName = basename(new URL(remote).pathname) || 'episode'
      } catch {
        // Keep the generic name when the URL has no usable path.
      }
      const extension = extname(fileName).toLowerCase()
      return {
        url: remote,
        mime: AUDIO_MIME_TYPES[extension] ?? episode.media_type ?? 'audio/mpeg',
        duration,
        fileName,
        streaming: true,
        playPosition
      }
    }

    throw new Error('This episode has no playable file or stream')
  })

  /** Reveals a downloaded or imported episode's audio file in the OS file manager. */
  ipcMain.handle(IPC.SHELL_REVEAL_FILE, async (_event, raw: unknown): Promise<OperationResult> => {
    const { episodeId } = episodeIdSchema.parse(raw)
    const episode = ctx.episodes.getById(episodeId)
    if (!episode) return { ok: false, message: 'File not found on disk' }

    const decision = await authorizeLocalFile({
      filePath: episode.file_path,
      downloadDir: ctx.getDownloadDir(),
      allowedDirs: ctx.getAllowedDownloadDirs(),
      imported: episode.is_imported === 1
    })
    if (!decision.ok) {
      return { ok: false, message: 'File not found on disk' }
    }

    shell.showItemInFolder(decision.path)
    return { ok: true }
  })

  /** Opens the active download directory in the OS file manager. */
  ipcMain.handle(IPC.SHELL_OPEN_DOWNLOAD_DIR, async (): Promise<OperationResult> => {
    const dir = ctx.getDownloadDir()
    await ensureDir(dir)
    const errorMessage = await shell.openPath(dir)
    if (errorMessage) return { ok: false, message: errorMessage }
    return { ok: true }
  })

  /** Opens an external http/https URL in the user's default browser. */
  ipcMain.handle(IPC.SHELL_OPEN_EXTERNAL, async (_event, raw: unknown): Promise<void> => {
    const { url } = openExternalSchema.parse(raw)
    const safeUrl = httpMediaUrl(url)
    if (!safeUrl) throw new Error('Only http and https URLs can be opened')
    await shell.openExternal(safeUrl)
  })
}
