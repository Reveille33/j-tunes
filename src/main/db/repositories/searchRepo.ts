import { knownPrecision } from '@shared/releaseDate'
import { parseSearchInput, type SearchPiece } from '@shared/searchText'
import type { Db } from '../connection'
import { releaseYearSql } from '../releaseYearSql'
import type {
  Episode,
  EpisodePage,
  EpisodeQuery,
  EpisodeQueryFilters,
  SearchScope,
  SortBy,
  YearCounts
} from '@shared/types'

interface SearchRow {
  id: number
  podcast_id: number
  podcast_title: string
  guid: string
  title: string
  description: string | null
  description_html: string | null
  media_url: string | null
  media_type: string | null
  duration_secs: number | null
  release_date: number | null
  release_precision: string | null
  episode_number: number | null
  season_number: number | null
  artwork_url: string | null
  podcast_artwork_url: string | null
  file_path: string | null
  file_size: number | null
  download_state: string
  download_error: string | null
  played: number
  play_position: number
  is_imported: number
  favorite: number
}

const SLIM_EPISODE_COLUMNS = `
  e.id, e.podcast_id, p.title AS podcast_title, e.guid, e.title,
  e.description, NULL AS description_html,
  e.media_url, e.media_type, e.duration_secs, e.release_date,
  e.episode_number, e.season_number, e.artwork_url,
  p.artwork_url AS podcast_artwork_url,
  e.file_path, e.file_size, e.download_state, e.download_error,
  e.played, e.play_position, e.is_imported, e.favorite`

function toEpisode(row: SearchRow): Episode {
  return {
    id: row.id,
    podcastId: row.podcast_id,
    podcastTitle: row.podcast_title,
    guid: row.guid,
    title: row.title,
    description: row.description,
    descriptionHtml: row.description_html,
    mediaUrl: row.media_url,
    mediaType: row.media_type,
    durationSecs: row.duration_secs,
    releaseDate: row.release_date,
    releasePrecision: knownPrecision(row.release_precision),
    episodeNumber: row.episode_number,
    seasonNumber: row.season_number,
    artworkUrl: row.artwork_url,
    podcastArtworkUrl: row.podcast_artwork_url,
    filePath: row.file_path,
    fileSize: row.file_size,
    downloadState: row.download_state as Episode['downloadState'],
    downloadError: row.download_error,
    played: row.played === 1,
    playPosition: row.play_position,
    isImported: row.is_imported === 1,
    favorite: row.favorite === 1
  }
}

/**
 * Escapes a user-supplied string for use inside an FTS5 MATCH expression.
 * Words become prefix tokens. Text in quotes becomes one phrase, so
 * "josh allen" matches those words only when they are adjacent.
 * A missing closing quote is treated as plain words.
 */
export function toFtsQuery(input: string, scope?: SearchScope | null): string {
  const prefix =
    scope === 'title'
      ? 'title : '
      : scope === 'description'
        ? 'description : '
        : scope === 'file'
          ? 'file_path : '
          : ''
  return parseSearchInput(input)
    .map((piece) => {
      const escaped = piece.text.replace(/"/g, '""')
      const quoted = piece.phrase ? `"${escaped}"` : `"${escaped}"*`
      return `${prefix}${quoted}`
    })
    .join(' AND ')
}

/**
 * Title hits sort ahead of a loose match split across title and notes.
 * The phrase (quotes removed) is best, then every word present in the title.
 * Returns null for a single word, where bm25 is enough.
 */
export function titleRankOrder(pieces: SearchPiece[]): { sql: string; params: Record<string, string> } | null {
  const words = pieces
    .flatMap((piece) => (piece.phrase ? piece.text.split(' ') : [piece.text]))
    .map((word) => word.trim())
    .filter(Boolean)
  const phrase = pieces
    .map((piece) => piece.text)
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()
  if (!phrase || words.length < 2) return null

  const params: Record<string, string> = { rankPhrase: phrase }
  const inTitle = words.map((word, index) => {
    params[`rankWord${index}`] = word.toLowerCase()
    return `instr(lower(e.title), @rankWord${index}) > 0`
  })
  const sql = `CASE
    WHEN instr(lower(e.title), @rankPhrase) > 0 THEN 0
    WHEN ${inTitle.join(' AND ')} THEN 1
    ELSE 2
  END`
  return { sql, params }
}

/**
 * Computes the epoch-ms bounds of a calendar year in the local timezone, so
 * the year filter can use the indexed `release_date` range directly.
 */
export function yearBounds(year: number): { start: number; end: number } {
  const start = new Date(year, 0, 1, 0, 0, 0, 0).getTime()
  const end = new Date(year + 1, 0, 1, 0, 0, 0, 0).getTime()
  return { start, end }
}

/**
 * Builds the ORDER BY clause from an allow-list. The sort key is never
 * interpolated from raw user input.
 */
function orderBy(sortBy: SortBy, direction: 'asc' | 'desc', useFts: boolean): string {
  const dir = direction === 'asc' ? 'ASC' : 'DESC'
  switch (sortBy) {
    case 'title':
      return `e.title COLLATE NOCASE ${dir}`
    case 'duration':
      return `COALESCE(e.duration_secs, 0) ${dir}`
    case 'podcast':
      return `p.title COLLATE NOCASE ${dir}, e.release_date DESC`
    case 'relevance':
      return useFts ? `rank ASC, e.release_date DESC` : `e.release_date ${dir} NULLS LAST`
    case 'release_date':
    default:
      return `e.release_date ${dir} NULLS LAST`
  }
}

export class SearchRepo {
  constructor(private readonly db: Db) {}

  /** Episodes by id, preserving the given order (used by the play queue). */
  listByIds(ids: number[]): Episode[] {
    if (ids.length === 0) return []
    const placeholders = ids.map(() => '?').join(',')
    const rows = this.db
      .prepare(
        `SELECT e.*, p.title AS podcast_title, p.artwork_url AS podcast_artwork_url
         FROM episodes e
         JOIN podcasts p ON p.id = e.podcast_id
         WHERE e.id IN (${placeholders})`
      )
      .all(...ids) as SearchRow[]
    const byId = new Map(rows.map((r) => [r.id, toEpisode(r)]))
    return ids.map((id) => byId.get(id)).filter((e): e is Episode => Boolean(e))
  }

  /** Downloaded episodes, largest first, for the storage manager. */
  listDownloaded(limit = 300): Episode[] {
    const rows = this.db
      .prepare(
        `SELECT e.*, p.title AS podcast_title, p.artwork_url AS podcast_artwork_url
         FROM episodes e
         JOIN podcasts p ON p.id = e.podcast_id
         WHERE e.download_state = 'done'
         ORDER BY COALESCE(e.file_size, 0) DESC, e.title COLLATE NOCASE ASC
         LIMIT ?`
      )
      .all(limit) as SearchRow[]
    return rows.map(toEpisode)
  }

  /** Partially played episodes, for the Continue Listening strip. */
  listInProgress(limit = 8): Episode[] {
    const rows = this.db
      .prepare(
        `SELECT e.*, p.title AS podcast_title, p.artwork_url AS podcast_artwork_url
         FROM episodes e
         JOIN podcasts p ON p.id = e.podcast_id
         WHERE e.played = 0 AND e.play_position > 10
         ORDER BY e.updated_at DESC
         LIMIT ?`
      )
      .all(limit) as SearchRow[]
    return rows.map(toEpisode)
  }

  query(query: EpisodeQuery): EpisodePage {
    const filters = query.filters ?? {}
    const sortBy: SortBy = query.sortBy ?? 'release_date'
    const direction =
      query.direction ?? (sortBy === 'title' || sortBy === 'podcast' ? 'asc' : 'desc')
    const limit = Math.min(Math.max(query.limit ?? 200, 1), 1000)
    const offset = Math.max(query.offset ?? 0, 0)
    const match = this.filterClause(filters, true)
    const params = { ...match.params, limit, offset }
    const rank =
      sortBy === 'relevance' && match.useFts
        ? titleRankOrder(parseSearchInput(filters.text ?? ''))
        : null
    if (rank) Object.assign(params, rank.params)
    const order = rank
      ? `${rank.sql} ASC, ${orderBy(sortBy, direction, match.useFts)}`
      : orderBy(sortBy, direction, match.useFts)

    const fromSql = match.useFts
      ? `FROM episode_search s
         JOIN episodes e ON e.id = s.rowid
         JOIN podcasts p ON p.id = e.podcast_id
         WHERE episode_search MATCH @ftsQuery${match.whereAnd}`
      : `FROM episodes e
         JOIN podcasts p ON p.id = e.podcast_id
         ${match.whereSql}`

    const rankSelect = match.useFts ? ', bm25(episode_search) AS rank' : ''

    const rows = this.db
      .prepare(
        `SELECT ${SLIM_EPISODE_COLUMNS}${rankSelect}
         ${fromSql}
         ORDER BY ${order}
         LIMIT @limit OFFSET @offset`
      )
      .all(params) as SearchRow[]

    const countSql = match.useFts
      ? `SELECT COUNT(*) AS n
         FROM episode_search s JOIN episodes e ON e.id = s.rowid
         WHERE episode_search MATCH @ftsQuery${match.whereAnd}`
      : `SELECT COUNT(*) AS n FROM episodes e ${match.whereSql}`

    const total = (this.db.prepare(countSql).get(params) as { n: number }).n

    return {
      rows: rows.map(toEpisode),
      total,
      hasMore: offset + rows.length < total
    }
  }

  /**
   * One aggregation for the year dropdown. The selected year is not applied,
   * so every year that matches the rest of the view stays reachable.
   */
  countByYear(filters: EpisodeQueryFilters): YearCounts {
    const match = this.filterClause(filters, false)
    const yearExpr = releaseYearSql('e')
    const sql = match.useFts
      ? `SELECT ${yearExpr} AS year, COUNT(*) AS n
         FROM episode_search s
         JOIN episodes e ON e.id = s.rowid
         WHERE episode_search MATCH @ftsQuery${match.whereAnd}
         GROUP BY year
         ORDER BY year DESC`
      : `SELECT ${yearExpr} AS year, COUNT(*) AS n
         FROM episodes e
         ${match.whereSql}
         GROUP BY year
         ORDER BY year DESC`

    const rows = this.db.prepare(sql).all(match.params) as { year: number | null; n: number }[]
    let total = 0
    const counts: YearCounts['counts'] = []
    for (const row of rows) {
      total += row.n
      if (row.year != null && Number.isFinite(row.year)) {
        counts.push({ year: row.year, count: row.n })
      }
    }
    return { counts, total }
  }

  /**
   * Shared filter for the episode list and the year counts.
   * `includeYear` is false for the dropdown so the open year is not hidden.
   */
  private filterClause(
    filters: EpisodeQueryFilters,
    includeYear: boolean
  ): { useFts: boolean; whereSql: string; whereAnd: string; params: Record<string, unknown> } {
    const where: string[] = []
    const params: Record<string, unknown> = {
      podcastId: filters.podcastId ?? null,
      played: filters.played == null ? null : filters.played ? 1 : 0,
      favorite: filters.favorite == null ? null : filters.favorite ? 1 : 0,
      downloadState: filters.downloadState ?? null
    }

    // Free-text search and description filter both leverage the FTS5 index.
    const ftsParts: string[] = []
    const text = filters.text?.trim()
    if (text) {
      const q = toFtsQuery(text, filters.searchScope)
      if (q) ftsParts.push(q)
    }
    const descriptionTerm = filters.descriptionTerm?.trim()
    if (descriptionTerm) {
      const q = toFtsQuery(descriptionTerm, 'description')
      if (q) ftsParts.push(q)
    }
    const useFts = ftsParts.length > 0
    if (useFts) {
      params.ftsQuery = ftsParts.join(' AND ')
    }

    if (filters.podcastId != null) {
      where.push('e.podcast_id = @podcastId')
    }

    if (includeYear && filters.year != null) {
      // The displayed year still decides membership, but each branch starts
      // with a release_date range so the 50k-episode library uses the index
      // instead of running the year expression on every row.
      const bounds = yearBounds(filters.year)
      params.year = filters.year
      params.yearStart = bounds.start
      params.yearEnd = bounds.end
      params.utcYearStart = Date.UTC(filters.year, 0, 1)
      params.utcYearEnd = Date.UTC(filters.year + 1, 0, 1)
      const displayed = `${releaseYearSql('e')} = @year`
      const notLocalNewYear =
        "NOT ((e.release_date % 1000) = 0 AND strftime('%m-%d %H:%M:%S', e.release_date / 1000, 'unixepoch', 'localtime') = '01-01 00:00:00')"
      const utcNoon =
        "(e.release_date % 1000) = 0 AND strftime('%H:%M:%S', e.release_date / 1000, 'unixepoch') = '12:00:00'"
      where.push(`(
        (e.release_date >= @yearStart AND e.release_date < @yearEnd AND ${displayed})
        OR (e.release_precision = 'year'
            AND e.release_date >= @utcYearStart AND e.release_date < @utcYearEnd
            AND ${notLocalNewYear}
            AND ${displayed})
        OR (${utcNoon}
            AND e.release_date >= @utcYearStart AND e.release_date < @utcYearEnd
            AND ${displayed})
      )`)
    }

    if (params.played !== null) {
      where.push('e.played = @played')
    }

    if (params.favorite !== null) {
      where.push('e.favorite = @favorite')
    }

    if (filters.downloadState != null) {
      where.push('e.download_state = @downloadState')
    }

    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : ''
    // When joining through the FTS table the predicate list is appended to an
    // existing WHERE clause rather than replacing it.
    const whereAnd = whereSql ? ` AND ${whereSql.replace(/^WHERE /, '')}` : ''
    return { useFts, whereSql, whereAnd, params }
  }
}
