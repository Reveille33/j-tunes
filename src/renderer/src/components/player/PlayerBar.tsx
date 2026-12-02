import { useEffect, useMemo, useRef, useState } from 'react'
import { usePlayerStore } from '../../state/playerStore'
import { useUiStore } from '../../state/uiStore'
import { useQueueStore } from '../../state/queueStore'
import { formatDuration } from '../../utils/format'
import { PLAYBACK_SPEEDS, SLEEP_TIMER_MINUTES } from '@shared/constants'
import {
  IconChapters,
  IconListMusic,
  IconMoon,
  IconMusic,
  IconPauseFilled,
  IconPlayFilled,
  IconSkipBack,
  IconSkipForward,
  IconSparkles,
  IconVolume,
  IconVolumeMute
} from '../Icons'

export interface PlayerBarProps {
  onTogglePlay: () => void
  onSkip: (seconds: number) => void
  onSeek: (position: number) => void
  onSetRate: (rate: number) => void
  onSetVolume: (volume: number) => void
  onToggleMute: () => void
  onToggleVoiceBoost: () => void
}

type ActiveMenu = null | 'speed' | 'sleep' | 'chapters'

/**
 * The persistent bottom player bar.
 *
 * Features artwork + chapter display, stream/local badge, dynamic skip controls,
 * smooth drag scrubbing with buffered progress, clickable remaining time,
 * unified dismissible popovers (speed + Voice Boost, sleep timer with live
 * countdown, chapters), volume, and Up Next queue toggle.
 */
export function PlayerBar({
  onTogglePlay,
  onSkip,
  onSeek,
  onSetRate,
  onSetVolume,
  onToggleMute,
  onToggleVoiceBoost
}: PlayerBarProps): React.JSX.Element {
  const episodeId = usePlayerStore((s) => s.episodeId)
  const episodeTitle = usePlayerStore((s) => s.episodeTitle)
  const podcastTitle = usePlayerStore((s) => s.podcastTitle)
  const podcastId = usePlayerStore((s) => s.podcastId)
  const artworkUrl = usePlayerStore((s) => s.artworkUrl)
  const playing = usePlayerStore((s) => s.playing)
  const position = usePlayerStore((s) => s.position)
  const duration = usePlayerStore((s) => s.duration)
  const buffered = usePlayerStore((s) => s.buffered)
  const rate = usePlayerStore((s) => s.rate)
  const volume = usePlayerStore((s) => s.volume)
  const muted = usePlayerStore((s) => s.muted)
  const streaming = usePlayerStore((s) => s.streaming)
  const voiceBoost = usePlayerStore((s) => s.voiceBoost)
  const skipBackSecs = usePlayerStore((s) => s.skipBackSecs)
  const skipForwardSecs = usePlayerStore((s) => s.skipForwardSecs)
  const chapters = usePlayerStore((s) => s.chapters)
  const showRemainingTime = usePlayerStore((s) => s.showRemainingTime)
  const toggleShowRemainingTime = usePlayerStore((s) => s.toggleShowRemainingTime)
  const loading = usePlayerStore((s) => s.loading)
  const error = usePlayerStore((s) => s.error)
  const sleepAt = usePlayerStore((s) => s.sleepAt)
  const setSleepAt = usePlayerStore((s) => s.setSleepAt)

  const rightDrawer = useUiStore((s) => s.rightDrawer)
  const toggleRightDrawer = useUiStore((s) => s.toggleRightDrawer)
  const openEpisodeDetails = useUiStore((s) => s.openEpisodeDetails)
  const selectPodcast = useUiStore((s) => s.selectPodcast)

  const queueCount = useQueueStore((s) => s.items.length)

  const [activeMenu, setActiveMenu] = useState<ActiveMenu>(null)
  const [scrubbingValue, setScrubbingValue] = useState<number | null>(null)
  const [artFailed, setArtFailed] = useState(false)
  const [, setSleepTick] = useState(0)

  const extrasRef = useRef<HTMLDivElement>(null)
  const isPointerScrubbingRef = useRef(false)
  const scrubbingValueRef = useRef<number | null>(null)
  scrubbingValueRef.current = scrubbingValue

  const hasEpisode = episodeTitle.length > 0
  const displayPosition = scrubbingValue ?? position
  const progress = duration > 0 ? Math.min(100, (displayPosition / duration) * 100) : 0
  const bufferedPercent = duration > 0 ? Math.min(100, (buffered / duration) * 100) : 0

  useEffect(() => {
    setArtFailed(false)
    setActiveMenu(null)
    setScrubbingValue(null)
    isPointerScrubbingRef.current = false
  }, [episodeId, artworkUrl])

  // Close active popover on outside click or Escape.
  useEffect(() => {
    if (activeMenu === null) return

    const onMouseDown = (event: MouseEvent): void => {
      if (extrasRef.current && !extrasRef.current.contains(event.target as Node)) {
        setActiveMenu(null)
      }
    }

    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.preventDefault()
        setActiveMenu(null)
      }
    }

    document.addEventListener('mousedown', onMouseDown, true)
    window.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('mousedown', onMouseDown, true)
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [activeMenu])

  // Keep sleep-timer countdown fresh even while playback is paused.
  useEffect(() => {
    if (sleepAt === null) return
    const timer = window.setInterval(() => {
      setSleepTick((tick) => tick + 1)
    }, 15_000)
    return () => window.clearInterval(timer)
  }, [sleepAt])

  // Commit drag scrub even if the pointer is released outside the range input.
  useEffect(() => {
    if (scrubbingValue === null) return

    const commit = () => {
      if (!isPointerScrubbingRef.current) return
      isPointerScrubbingRef.current = false
      const finalValue = scrubbingValueRef.current
      setScrubbingValue(null)
      if (finalValue !== null) {
        onSeek(finalValue)
      }
    }

    window.addEventListener('pointerup', commit)
    window.addEventListener('mouseup', commit)
    return () => {
      window.removeEventListener('pointerup', commit)
      window.removeEventListener('mouseup', commit)
    }
  }, [scrubbingValue, onSeek])

  const currentChapter = useMemo(() => {
    if (chapters.length === 0) return null
    let active = chapters[0]
    for (const chapter of chapters) {
      if (chapter.startSecs <= displayPosition) {
        active = chapter
      } else {
        break
      }
    }
    return active
  }, [chapters, displayPosition])

  const setSleepMinutes = (minutes: number | null) => {
    setSleepAt(minutes === null ? null : Date.now() + minutes * 60_000)
    setActiveMenu(null)
  }

  const sleepRemainingMs = sleepAt !== null ? Math.max(0, sleepAt - Date.now()) : 0
  const sleepRemainingMins = Math.max(1, Math.ceil(sleepRemainingMs / 60_000))

  const toggleMenu = (menu: Exclude<ActiveMenu, null>) => {
    setActiveMenu((current) => (current === menu ? null : menu))
  }

  const commitScrub = () => {
    isPointerScrubbingRef.current = false
    if (scrubbingValueRef.current !== null) {
      const value = scrubbingValueRef.current
      setScrubbingValue(null)
      onSeek(value)
    }
  }

  const remainingSecs = duration > 0 ? Math.max(0, duration - displayPosition) : 0
  const durationDisplay =
    showRemainingTime && duration > 0
      ? `-${formatDuration(remainingSecs)}`
      : formatDuration(duration)

  return (
    <div className="player-bar">
      {error ? <div className="player-error">{error}</div> : null}

      <div className="player-bar-track">
        <div className="player-now-playing">
          <button
            type="button"
            className="player-art-button"
            disabled={episodeId === null}
            onClick={() => {
              if (episodeId !== null) openEpisodeDetails(episodeId)
            }}
            title={hasEpisode ? 'Open episode details' : undefined}
            aria-label={hasEpisode ? 'Open episode details' : 'Nothing playing'}
          >
            {artworkUrl && !artFailed ? (
              <img
                className="player-art"
                src={artworkUrl}
                alt=""
                onError={() => setArtFailed(true)}
              />
            ) : (
              <div className="player-art player-art-placeholder" aria-hidden="true">
                <IconMusic size={18} />
              </div>
            )}
          </button>

          <div className="player-now-playing-text">
            <button
              type="button"
              className="player-title truncate"
              disabled={episodeId === null}
              onClick={() => {
                if (episodeId !== null) openEpisodeDetails(episodeId)
              }}
              title={episodeTitle || 'Nothing playing'}
            >
              {episodeTitle || 'Nothing playing'}
            </button>

            <div className="player-subline">
              {podcastTitle ? (
                <button
                  type="button"
                  className="player-podcast truncate"
                  disabled={podcastId === null}
                  onClick={() => {
                    if (podcastId !== null) selectPodcast(podcastId)
                  }}
                  title={podcastTitle}
                >
                  {podcastTitle}
                </button>
              ) : null}

              {hasEpisode ? (
                <span className={`player-source-badge${streaming ? ' is-stream' : ' is-local'}`}>
                  {streaming ? 'Stream' : 'Local'}
                </span>
              ) : null}
            </div>

            {currentChapter ? (
              <div className="player-chapter-label truncate" title={currentChapter.title}>
                {currentChapter.title}
              </div>
            ) : null}
          </div>
        </div>

        <div className="player-controls">
          <button
            type="button"
            className="player-skip"
            onClick={() => onSkip(-skipBackSecs)}
            disabled={!hasEpisode}
            title={`Back ${skipBackSecs} seconds`}
            aria-label={`Back ${skipBackSecs} seconds`}
          >
            <IconSkipBack size={14} />
            <span>{skipBackSecs}</span>
          </button>

          <button
            type="button"
            className="player-play"
            onClick={onTogglePlay}
            disabled={!hasEpisode || loading}
            title={playing ? 'Pause' : 'Play'}
            aria-label={playing ? 'Pause' : 'Play'}
          >
            {loading ? (
              <span className="spinner player-spinner" aria-hidden="true" />
            ) : playing ? (
              <IconPauseFilled size={16} />
            ) : (
              <IconPlayFilled size={16} />
            )}
          </button>

          <button
            type="button"
            className="player-skip"
            onClick={() => onSkip(skipForwardSecs)}
            disabled={!hasEpisode}
            title={`Forward ${skipForwardSecs} seconds`}
            aria-label={`Forward ${skipForwardSecs} seconds`}
          >
            <span>{skipForwardSecs}</span>
            <IconSkipForward size={14} />
          </button>
        </div>

        <div className="player-time">
          <span>{formatDuration(displayPosition)}</span>
          <span className="dot">/</span>
          <button
            type="button"
            className="player-duration-toggle"
            onClick={toggleShowRemainingTime}
            disabled={!hasEpisode || duration === 0}
            title={showRemainingTime ? 'Show total duration' : 'Show time remaining'}
            aria-label={showRemainingTime ? 'Show total duration' : 'Show time remaining'}
          >
            {durationDisplay}
          </button>
        </div>

        <div className="player-seek">
          <input
            type="range"
            min={0}
            max={duration || 0}
            step={0.1}
            value={Math.min(displayPosition, duration || 0)}
            onPointerDown={() => {
              isPointerScrubbingRef.current = true
            }}
            onChange={(event) => {
              const nextValue = Number(event.target.value)
              if (isPointerScrubbingRef.current) {
                setScrubbingValue(nextValue)
              } else {
                onSeek(nextValue)
              }
            }}
            onPointerUp={commitScrub}
            onMouseUp={commitScrub}
            onKeyUp={commitScrub}
            disabled={!hasEpisode || duration === 0}
            aria-label="Seek"
            style={
              {
                '--progress': `${progress}%`,
                '--buffered': `${bufferedPercent}%`
              } as React.CSSProperties
            }
          />
        </div>

        <div className="player-extras" ref={extrasRef}>
          <div className="player-speed">
            <button
              type="button"
              className={`player-speed-button${voiceBoost ? ' is-accented' : ''}`}
              onClick={() => toggleMenu('speed')}
              title={voiceBoost ? 'Playback speed (Voice Boost on)' : 'Playback speed'}
              aria-label="Playback speed"
              aria-expanded={activeMenu === 'speed'}
            >
              <span>{rate}x</span>
              {voiceBoost ? <IconSparkles size={12} /> : null}
            </button>
            {activeMenu === 'speed' ? (
              <div className="player-speed-menu" role="menu">
                {PLAYBACK_SPEEDS.map((speed) => (
                  <button
                    key={speed}
                    type="button"
                    role="menuitemradio"
                    aria-checked={speed === rate}
                    className={speed === rate ? 'is-active' : ''}
                    onClick={() => {
                      onSetRate(speed)
                      setActiveMenu(null)
                    }}
                  >
                    {speed}x
                  </button>
                ))}
                <div className="player-menu-separator" role="separator" />
                <button
                  type="button"
                  role="menuitemcheckbox"
                  aria-checked={voiceBoost}
                  className={`player-voice-boost-btn${voiceBoost ? ' is-active' : ''}`}
                  onClick={onToggleVoiceBoost}
                >
                  <IconSparkles size={13} />
                  <span>Voice Boost</span>
                  <span className="player-menu-pill">{voiceBoost ? 'On' : 'Off'}</span>
                </button>
              </div>
            ) : null}
          </div>

          <div className="player-sleep">
            <button
              type="button"
              className={`player-speed-button${sleepAt !== null ? ' is-on' : ''}`}
              onClick={() => toggleMenu('sleep')}
              title="Sleep timer"
              aria-label="Sleep timer"
              aria-expanded={activeMenu === 'sleep'}
            >
              <IconMoon size={13} />
              {sleepAt !== null ? <span>{sleepRemainingMins}m</span> : null}
            </button>
            {activeMenu === 'sleep' ? (
              <div className="player-speed-menu" role="menu">
                {SLEEP_TIMER_MINUTES.map((minutes) => (
                  <button
                    key={minutes}
                    type="button"
                    role="menuitem"
                    onClick={() => setSleepMinutes(minutes)}
                  >
                    {minutes} min
                  </button>
                ))}
                <button
                  type="button"
                  role="menuitem"
                  className={sleepAt === null ? 'is-active' : ''}
                  onClick={() => setSleepMinutes(null)}
                >
                  Off
                </button>
              </div>
            ) : null}
          </div>

          <div className="player-chapters">
            <button
              type="button"
              className={`player-speed-button${chapters.length > 0 ? ' has-chapters' : ''}`}
              onClick={() => toggleMenu('chapters')}
              disabled={!hasEpisode}
              title="Chapters"
              aria-label="Chapters"
              aria-expanded={activeMenu === 'chapters'}
            >
              <IconChapters size={14} />
            </button>
            {activeMenu === 'chapters' ? (
              <div className="player-speed-menu player-chapter-menu" role="menu">
                {chapters.length === 0 ? (
                  <div className="chapter-empty">No chapters available</div>
                ) : (
                  chapters.map((chapter) => (
                    <button
                      key={chapter.id}
                      type="button"
                      role="menuitem"
                      className={currentChapter?.id === chapter.id ? 'is-active' : ''}
                      onClick={() => {
                        onSeek(chapter.startSecs)
                        setActiveMenu(null)
                      }}
                    >
                      <span className="chapter-time">{formatDuration(chapter.startSecs)}</span>
                      <span className="chapter-title">{chapter.title}</span>
                    </button>
                  ))
                )}
              </div>
            ) : null}
          </div>

          <div className="player-volume">
            <button
              type="button"
              className="icon-button"
              onClick={onToggleMute}
              title={muted || volume === 0 ? 'Unmute' : 'Mute'}
              aria-label={muted || volume === 0 ? 'Unmute' : 'Mute'}
            >
              {muted || volume === 0 ? <IconVolumeMute size={16} /> : <IconVolume size={16} />}
            </button>
            <input
              type="range"
              min={0}
              max={1}
              step={0.01}
              value={muted ? 0 : volume}
              onChange={(event) => onSetVolume(Number(event.target.value))}
              aria-label="Volume"
              style={{ '--progress': `${(muted ? 0 : volume) * 100}%` } as React.CSSProperties}
            />
          </div>

          <button
            type="button"
            className={`icon-button drawer-toggle-btn${rightDrawer === 'queue' ? ' is-active' : ''}`}
            onClick={() => toggleRightDrawer('queue')}
            title="Up Next queue"
            aria-label="Toggle Up Next queue"
            aria-pressed={rightDrawer === 'queue'}
          >
            <IconListMusic size={16} />
            {queueCount > 0 ? <span className="icon-badge">{queueCount}</span> : null}
          </button>
        </div>
      </div>
    </div>
  )
}
