import { beforeEach, describe, expect, it } from 'vitest'
import { createInMemoryDb, type Db } from '../src/main/db/connection'
import { EpisodeRepo } from '../src/main/db/repositories/episodeRepo'
import { PodcastRepo } from '../src/main/db/repositories/podcastRepo'
import { SearchRepo } from '../src/main/db/repositories/searchRepo'
import { calendarTimestamp } from '../src/shared/releaseDate'
import {
  allYearsLabel,
  matchCountLabel,
  visibleYearCounts,
  yearLabel
} from '../src/shared/yearFilter'

describe('year dropdown labels', () => {
  it('formats counts and keeps a selected year that has no matches', () => {
    expect(allYearsLabel(14)).toBe(`All years (${(14).toLocaleString()})`)
    expect(yearLabel(2019, 2)).toBe(`2019 (${(2).toLocaleString()})`)
    expect(matchCountLabel(14, 14, false)).toBe(`${(14).toLocaleString()} matches`)
    expect(matchCountLabel(1, 1, false)).toBe('1 match')
    expect(matchCountLabel(2, 14, true)).toBe(
      `${(2).toLocaleString()} of ${(14).toLocaleString()} matches`
    )

    expect(
      visibleYearCounts(
        [
          { year: 2020, count: 4 },
          { year: 2019, count: 2 },
          { year: 2018, count: 0 }
        ],
        2018,
        true
      )
    ).toEqual([
      { year: 2020, count: 4 },
      { year: 2019, count: 2 },
      { year: 2018, count: 0 }
    ])

    expect(visibleYearCounts([{ year: 2020, count: 4 }], 2010, true)).toEqual([
      { year: 2020, count: 4 },
      { year: 2010, count: 0 }
    ])

    expect(
      visibleYearCounts(
        [
          { year: 2020, count: 4 },
          { year: 2019, count: 2 }
        ],
        null,
        false
      )
    ).toEqual([
      { year: 2020, count: 4 },
      { year: 2019, count: 2 }
    ])
  })
})

describe('search-aware year counts', () => {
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

  function add(input: {
    guid: string
    title: string
    description?: string
    filePath?: string
    year?: number
    played?: boolean
    favorite?: boolean
    downloaded?: boolean
  }): number {
    const id =
      input.downloaded === false
        ? episodes.insertMany(showId, [
            {
              guid: input.guid,
              title: input.title,
              description: input.description ?? null,
              descriptionHtml: null,
              mediaUrl: 'https://example.com/ep.mp3',
              mediaType: 'audio/mpeg',
              mediaLength: null,
              durationSecs: 60,
              releaseDate: input.year == null ? null : calendarTimestamp(input.year, 5, 2),
              episodeNumber: null,
              seasonNumber: null,
              artworkUrl: null
            }
          ])[0]
        : episodes.insertImported({
          podcastId: showId,
          guid: input.guid,
          title: input.title,
          description: input.description ?? null,
          releaseDate: input.year == null ? null : calendarTimestamp(input.year, 5, 2),
          releasePrecision: input.year == null ? null : 'day',
          filePath: input.filePath ?? null
        })
    if (id == null) throw new Error(`missing id for ${input.guid}`)
    if (input.played) episodes.setPlayed(id, true)
    if (input.favorite) episodes.setFavorite(id, true)
    return id
  }

  it('counts matches per year for the query, scope, and status, ignoring the selected year', () => {
    add({ guid: 'title-2019', title: 'Josh Allen interview', year: 2019 })
    add({ guid: 'title-2020', title: 'Josh Allen returns', year: 2020, played: true })
    add({
      guid: 'notes-2019',
      title: 'Monday show',
      description: 'Talking about Josh Allen',
      year: 2019
    })
    add({
      guid: 'file-2018',
      title: 'Filename only',
      filePath: '/shows/Josh Allen/episode.mp3',
      year: 2018
    })
    add({ guid: 'other-2017', title: 'Patriots recap', year: 2017 })
    add({ guid: 'undated', title: 'Josh Allen undated' })
    add({
      guid: 'not-downloaded',
      title: 'Josh Allen stream',
      year: 2016,
      downloaded: false
    })
    const favoriteId = add({ guid: 'star-2019', title: 'Josh Allen favorite', year: 2019 })
    episodes.setFavorite(favoriteId, true)

    const all = search.countByYear({ podcastId: showId, text: 'josh allen' })
    expect(all.counts).toEqual([
      { year: 2020, count: 1 },
      { year: 2019, count: 3 },
      { year: 2018, count: 1 },
      { year: 2016, count: 1 }
    ])
    // The undated match is in the total, and 2017 does not match the query.
    expect(all.total).toBe(7)
    expect(all.counts.some((row) => row.year === 2017)).toBe(false)

    const titleOnly = search.countByYear({
      podcastId: showId,
      text: 'josh allen',
      searchScope: 'title'
    })
    expect(titleOnly.counts.map((row) => row.year)).toEqual([2020, 2019, 2016])
    expect(titleOnly.total).toBe(5)

    const notesOnly = search.countByYear({
      podcastId: showId,
      text: 'josh allen',
      searchScope: 'description'
    })
    expect(notesOnly).toEqual({ counts: [{ year: 2019, count: 1 }], total: 1 })

    const fileOnly = search.countByYear({
      podcastId: showId,
      text: 'josh allen',
      searchScope: 'file'
    })
    expect(fileOnly).toEqual({ counts: [{ year: 2018, count: 1 }], total: 1 })

    const unplayed = search.countByYear({
      podcastId: showId,
      text: 'josh allen',
      played: false
    })
    expect(unplayed.counts.some((row) => row.year === 2020)).toBe(false)
    expect(unplayed.total).toBe(all.total - 1)

    const downloaded = search.countByYear({
      podcastId: showId,
      text: 'josh allen',
      downloadState: 'done'
    })
    expect(downloaded.counts.some((row) => row.year === 2016)).toBe(false)
    expect(downloaded.total).toBe(all.total - 1)

    const favorites = search.countByYear({
      podcastId: showId,
      text: 'josh allen',
      favorite: true
    })
    expect(favorites).toEqual({ counts: [{ year: 2019, count: 1 }], total: 1 })

    // A selected year must not drop the other years from the dropdown.
    const stillAllYears = search.countByYear({
      podcastId: showId,
      text: 'josh allen',
      year: 2019
    })
    expect(stillAllYears.counts.map((row) => row.year)).toEqual([2020, 2019, 2018, 2016])
    expect(stillAllYears.total).toBe(all.total)
  })
})
