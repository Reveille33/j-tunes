import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import { realpath, stat } from 'node:fs/promises'
import { parseFile } from 'music-metadata'
import { createInMemoryDb, type Db } from '../src/main/db/connection'
import { EpisodeRepo } from '../src/main/db/repositories/episodeRepo'
import { PodcastFolderRepo } from '../src/main/db/repositories/podcastFolderRepo'
import { PodcastRepo } from '../src/main/db/repositories/podcastRepo'
import { scanPodcastFolders } from '../src/main/services/folderScan'

vi.mock('music-metadata', () => ({
  parseFile: vi.fn()
}))

describe('incremental folder scan', () => {
  let db: Db
  let podcasts: PodcastRepo
  let episodes: EpisodeRepo
  let folders: PodcastFolderRepo
  let dir: string
  let probed: string[]

  beforeEach(async () => {
    db = createInMemoryDb()
    podcasts = new PodcastRepo(db)
    episodes = new EpisodeRepo(db)
    folders = new PodcastFolderRepo(db)
    dir = await realpath(mkdtempSync(join(tmpdir(), 'jtunes-incremental-')))
    probed = []
    vi.mocked(parseFile).mockReset()
    vi.mocked(parseFile).mockImplementation(async (filePath: string) => {
      probed.push(filePath)
      return {
        common: { title: basename(filePath, '.mp3') },
        format: { duration: 30 }
      } as never
    })
  })

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true })
  })

  function scan(podcastId: number) {
    return scanPodcastFolders({ episodes, folders, podcasts }, podcastId)
  }

  it('skips unchanged files without reading tags or rewriting the row', async () => {
    const show = podcasts.create({ feedUrl: null, title: 'Felger & Massarotti' })
    folders.add(show.id, dir)
    const file = join(dir, 'Keep.mp3')
    writeFileSync(file, 'audio')

    await scan(show.id)
    const row = episodes.listForPodcast(show.id)[0]!
    const before = episodes.getById(row.id)!
    expect(before.file_mtime).toEqual(Math.round((await stat(file)).mtimeMs))
    probed.length = 0

    const again = await scan(show.id)

    expect(again).toEqual({ added: 0, matched: 0, missing: [] })
    expect(probed).toEqual([])
    const after = episodes.getById(row.id)!
    expect(after.updated_at).toBe(before.updated_at)
    expect(after.file_size).toBe(before.file_size)
    expect(after.file_mtime).toBe(before.file_mtime)
    expect(after.title).toBe(before.title)
  })

  it('records mtime for an existing row without probing when the size matches', async () => {
    const show = podcasts.create({ feedUrl: null, title: 'Felger & Massarotti' })
    folders.add(show.id, dir)
    const file = join(dir, 'Legacy.mp3')
    writeFileSync(file, 'audio')
    const info = await stat(file)
    const id = episodes.insertImported({
      podcastId: show.id,
      guid: `file:${file}`,
      title: 'Legacy',
      filePath: file,
      fileSize: info.size
    })
    const before = episodes.getById(id)!
    expect(before.file_mtime).toBeNull()

    await scan(show.id)

    expect(probed).toEqual([])
    const after = episodes.getById(id)!
    expect(after.file_mtime).toBe(Math.round(info.mtimeMs))
    expect(after.updated_at).toBe(before.updated_at)
    expect(after.title).toBe('Legacy')
  })

  it('probes a new file and a file whose size or mtime changed', async () => {
    const show = podcasts.create({ feedUrl: null, title: 'Felger & Massarotti' })
    folders.add(show.id, dir)
    const kept = join(dir, 'Kept.mp3')
    const changed = join(dir, 'Changed.mp3')
    writeFileSync(kept, 'audio')
    writeFileSync(changed, 'audio')
    await scan(show.id)
    probed.length = 0

    writeFileSync(changed, 'audio-replaced')
    utimesSync(changed, new Date(), new Date())
    const added = join(dir, 'Added.mp3')
    writeFileSync(added, 'brand-new')

    const result = await scan(show.id)

    expect(result.added).toBe(1)
    expect(probed.map((file) => basename(file)).sort()).toEqual(['Added.mp3', 'Changed.mp3'])
    const changedRow = episodes.listForPodcast(show.id).find((row) => row.title === 'Changed')!
    const info = await stat(changed)
    expect(episodes.getById(changedRow.id)?.file_size).toBe(info.size)
    expect(episodes.getById(changedRow.id)?.file_mtime).toBe(Math.round(info.mtimeMs))
    expect(episodes.listForPodcast(show.id).some((row) => row.title === 'Added')).toBe(true)
  })

  it('probes a file whose mtime changed even when the size did not', async () => {
    const show = podcasts.create({ feedUrl: null, title: 'Felger & Massarotti' })
    folders.add(show.id, dir)
    const file = join(dir, 'Touched.mp3')
    writeFileSync(file, 'audio')
    await scan(show.id)
    probed.length = 0
    const later = new Date(Date.now() + 10_000)
    utimesSync(file, later, later)

    await scan(show.id)

    expect(probed).toEqual([file])
    expect(episodes.listForPodcast(show.id)).toHaveLength(1)
    const info = await stat(file)
    expect(episodes.getById(episodes.listForPodcast(show.id)[0]!.id)?.file_mtime).toBe(
      Math.round(info.mtimeMs)
    )
  })

  it('removes a folder-imported episode whose file was deleted and leaves the rest', async () => {
    const show = podcasts.create({ feedUrl: null, title: 'Felger & Massarotti' })
    folders.add(show.id, dir)
    const keep = join(dir, 'Keep.mp3')
    const drop = join(dir, 'Drop.mp3')
    writeFileSync(keep, 'audio')
    writeFileSync(drop, 'audio')
    await scan(show.id)
    const keepId = episodes.listForPodcast(show.id).find((row) => row.title === 'Keep')!.id
    const dropId = episodes.listForPodcast(show.id).find((row) => row.title === 'Drop')!.id
    const before = episodes.getById(keepId)!
    rmSync(drop)
    probed.length = 0

    await scan(show.id)

    expect(probed).toEqual([])
    expect(episodes.getById(dropId)).toBeNull()
    const kept = episodes.getById(keepId)!
    expect(kept.file_path).toBe(keep)
    expect(kept.updated_at).toBe(before.updated_at)
  })

  it('clears a feed episode file that disappeared and does not delete the episode', async () => {
    const show = podcasts.create({ feedUrl: 'https://example.com/feed.xml', title: 'Show' })
    folders.add(show.id, dir)
    const [id] = episodes.insertMany(show.id, [
      {
        guid: 'feed-1',
        title: 'Hello There',
        description: null,
        descriptionHtml: null,
        mediaUrl: 'https://example.com/ep.mp3',
        mediaType: 'audio/mpeg',
        mediaLength: 10,
        durationSecs: 60,
        releaseDate: 1,
        episodeNumber: null,
        seasonNumber: null,
        artworkUrl: null
      }
    ])
    const file = join(dir, 'Hello There.mp3')
    writeFileSync(file, 'audio')
    vi.mocked(parseFile).mockResolvedValue({
      common: { title: 'Hello There' },
      format: { duration: 60 }
    } as never)

    await scan(show.id)
    expect(episodes.getById(id)?.file_path).toBe(file)

    rmSync(file)
    await scan(show.id)

    const row = episodes.getById(id)!
    expect(row.guid).toBe('feed-1')
    expect(row.file_path).toBeNull()
    expect(row.file_size).toBeNull()
    expect(row.file_mtime).toBeNull()
    expect(row.download_state).toBe('none')
  })

  it('does not delete episodes when the folder itself is missing', async () => {
    const show = podcasts.create({ feedUrl: null, title: 'Felger & Massarotti' })
    const missing = join(dir, 'gone')
    folders.add(show.id, missing)
    const id = episodes.insertImported({
      podcastId: show.id,
      guid: `file:${join(missing, 'ep.mp3')}`,
      title: 'Still here',
      filePath: join(missing, 'ep.mp3'),
      fileSize: 5
    })

    const result = await scan(show.id)

    expect(result.missing).toEqual([missing])
    expect(episodes.getById(id)?.title).toBe('Still here')
  })

  it('does not delete a file that lives outside the linked folder', async () => {
    const show = podcasts.create({ feedUrl: null, title: 'Felger & Massarotti' })
    folders.add(show.id, dir)
    const id = episodes.insertImported({
      podcastId: show.id,
      guid: 'file:/elsewhere/ep.mp3',
      title: 'Elsewhere',
      filePath: '/elsewhere/ep.mp3',
      fileSize: 5
    })

    await scan(show.id)

    expect(episodes.getById(id)?.file_path).toBe('/elsewhere/ep.mp3')
  })
})
