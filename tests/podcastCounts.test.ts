import { beforeEach, describe, expect, it } from 'vitest'
import { createInMemoryDb, type Db } from '../src/main/db/connection'
import { EpisodeRepo } from '../src/main/db/repositories/episodeRepo'
import { PodcastRepo } from '../src/main/db/repositories/podcastRepo'
import type { ParsedEpisode } from '../src/shared/types'

function episode(guid: string, title: string): ParsedEpisode {
  return {
    guid,
    title,
    description: null,
    descriptionHtml: null,
    mediaUrl: null,
    mediaType: null,
    mediaLength: null,
    durationSecs: 30,
    releaseDate: 1,
    episodeNumber: null,
    seasonNumber: null,
    artworkUrl: null
  }
}

describe('podcast episode counts', () => {
  let db: Db
  let podcasts: PodcastRepo
  let episodes: EpisodeRepo

  beforeEach(() => {
    db = createInMemoryDb()
    podcasts = new PodcastRepo(db)
    episodes = new EpisodeRepo(db)
  })

  it('reads the total and the unplayed count from the same live snapshot', () => {
    const show = podcasts.create({ feedUrl: null, title: 'Felger & Massarotti' })
    const ids = episodes.insertMany(show.id, [
      episode('a', 'One'),
      episode('b', 'Two'),
      episode('c', 'Three')
    ])
    db.prepare('UPDATE podcasts SET episode_count = 99 WHERE id = ?').run(show.id)
    episodes.setPlayed(ids[0], true)

    const loaded = podcasts.getById(show.id)!
    const listed = podcasts.list().find((row) => row.id === show.id)!

    expect(loaded.episodeCount).toBe(3)
    expect(loaded.unplayedCount).toBe(2)
    expect(listed.episodeCount).toBe(loaded.episodeCount)
    expect(listed.unplayedCount).toBe(loaded.unplayedCount)
  })
})
