import { useEffect, useState } from 'react'
import { useEpisodeStore } from '../../state/episodeStore'
import { usePlayerStore } from '../../state/playerStore'
import { useUiStore } from '../../state/uiStore'
import { formatDuration, formatDurationLong } from '../../utils/format'
import { IconCheck, IconMusic, IconPlayFilled } from '../Icons'
import type { Episode } from '@shared/types'

export interface ContinueListeningProps {
  onPlay: (episode: Episode) => void
  refreshKey?: number
}

/**
 * A horizontal strip of partially-played episodes.
 *
 * Refreshes on mount, when playback starts/stops, or when an explicit
 * refreshKey increments — never on infinite-scroll page loads.
 */
export function ContinueListening({
  onPlay,
  refreshKey = 0
}: ContinueListeningProps): React.JSX.Element | null {
  const [items, setItems] = useState<Episode[]>([])
  const [failedArt, setFailedArt] = useState<Set<number>>(() => new Set())
  const playing = usePlayerStore((s) => s.playing)
  const showToast = useUiStore((s) => s.showToast)

  useEffect(() => {
    let cancelled = false
    void (async () => {
      try {
        const found = await window.api.listInProgress()
        if (!cancelled) setItems(found)
      } catch {
        // Non-critical: the strip simply stays hidden.
      }
    })()
    return () => {
      cancelled = true
    }
  }, [playing, refreshKey])

  if (items.length === 0) return null

  const handleMarkPlayed = async (event: React.MouseEvent, episode: Episode) => {
    event.stopPropagation()
    setItems((prev) => prev.filter((item) => item.id !== episode.id))
    useEpisodeStore.getState().patchEpisode(episode.id, { played: true, playPosition: 0 })
    try {
      await window.api.setPlayed(episode.id, true)
    } catch (error) {
      useEpisodeStore
        .getState()
        .patchEpisode(episode.id, { played: false, playPosition: episode.playPosition })
      setItems((prev) => [episode, ...prev])
      showToast((error as Error).message, 'error')
    }
  }

  return (
    <section className="continue-listening" aria-label="Continue listening">
      <h2 className="continue-title">Continue Listening</h2>
      <div className="continue-items">
        {items.map((episode) => {
          const duration = episode.durationSecs ?? 0
          const hasDuration = duration > 0
          const percent = hasDuration
            ? Math.min(100, Math.round((episode.playPosition / duration) * 100))
            : 0
          const remaining = hasDuration ? Math.max(0, duration - episode.playPosition) : 0
          const remainingLabel = hasDuration ? formatDurationLong(remaining) : ''
          const art = episode.artworkUrl ?? episode.podcastArtworkUrl
          const artBroken = failedArt.has(episode.id)

          return (
            <div key={episode.id} className="continue-card">
              <button
                type="button"
                className="continue-card-main"
                onClick={() => onPlay(episode)}
                title={episode.title}
              >
                <div className="continue-art-wrap">
                  {art && !artBroken ? (
                    <img
                      className="continue-art"
                      src={art}
                      alt=""
                      loading="lazy"
                      decoding="async"
                      onError={() =>
                        setFailedArt((prev) => {
                          const next = new Set(prev)
                          next.add(episode.id)
                          return next
                        })
                      }
                    />
                  ) : (
                    <div className="continue-art continue-art-placeholder" aria-hidden="true">
                      <IconMusic size={18} />
                    </div>
                  )}
                  <span className="continue-play-badge" aria-hidden="true">
                    <IconPlayFilled size={13} />
                  </span>
                </div>

                <div className="continue-body">
                  <span className="continue-episode-title truncate">{episode.title}</span>
                  <span className="continue-podcast truncate">{episode.podcastTitle}</span>
                  <span className="continue-progress">
                    <span className="continue-progress-fill" style={{ width: `${percent}%` }} />
                  </span>
                  <span className="continue-meta">
                    {hasDuration
                      ? `${percent}%${remainingLabel ? ` · ${remainingLabel} left` : ''}`
                      : `${formatDuration(episode.playPosition)} in`}
                  </span>
                </div>
              </button>

              <button
                type="button"
                className="continue-dismiss"
                onClick={(event) => void handleMarkPlayed(event, episode)}
                title="Mark as played"
                aria-label={`Mark ${episode.title} as played`}
              >
                <IconCheck size={13} />
              </button>
            </div>
          )
        })}
      </div>
    </section>
  )
}
