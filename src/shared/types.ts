/**
 * Shared domain types for j-Tunes.
 * Imported by both the Electron main process and the React renderer.
 */
import type { ReleasePrecision } from './releaseDate'

/** Download lifecycle for a single episode. */
export type DownloadState = 'none' | 'queued' | 'downloading' | 'paused' | 'done' | 'error'

/** What to do with files on disk when they are removed. */
export type FileAction = 'keep' | 'trash'

export type Theme = 'dark' | 'light' | 'system'

export type AutoDownloadOnSubscribe = 'none' | 'latest' | 'all'

export type SearchScope = 'all' | 'title' | 'description' | 'file'

export type MenuAction =
  | 'add-podcast'
  | 'check-updates'
  | 'import-legacy'
  | 'import-opml'
  | 'export-opml'
  | 'open-settings'
  | 'open-stats'
  | 'open-storage'
  | 'open-palette'
  | 'open-shortcuts'
  | 'toggle-play'
  | 'skip-back'
  | 'skip-forward'
  | 'toggle-descriptions'
  | 'toggle-theme'
  | 'toggle-voice-boost'
  | 'view-all'
  | 'view-unplayed'
  | 'view-downloaded'
  | 'view-favorites'
  | 'toggle-queue'
  | 'toggle-downloads'

export type SortBy = 'release_date' | 'title' | 'duration' | 'podcast' | 'relevance'

export type SortDirection = 'asc' | 'desc'

/** A subscribed podcast. */
export interface Podcast {
  id: number
  /** Null for a local-only show. Older imports keep their `import://` value. */
  feedUrl: string | null
  title: string
  author: string | null
  description: string | null
  descriptionHtml: string | null
  artworkUrl: string | null
  category: string | null
  language: string | null
  link: string | null
  lastCheckedAt: number | null
  /** Set when the latest feed refresh failed. Cleared on the next success. */
  lastError: string | null
  lastEpisodeAt: number | null
  episodeCount: number
  unplayedCount: number
  subscribedAt: number
  autoDownload: boolean
  isActive: boolean
  sortOrder: number
}

/** An episode row as surfaced to the renderer. */
export interface Episode {
  id: number
  podcastId: number
  podcastTitle: string
  guid: string
  title: string
  description: string | null
  descriptionHtml: string | null
  mediaUrl: string | null
  mediaType: string | null
  durationSecs: number | null
  releaseDate: number | null
  /** How much of `releaseDate` was actually known. Null on older rows. */
  releasePrecision: ReleasePrecision | null
  episodeNumber: number | null
  seasonNumber: number | null
  artworkUrl: string | null
  /** The podcast's artwork, used when the episode has no image of its own. */
  podcastArtworkUrl: string | null
  filePath: string | null
  fileSize: number | null
  downloadState: DownloadState
  downloadError: string | null
  played: boolean
  playPosition: number
  isImported: boolean
  favorite: boolean
}

/** Full show-notes & file details loaded on demand for an episode. */
export interface EpisodeDetails {
  id: number
  descriptionHtml: string | null
  description: string | null
  filePath: string | null
  fileSize: number | null
  chaptersUrl: string | null
  isImported: boolean
}

export interface EpisodeQueryFilters {
  podcastId?: number | null
  /** Only episodes released within this calendar year (local time). */
  year?: number | null
  played?: boolean | null
  downloadState?: DownloadState | null
  /** Substring match against the episode description. */
  descriptionTerm?: string | null
  /** Free-text search across title, description and local filename. */
  text?: string | null
  /** Restrict full-text search to a specific column. */
  searchScope?: SearchScope | null
  /** Filter by starred / favorite status. */
  favorite?: boolean | null
}

export interface EpisodeQuery {
  filters?: EpisodeQueryFilters
  sortBy?: SortBy
  direction?: SortDirection
  limit?: number
  offset?: number
}

export interface EpisodePage {
  rows: Episode[]
  total: number
  hasMore: boolean
}

/** Episodes in one displayed year for the current view, ignoring the selected year. */
export interface YearCount {
  year: number
  count: number
}

export interface YearCounts {
  counts: YearCount[]
  /** Matches for the active filters, including episodes with no release date. */
  total: number
}

/** A normalised feed, independent of RSS or Atom. */
export interface ParsedFeed {
  title: string
  author: string | null
  description: string | null
  descriptionHtml: string | null
  artworkUrl: string | null
  category: string | null
  language: string | null
  link: string | null
  episodes: ParsedEpisode[]
}

export interface ParsedEpisode {
  guid: string
  title: string
  description: string | null
  descriptionHtml: string | null
  mediaUrl: string | null
  mediaType: string | null
  mediaLength: number | null
  durationSecs: number | null
  releaseDate: number | null
  episodeNumber: number | null
  seasonNumber: number | null
  artworkUrl: string | null
  /** Link to a Podcast 2.0 chapters document, when the feed advertises one. */
  chaptersUrl?: string | null
}

/** An extra on-disk location for a podcast. Not the app download directory. */
export interface PodcastFolder {
  id: number
  podcastId: number
  path: string
  createdAt: number
}

/** A saved playlist, without its episode rows. */
export interface PlaylistSummary {
  id: number
  name: string
  episodeCount: number
}

/** A playlist opened in the main view, episodes in saved order. */
export interface PlaylistDetail {
  playlist: PlaylistSummary
  episodes: Episode[]
}

/** How many episodes an add actually inserted. Duplicates are skipped. */
export interface PlaylistAddResult {
  playlist: PlaylistSummary
  added: number
  skipped: number
}

/** A chapter marker inside an episode. */
export interface Chapter {
  id: number
  episodeId: number
  /** Offset from the start of the episode, in seconds. */
  startSecs: number
  title: string
}

/** Per-podcast listening totals for the stats view. */
export interface PodcastStat {
  podcastId: number
  title: string
  played: number
  total: number
  seconds: number
}

export interface LibraryStats {
  totalEpisodes: number
  playedEpisodes: number
  downloadedEpisodes: number
  downloadedBytes: number
  /** Approximate seconds of audio actually listened to. */
  totalListeningSeconds: number
  /** Number of distinct days with listening activity. */
  daysListened: number
  /** Consecutive days up to today with listening activity. */
  currentStreak: number
  byPodcast: PodcastStat[]
  /** Listening seconds for the last 14 days, oldest first. */
  recentDays: { day: string; seconds: number }[]
}

/** A bulk "mark played/unplayed" request. */
export interface BulkPlayedRequest {
  /** Restrict to one podcast, or the whole library when null/omitted. */
  podcastId?: number | null
  /** Explicit episode ids; takes precedence over podcastId when present. */
  episodeIds?: number[] | null
  played: boolean
  /** When true, only flip episodes that are not already in the target state. */
  onlyUnplayed?: boolean
}

/** A request to delete downloaded files. */
export interface DeleteDownloadsRequest {
  /** Explicit episode ids to delete. */
  episodeIds?: number[] | null
  /** Delete every download belonging to this podcast instead. */
  podcastId?: number | null
  fileAction: FileAction
}

/** Result of searching the built-in podcast directory. */
export interface FeedSearchResult {
  feedUrl: string
  title: string
  author: string | null
  artworkUrl: string | null
  category: string | null
  episodeCount: number | null
}

export interface DownloadQueueItem {
  episodeId: number
  podcastId: number
  episodeTitle: string
  podcastTitle: string
  state: DownloadState
  progress: number
  bytesDone: number
  totalBytes: number | null
  error: string | null
}

export interface UpdateProgress {
  podcastId: number
  podcastTitle: string
  done: number
  total: number
  found: number
  added: number
  status: 'checking' | 'done' | 'error'
  message?: string
}

export interface ImportProgress {
  jobId: number
  filesSeen: number
  filesMatched: number
  filesAdded: number
  filesSkipped: number
  currentFile: string | null
  status: 'running' | 'completed' | 'failed' | 'cancelled'
}

export interface ImportSummary {
  jobId: number
  filesSeen: number
  filesMatched: number
  filesAdded: number
  filesSkipped: number
}

/** Progress of an OPML subscription import. */
export interface OpmlImportProgress {
  done: number
  total: number
  added: number
  skipped: number
  failed: number
  currentFeed: string | null
}

export interface OpmlImportSummary {
  added: number
  skipped: number
  failed: number
}

/** Live progress for a folder scan or an iTunes import. */
export type ScanProgressKind = 'folder' | 'itunes'

/** `counting` is the directory walk; `done` is the last event for that job. */
export type ScanProgressPhase = 'counting' | 'scanning' | 'importing' | 'done'

export interface ScanProgress {
  kind: ScanProgressKind
  /** The folder row this event belongs to. Set for folder scans. */
  folderPath?: string
  done: number
  total: number
  phase: ScanProgressPhase
  /** Episodes inserted by this folder. Present on the final folder event. */
  added?: number
}

/** Result of previewing or importing an iTunes library. Preview writes nothing. */
export interface ItunesImportSummary {
  showsCreated: number
  showsMatched: number
  episodesCreated: number
  episodesMatched: number
  /** Newly created episodes written as played. */
  played: number
  /** Incoming episodes with no file on disk, including http locations. */
  missingFiles: number
  /** Shows that carried an http(s) feed URL. The URL is not written. */
  feedUrlsSeen: number
}

/** A chosen Library.xml and the preview of importing it. */
export interface ItunesLibraryPreview {
  filePath: string
  summary: ItunesImportSummary
}

/** A playable media source handed to the renderer. */
export interface MediaSource {
  url: string
  mime: string
  duration: number | null
  fileName: string
  /** True when the episode is streamed from its remote URL rather than disk. */
  streaming: boolean
  /** Fresh persisted resume position from the database, in seconds. */
  playPosition: number
}

/** Storage used by downloaded episodes, grouped by podcast. */
export interface PodcastStorage {
  podcastId: number
  title: string
  episodes: number
  bytes: number
}

export interface StorageSummary {
  totalEpisodes: number
  totalBytes: number
  byPodcast: PodcastStorage[]
}

export interface PlayerState {
  episodeId: number | null
  playing: boolean
  position: number
  duration: number
  rate: number
  volume: number
  buffered: number
}

export interface AppSettings {
  theme: Theme
  downloadDir: string
  autoDownloadDefault: boolean
  globalDescriptionsVisible: boolean
  /** Render episode and podcast descriptions without the line clamp. */
  showFullDescriptions: boolean
  lastPlaybackSpeed: number
  defaultVolume: number
  checkUpdatesOnStartup: boolean
  /** Show an OS notification when a sweep finds new episodes. */
  notifyOnNewEpisodes: boolean
  skipBackSecs: number
  skipForwardSecs: number
  autoDownloadOnSubscribe: AutoDownloadOnSubscribe
  autoDeletePlayed: boolean
  periodicUpdateMinutes: number
  voiceBoost: boolean
  sidebarWidth: number
}

export interface UnsubscribeChoice {
  podcastId: number
  fileAction: FileAction
}

export interface OperationResult {
  ok: boolean
  message?: string
  /** Number of files affected by a trash/keep operation. */
  fileCount?: number
}
