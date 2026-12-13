import { realpath, stat } from 'node:fs/promises'
import { isAbsolute, relative } from 'node:path'
import type { EpisodeRepo, StoredFile } from '../db/repositories/episodeRepo'
import type { PodcastFolderRepo } from '../db/repositories/podcastFolderRepo'
import type { PodcastRepo } from '../db/repositories/podcastRepo'
import type { ScanProgress } from '@shared/types'
import { createScanProgressReporter } from '@shared/scanProgress'
import { listFilesRecursive, pathExists } from '../util/fsHelpers'
import {
  isSupportedAudio,
  normaliseTitle,
  readTags,
  releaseDateForPath,
  titleFromFileName
} from './importer'

export interface FolderScanDeps {
  episodes: EpisodeRepo
  folders: PodcastFolderRepo
  podcasts: PodcastRepo
  onProgress?: (progress: ScanProgress) => void
}

export interface FolderScanResult {
  added: number
  matched: number
  missing: string[]
}

interface FileIdentity {
  size: number
  mtime: number
}

/** True only for a real RSS feed. `import://` and a null feed are not fetched. */
export function feedIsHttp(feedUrl: string | null): boolean {
  return feedUrl != null && /^https?:\/\//i.test(feedUrl)
}

/** True when `file` lives inside `folder` and is not the folder itself. */
function isInsideFolder(folder: string, file: string): boolean {
  const rel = relative(folder, file)
  return rel !== '' && !rel.startsWith('..') && !isAbsolute(rel)
}

async function fileIdentity(filePath: string): Promise<FileIdentity | null> {
  try {
    const info = await stat(filePath)
    return { size: info.size, mtime: Math.round(info.mtimeMs) }
  } catch {
    return null
  }
}

/**
 * Same path and size, and the same mtime once one has been stored.
 * A row from before `file_mtime` existed matches on path and size so the
 * scan can record mtime without reading the audio tags again.
 */
function fileUnchanged(stored: StoredFile, file: FileIdentity): boolean {
  if (stored.fileSize !== file.size) return false
  if (stored.fileMtime == null) return true
  return stored.fileMtime === file.mtime
}

/**
 * Reads one podcast's folders and attaches or adds episodes.
 *
 * A file already stored at the same path, size, and mtime is left alone.
 * A new or changed file is probed and written. A file that disappeared
 * from a folder that still exists is removed when the episode was created
 * from that file, or unlinked when the episode belongs to a feed. A missing
 * folder is reported and nothing is deleted.
 *
 * Progress is reported through the shared reporter, which already limits
 * IPC to about ten events a second.
 */
export async function scanPodcastFolders(
  deps: FolderScanDeps,
  podcastId: number
): Promise<FolderScanResult> {
  const result: FolderScanResult = { added: 0, matched: 0, missing: [] }
  const folders = deps.folders.list(podcastId)
  if (folders.length === 0) return result

  const stored = deps.episodes.listStoredFiles()
  const byPath = new Map(stored.map((row) => [row.filePath, row]))
  const openByTitle = new Map<string, number>()
  for (const episode of deps.episodes.listForFolderMatch(podcastId)) {
    if (episode.filePath) continue
    const key = normaliseTitle(episode.title)
    if (key && !openByTitle.has(key)) openByTitle.set(key, episode.id)
  }

  let removed = 0

  for (const folder of folders) {
    if (!(await pathExists(folder.path))) {
      result.missing.push(folder.path)
      continue
    }

    let folderPath = folder.path
    try {
      folderPath = await realpath(folder.path)
    } catch {
      folderPath = folder.path
    }

    const report = deps.onProgress ? createScanProgressReporter(deps.onProgress) : null
    const progress = (event: Omit<ScanProgress, 'kind' | 'folderPath'>): void => {
      report?.report({ kind: 'folder', folderPath: folder.path, ...event })
    }
    const seen = new Set<string>()
    const stamps: { id: number; fileMtime: number }[] = []
    let addedHere = 0

    const noteUnchanged = (row: StoredFile, file: FileIdentity): void => {
      seen.add(row.filePath)
      if (row.fileMtime == null) {
        stamps.push({ id: row.id, fileMtime: file.mtime })
        row.fileMtime = file.mtime
      }
    }

    try {
      progress({ done: 0, total: 0, phase: 'counting' })
      const files = await listFilesRecursive(folder.path, isSupportedAudio)
      const total = files.length
      let done = 0
      progress({ done, total, phase: 'scanning' })

      for (const file of files) {
        const identity = await fileIdentity(file)
        if (!identity) {
          const known = byPath.get(file)
          if (known) seen.add(known.filePath)
          done += 1
          progress({ done, total, phase: 'scanning' })
          continue
        }

        const direct = byPath.get(file)
        if (direct && fileUnchanged(direct, identity)) {
          noteUnchanged(direct, identity)
          done += 1
          progress({ done, total, phase: 'scanning' })
          continue
        }

        let real = file
        try {
          real = await realpath(file)
        } catch {
          if (direct) seen.add(direct.filePath)
          done += 1
          progress({ done, total, phase: 'scanning' })
          continue
        }

        const known = byPath.get(real) ?? direct
        if (known && fileUnchanged(known, identity)) {
          noteUnchanged(known, identity)
          done += 1
          progress({ done, total, phase: 'scanning' })
          continue
        }

        const tags = await readTags(real)
        const title = tags.title || titleFromFileName(real)
        const release = await releaseDateForPath(real, tags)
        const duration = tags.duration != null ? Math.round(tags.duration) : null

        if (known) {
          deps.episodes.updateFileStat(known.id, identity.size, identity.mtime, duration)
          if (release) {
            deps.episodes.upgradeReleaseDate(known.id, release, { replaceSamePrecision: true })
          }
          known.fileSize = identity.size
          known.fileMtime = identity.mtime
          seen.add(known.filePath)
        } else {
          const key = normaliseTitle(title)
          const matchId = key ? openByTitle.get(key) : undefined

          if (matchId != null) {
            deps.episodes.attachFile(matchId, real, identity.size, duration, identity.mtime)
            if (release) deps.episodes.upgradeReleaseDate(matchId, release)
            openByTitle.delete(key)
            byPath.set(real, {
              id: matchId,
              podcastId,
              guid: '',
              filePath: real,
              fileSize: identity.size,
              fileMtime: identity.mtime
            })
            seen.add(real)
            result.matched += 1
          } else {
            const id = deps.episodes.insertImported({
              podcastId,
              guid: `file:${real}`,
              title: title || 'Untitled',
              description: null,
              descriptionHtml: null,
              mediaUrl: null,
              mediaType: null,
              mediaLength: identity.size,
              durationSecs: duration,
              releaseDate: release?.timestamp ?? null,
              releasePrecision: release?.precision ?? null,
              episodeNumber: null,
              seasonNumber: null,
              artworkUrl: null,
              filePath: real,
              fileSize: identity.size,
              fileMtime: identity.mtime
            })
            byPath.set(real, {
              id,
              podcastId,
              guid: `file:${real}`,
              filePath: real,
              fileSize: identity.size,
              fileMtime: identity.mtime
            })
            seen.add(real)
            result.added += 1
            addedHere += 1
          }
        }

        done += 1
        progress({ done, total, phase: 'scanning' })
      }

      deps.episodes.rememberFileMtimes(stamps)

      const deleteIds: number[] = []
      const detachIds: number[] = []
      for (const row of stored) {
        if (row.podcastId !== podcastId) continue
        if (!isInsideFolder(folderPath, row.filePath)) continue
        if (seen.has(row.filePath)) continue
        if (row.guid.startsWith('file:')) deleteIds.push(row.id)
        else detachIds.push(row.id)
        seen.add(row.filePath)
      }
      if (deleteIds.length > 0 || detachIds.length > 0) {
        deps.episodes.reconcileMissingFiles(deleteIds, detachIds)
        removed += deleteIds.length + detachIds.length
      }

      progress({ done: total, total, phase: 'done', added: addedHere })
    } finally {
      report?.dispose()
    }
  }

  if (result.added > 0 || result.matched > 0 || removed > 0) {
    deps.podcasts.refreshCounters(podcastId)
  }
  return result
}
