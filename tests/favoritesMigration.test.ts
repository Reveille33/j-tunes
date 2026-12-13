import { describe, expect, it } from 'vitest'
import Database from 'better-sqlite3'
import { createInMemoryDb, runMigrations, type Db } from '../src/main/db/connection'
import { MIGRATIONS } from '../src/main/db/migrations'

const POLISH_FEATURES = `
ALTER TABLE episodes ADD COLUMN favorite INTEGER NOT NULL DEFAULT 0;
CREATE INDEX IF NOT EXISTS idx_episodes_favorite ON episodes(favorite);
`

function applyBefore(db: Db, version: string): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version TEXT PRIMARY KEY,
      applied_at INTEGER NOT NULL
    )
  `)
  const record = db.prepare('INSERT INTO schema_migrations (version, applied_at) VALUES (?, ?)')
  const foreignKeys = db.pragma('foreign_keys', { simple: true })
  db.pragma('foreign_keys = OFF')
  try {
    for (const migration of MIGRATIONS) {
      if (migration.version >= version) break
      db.exec(migration.sql)
      record.run(migration.version, 1)
    }
  } finally {
    if (foreignKeys) db.pragma('foreign_keys = ON')
  }
}

function insertShow(db: Db, favorite: number | null): { podcastId: number; episodeId: number } {
  const podcast = db
    .prepare(
      `INSERT INTO podcasts (feed_url, title, subscribed_at) VALUES ('https://example.com/feed.xml', 'Kept Show', 10)`
    )
    .run()
  const podcastId = Number(podcast.lastInsertRowid)
  const columns = ['podcast_id', 'guid', 'title', 'play_position', 'file_path', 'created_at', 'updated_at']
  const values: Array<number | string> = [podcastId, 'guid-1', 'Kept Episode', 12.5, '/disk/kept.mp3', 1, 2]
  if (favorite != null) {
    columns.push('favorite')
    values.push(favorite)
  }
  const episode = db
    .prepare(
      `INSERT INTO episodes (${columns.join(', ')}) VALUES (${columns.map(() => '?').join(', ')})`
    )
    .run(...values)
  return { podcastId, episodeId: Number(episode.lastInsertRowid) }
}

function columnNames(db: Db, table: string): string[] {
  return (db.pragma(`table_info(${table})`) as Array<{ name: string }>).map((row) => row.name)
}

function versions(db: Db): string[] {
  return (db.prepare('SELECT version FROM schema_migrations ORDER BY version').all() as Array<{ version: string }>).map(
    (row) => row.version
  )
}

describe('file mtime migration', () => {
  it('adds file_mtime and skips the column when it is already there', () => {
    const db = new Database(':memory:')
    applyBefore(db, '009_file_mtime')
    db.exec('ALTER TABLE episodes ADD COLUMN file_mtime INTEGER')

    runMigrations(db)

    expect(columnNames(db, 'episodes').filter((name) => name === 'file_mtime')).toEqual(['file_mtime'])
    expect(versions(db)).toContain('009_file_mtime')
    db.close()
  })
})

describe('favorites migration', () => {
  it('migrates a database that already ran 004_polish_features', () => {
    const db = new Database(':memory:')
    applyBefore(db, '008_favorites')
    db.exec(POLISH_FEATURES)
    db.prepare('INSERT INTO schema_migrations (version, applied_at) VALUES (?, ?)').run('004_polish_features', 1)
    const ids = insertShow(db, 1)

    runMigrations(db)

    const episode = db.prepare('SELECT title, play_position, file_path, favorite FROM episodes WHERE id = ?').get(
      ids.episodeId
    ) as { title: string; play_position: number; file_path: string; favorite: number }
    expect(episode).toEqual({
      title: 'Kept Episode',
      play_position: 12.5,
      file_path: '/disk/kept.mp3',
      favorite: 1
    })
    expect(db.prepare('SELECT title FROM podcasts WHERE id = ?').pluck().get(ids.podcastId)).toBe('Kept Show')
    expect(columnNames(db, 'episodes')).toContain('favorite')
    expect(
      db.prepare("SELECT name FROM sqlite_master WHERE type = 'index' AND name = 'idx_episodes_favorite'").get()
    ).toBeTruthy()
    expect(versions(db)).toEqual([
      '001_initial',
      '002_features',
      '003_drop_download_queue',
      '004_podcast_last_error',
      '004_polish_features',
      '005_playlists',
      '006_podcast_folders',
      '007_release_precision',
      '008_favorites',
      '009_file_mtime'
    ])
    expect(db.prepare('PRAGMA foreign_key_check').all()).toEqual([])
    db.close()
  })

  it('adds favorite to a 0.2.8 database that never ran polish_features', () => {
    const db = new Database(':memory:')
    applyBefore(db, '008_favorites')
    const ids = insertShow(db, null)

    runMigrations(db)

    const episode = db.prepare('SELECT title, play_position, favorite FROM episodes WHERE id = ?').get(ids.episodeId) as {
      title: string
      play_position: number
      favorite: number
    }
    expect(episode).toEqual({ title: 'Kept Episode', play_position: 12.5, favorite: 0 })
    expect(versions(db)).toContain('008_favorites')
    expect(versions(db)).not.toContain('004_polish_features')
    db.close()
  })

  it('creates favorite on a fresh database', () => {
    const db = createInMemoryDb()
    const ids = insertShow(db, null)
    const episode = db.prepare('SELECT favorite FROM episodes WHERE id = ?').pluck().get(ids.episodeId)
    expect(episode).toBe(0)
    expect(columnNames(db, 'episodes')).toContain('favorite')
    expect(versions(db)).toContain('008_favorites')
    expect(versions(db)).not.toContain('004_polish_features')
    db.close()
  })
})
