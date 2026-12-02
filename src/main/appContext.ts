import { getDb, type Db } from './db/connection'
import { PodcastRepo } from './db/repositories/podcastRepo'
import { EpisodeRepo } from './db/repositories/episodeRepo'
import { SearchRepo } from './db/repositories/searchRepo'
import { SettingsRepo, DEFAULT_SETTINGS } from './db/repositories/settingsRepo'
import { ImportJobRepo } from './db/repositories/importJobRepo'
import { ChapterRepo } from './db/repositories/chapterRepo'
import { QueueRepo } from './db/repositories/queueRepo'
import { StatsRepo } from './db/repositories/statsRepo'
import { UpdateService } from './services/updateService'
import { DownloadManager } from './services/downloadManager'
import { Importer } from './services/importer'
import { PlaybackService } from './services/playbackService'
import { OpmlImportService } from './services/opmlImportService'
import { defaultDownloadDir } from './util/paths'
import type { AppSettings, DownloadQueueItem, UpdateProgress } from '@shared/types'

/**
 * The application context wires together the database, repositories and
 * services. It is created once at startup and shared by every IPC handler.
 */
export class AppContext {
  readonly db: Db
  readonly podcasts: PodcastRepo
  readonly episodes: EpisodeRepo
  readonly search: SearchRepo
  readonly settings: SettingsRepo
  readonly importJobs: ImportJobRepo
  readonly chapters: ChapterRepo
  readonly queue: QueueRepo
  readonly stats: StatsRepo
  readonly playback: PlaybackService
  readonly opmlImporter: OpmlImportService
  readonly updates: UpdateService
  readonly downloads: DownloadManager
  readonly importer: Importer

  private periodicUpdateTimer: ReturnType<typeof setInterval> | null = null
  private periodicUpdateRunner: (() => void) | null = null

  constructor(private readonly emitToRenderer: (channel: string, payload: unknown) => void) {
    this.db = getDb()
    this.podcasts = new PodcastRepo(this.db)
    this.episodes = new EpisodeRepo(this.db)
    this.search = new SearchRepo(this.db)
    this.settings = new SettingsRepo(this.db)
    this.importJobs = new ImportJobRepo(this.db)
    this.chapters = new ChapterRepo(this.db)
    this.queue = new QueueRepo(this.db)
    this.stats = new StatsRepo(this.db)
    this.playback = new PlaybackService({
      queue: this.queue,
      episodes: this.episodes,
      search: this.search
    })

    this.opmlImporter = new OpmlImportService({
      podcasts: this.podcasts,
      episodes: this.episodes,
      onProgress: (progress) => this.emit('library:opmlProgress', progress)
    })

    this.updates = new UpdateService({
      podcasts: this.podcasts,
      episodes: this.episodes,
      onProgress: (progress: UpdateProgress) => this.emit('updates:progress', progress),
      onNewEpisodes: (podcast, episodeIds) => {
        // Per-podcast autoDownload is authoritative; autoDownloadDefault sets
        // the initial flag when subscribing to new podcasts.
        if (!podcast.autoDownload) return
        this.downloads.enqueueMany(episodeIds)
      }
    })

    this.downloads = new DownloadManager({
      episodes: this.episodes,
      podcasts: this.podcasts,
      getDownloadDir: () => this.getDownloadDir(),
      onProgress: (item: DownloadQueueItem) => this.emit('downloads:progress', item)
    })

    this.importer = new Importer({
      episodes: this.episodes,
      podcasts: this.podcasts,
      jobs: this.importJobs,
      onProgress: (progress) => this.emit('library:importProgress', progress)
    })
  }

  /** All settings, with the download directory resolved to a real path. */
  getSettings(): AppSettings {
    const settings = this.settings.getAll(DEFAULT_SETTINGS)
    if (!settings.downloadDir) {
      settings.downloadDir = defaultDownloadDir()
    }
    return settings
  }

  /** The directory downloads are written to. */
  getDownloadDir(): string {
    return this.getSettings().downloadDir || defaultDownloadDir()
  }

  /**
   * All download directories (current, default, and previously configured)
   * authorized for local playback and file reveal.
   */
  getAllowedDownloadDirs(): string[] {
    return Array.from(
      new Set(
        [
          this.getDownloadDir(),
          defaultDownloadDir(),
          ...this.settings.getAllowedDownloadDirs()
        ].filter(Boolean)
      )
    )
  }

  /** Starts (or restarts) the periodic background feed refresh timer. */
  startPeriodicUpdates(runner: () => void): void {
    this.periodicUpdateRunner = runner
    this.reschedulePeriodicUpdates()
  }

  /** Reschedules the periodic update timer using the current setting. */
  reschedulePeriodicUpdates(): void {
    this.stopPeriodicUpdates()
    if (!this.periodicUpdateRunner) return
    const minutes = this.getSettings().periodicUpdateMinutes
    if (!Number.isFinite(minutes) || minutes <= 0) return
    const intervalMs = Math.max(1, Math.round(minutes)) * 60_000
    const runner = this.periodicUpdateRunner
    this.periodicUpdateTimer = setInterval(() => {
      runner()
    }, intervalMs)
    this.periodicUpdateTimer.unref?.()
  }

  /** Stops the periodic background update timer if active. */
  stopPeriodicUpdates(): void {
    if (this.periodicUpdateTimer) {
      clearInterval(this.periodicUpdateTimer)
      this.periodicUpdateTimer = null
    }
  }

  /** Sends an event to the renderer. */
  emit(channel: string, payload: unknown): void {
    this.emitToRenderer(channel, payload)
  }
}
