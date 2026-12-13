import { beforeEach, describe, expect, it } from 'vitest'
import { createInMemoryDb, type Db } from '../src/main/db/connection'
import { EpisodeRepo } from '../src/main/db/repositories/episodeRepo'
import { PodcastRepo } from '../src/main/db/repositories/podcastRepo'
import { SearchRepo, toFtsQuery } from '../src/main/db/repositories/searchRepo'
import { searchSnippet } from '../src/shared/searchText'
import { calendarTimestamp } from '../src/shared/releaseDate'
import type { ParsedEpisode } from '../src/shared/types'

function episode(over: Partial<ParsedEpisode> = {}): ParsedEpisode {
  return {
    guid: 'ep',
    title: 'Episode',
    description: null,
    descriptionHtml: null,
    mediaUrl: null,
    mediaType: null,
    mediaLength: null,
    durationSecs: 60,
    releaseDate: calendarTimestamp(2019, 5, 2),
    episodeNumber: null,
    seasonNumber: null,
    artworkUrl: null,
    ...over
  }
}

describe('quoted search text', () => {
  it('keeps a quoted phrase together and ignores a missing closing quote', () => {
    expect(toFtsQuery('"josh allen"')).toBe('"josh allen"')
    expect(toFtsQuery('josh allen')).toBe('"josh"* AND "allen"*')
    expect(toFtsQuery('josh "allen')).toBe('"josh"* AND "allen"*')
    expect(toFtsQuery('"josh allen')).toBe('"josh"* AND "allen"*')
    expect(toFtsQuery('"')).toBe('')
    expect(toFtsQuery('a"b')).toBe('"a""b"*')
    expect(toFtsQuery('"josh allen"', 'title')).toBe('title : "josh allen"')
    expect(toFtsQuery('"josh allen"', 'description')).toBe('description : "josh allen"')
    expect(toFtsQuery('"josh allen"', 'file')).toBe('file_path : "josh allen"')
  })
})

describe('search ranking, snippets, and year counts', () => {
  let db: Db
  let podcasts: PodcastRepo
  let episodes: EpisodeRepo
  let search: SearchRepo
  let showId: number

  beforeEach(() => {
    db = createInMemoryDb()
    podcasts = new PodcastRepo(db)
    episodes = new EpisodeRepo(db)
    search = new SearchRepo(db)
    showId = podcasts.create({ feedUrl: null, title: 'Felger & Massarotti' }).id
  })

  function add(guid: string, title: string, description: string | null, year: number): number {
    const [id] = episodes.insertMany(showId, [
      episode({ guid, title, description, releaseDate: calendarTimestamp(year, 5, 2) })
    ])
    return id
  }

  it('matches a quoted phrase and does not throw on an unbalanced quote', () => {
    add('exact', 'Josh Allen interview', 'the quarterback joins the show', 2019)
    add('split', 'Ryan Allen', 'josh was mentioned in passing', 2018)
    add('notes', 'Monday meeting', 'they talked about josh allen for an hour', 2020)

    const phrase = search.query({
      filters: { podcastId: showId, text: '"josh allen"' },
      sortBy: 'relevance',
      limit: 20
    })
    expect(phrase.rows.map((row) => row.title).sort()).toEqual([
      'Josh Allen interview',
      'Monday meeting'
    ])

    const loose = search.query({
      filters: { podcastId: showId, text: 'josh "allen' },
      sortBy: 'relevance',
      limit: 20
    })
    expect(loose.total).toBe(3)

    const counts = search.countByYear({ podcastId: showId, text: '"josh allen"' })
    expect(counts.total).toBe(phrase.total)
    expect(counts.counts).toEqual([
      { year: 2020, count: 1 },
      { year: 2019, count: 1 }
    ])
  })

  it('ranks a title phrase ahead of a match split across title and notes', () => {
    add('title', 'Josh Allen interview', 'a long conversation', 2019)
    add('split', 'Ryan Allen', 'josh opened the show with a story', 2019)

    const page = search.query({
      filters: { podcastId: showId, text: 'josh allen' },
      sortBy: 'relevance',
      limit: 10
    })
    expect(page.rows.map((row) => row.title)).toEqual(['Josh Allen interview', 'Ryan Allen'])
  })

  it('shows a notes or file snippet only when the title does not contain the match', () => {
    expect(
      searchSnippet(
        {
          title: 'Josh Allen interview',
          description: 'notes mention josh allen too',
          filePath: null
        },
        'josh allen'
      )
    ).toBeNull()

    const notes = searchSnippet(
      {
        title: 'Ryan Allen',
        description: 'The hosts spent the first hour on josh and then moved on to other topics.',
        filePath: null
      },
      'josh allen'
    )
    expect(notes?.source).toBe('notes')
    expect(notes?.match.toLowerCase()).toBe('josh')
    expect(`${notes?.before}${notes?.match}${notes?.after}`.toLowerCase()).toContain('josh')

    const file = searchSnippet(
      {
        title: 'Monday',
        description: 'no names here',
        filePath: '/shows/Josh Allen/episode.mp3'
      },
      '"josh allen"'
    )
    expect(file?.source).toBe('file')
    expect(file?.match.toLowerCase()).toBe('josh allen')
  })
})
