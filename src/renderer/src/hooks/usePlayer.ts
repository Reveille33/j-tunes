import { useCallback, useEffect, useRef } from 'react'
import { usePlayerStore } from '../state/playerStore'
import { useUiStore } from '../state/uiStore'
import { useEpisodeStore } from '../state/episodeStore'
import { useQueueStore } from '../state/queueStore'
import { playbackErrorMessage } from '@shared/playbackError'
import {
  PLAYBACK_SPEEDS,
  POSITION_SAVE_INTERVAL_MS,
  RESUME_MIN_SECONDS,
  RESUME_TAIL_SECONDS
} from '@shared/constants'
import type { Episode } from '@shared/types'

interface VoiceBoostGraph {
  audio: HTMLAudioElement
  ctx: AudioContext
  source: MediaElementAudioSourceNode
  compressor: DynamicsCompressorNode
  gain: GainNode
  boosted: boolean
}

/**
 * Drives the persistent `<audio>` element.
 *
 * Handles loading a source, remembering the last playback position (both in
 * memory and in the database), skip controls, playback speed presets,
 * Web Audio voice boost, chapters loading, and OS MediaSession integration.
 */
export function usePlayer(
  audio: HTMLAudioElement | null,
  options: {
    onEnded?: (episodeId: number) => void
    onNextTrack?: (episodeId: number) => void
  } = {}
): {
  playEpisode: (episode: Episode) => Promise<void>
  togglePlay: () => void
  skip: (seconds: number) => void
  setRate: (rate: number) => void
  cycleRate: (direction: -1 | 1) => void
  setVolume: (volume: number) => void
  toggleMute: () => void
  seek: (position: number) => void
  stopIfPodcast: (podcastId: number) => void
  setVoiceBoost: (enabled: boolean) => void
} {
  const episodeIdRef = useRef<number | null>(null)
  const saveTimer = useRef<number | null>(null)
  const autoMarkedRef = useRef(false)
  const audioGraphRef = useRef<VoiceBoostGraph | null>(null)
  const playEpisodeRef = useRef<(episode: Episode) => Promise<void>>(async () => undefined)
  const onEnded = options.onEnded
  const onNextTrack = options.onNextTrack

  const episodeId = usePlayerStore((s) => s.episodeId)
  const episodeTitle = usePlayerStore((s) => s.episodeTitle)
  const podcastTitle = usePlayerStore((s) => s.podcastTitle)
  const artworkUrl = usePlayerStore((s) => s.artworkUrl)
  const playing = usePlayerStore((s) => s.playing)
  const rate = usePlayerStore((s) => s.rate)
  const volume = usePlayerStore((s) => s.volume)
  const voiceBoost = usePlayerStore((s) => s.voiceBoost)

  /** Updates OS MediaSession position state safely when duration is finite. */
  const updatePositionState = useCallback(() => {
    if (!audio || !('mediaSession' in navigator) || !navigator.mediaSession.setPositionState) {
      return
    }
    const duration = audio.duration
    const position = audio.currentTime
    if (!Number.isFinite(duration) || duration <= 0 || !Number.isFinite(position)) {
      return
    }
    try {
      navigator.mediaSession.setPositionState({
        duration,
        playbackRate: audio.playbackRate || 1,
        position: Math.max(0, Math.min(position, duration))
      })
    } catch {
      // Ignore transient invalid states while loading or seeking.
    }
  }, [audio])

  /** Lazily wires Web Audio compressor + gain for Voice Boost. */
  const applyVoiceBoost = useCallback(
    (enabled: boolean) => {
      if (!audio) return

      const existing = audioGraphRef.current
      if (!enabled) {
        if (existing && existing.audio === audio && existing.boosted) {
          try {
            existing.source.disconnect()
            existing.compressor.disconnect()
            existing.gain.disconnect()
            existing.gain.gain.value = 1.0
            existing.source.connect(existing.gain)
            existing.gain.connect(existing.ctx.destination)
            existing.boosted = false
          } catch {
            // Keep playback unaffected if disconnection fails.
          }
        }
        return
      }

      try {
        let graph = existing && existing.audio === audio ? existing : null
        if (!graph) {
          const ctx = new AudioContext()
          const source = ctx.createMediaElementSource(audio)
          const compressor = ctx.createDynamicsCompressor()
          compressor.threshold.value = -24
          compressor.knee.value = 18
          compressor.ratio.value = 4
          compressor.attack.value = 0.003
          compressor.release.value = 0.25

          const gain = ctx.createGain()
          gain.gain.value = 1.35

          source.connect(compressor)
          compressor.connect(gain)
          gain.connect(ctx.destination)

          graph = { audio, ctx, source, compressor, gain, boosted: true }
          audioGraphRef.current = graph
        } else if (!graph.boosted) {
          graph.source.disconnect()
          graph.compressor.disconnect()
          graph.gain.disconnect()
          graph.gain.gain.value = 1.35
          graph.source.connect(graph.compressor)
          graph.compressor.connect(graph.gain)
          graph.gain.connect(graph.ctx.destination)
          graph.boosted = true
        }

        if (graph.ctx.state === 'suspended') {
          void graph.ctx.resume().catch(() => undefined)
        }
      } catch {
        // Remote streams without CORS headers or restricted AudioContext states
        // should never break playback.
      }
    },
    [audio]
  )

  // Clean up Web Audio context on unmount or audio element replacement.
  useEffect(() => {
    return () => {
      const graph = audioGraphRef.current
      if (graph) {
        audioGraphRef.current = null
        void graph.ctx.close().catch(() => undefined)
      }
    }
  }, [audio])

  // Keep audio element synced whenever rate, volume, or voiceBoost change in store
  // (e.g., when defaults are loaded or modified in Settings).
  useEffect(() => {
    if (!audio) return
    audio.playbackRate = rate
    updatePositionState()
  }, [audio, rate, updatePositionState])

  useEffect(() => {
    if (!audio) return
    audio.volume = volume
    if (volume === 0) {
      audio.muted = true
      if (!usePlayerStore.getState().muted) {
        usePlayerStore.getState().setMuted(true)
      }
    } else if (audio.muted) {
      audio.muted = false
      if (usePlayerStore.getState().muted) {
        usePlayerStore.getState().setMuted(false)
      }
    }
  }, [audio, volume])

  useEffect(() => {
    applyVoiceBoost(voiceBoost)
  }, [voiceBoost, applyVoiceBoost])

  /** Persists the current position for the episode being played. */
  const savePosition = useCallback(() => {
    if (!audio) return
    const id = episodeIdRef.current
    if (id === null) return
    const position = audio.currentTime
    useEpisodeStore.getState().patchEpisode(id, { playPosition: position })
    void window.api.savePlaybackPosition(id, position, audio.duration || 0)
  }, [audio])

  // Keep the store in step with the element's actual playback state.
  useEffect(() => {
    if (!audio) return

    const store = usePlayerStore.getState()

    const onTimeUpdate = () => {
      store.setPosition(audio.currentTime)

      // Mark the episode played once we are within the resume tail of the end,
      // so skipping the final seconds still counts as finished.
      const id = episodeIdRef.current
      const total = audio.duration
      if (
        id !== null &&
        !autoMarkedRef.current &&
        Number.isFinite(total) &&
        total > 0 &&
        audio.currentTime >= total - RESUME_TAIL_SECONDS
      ) {
        autoMarkedRef.current = true
        const position = audio.currentTime
        const duration = audio.duration || 0
        // Save the playhead before mark-played clears it, so the tail is
        // counted once and the following save is not a jump from zero.
        void window.api.savePlaybackPosition(id, position, duration).then(() => {
          void window.api.setPlayed(id, true)
        })
        useEpisodeStore.getState().patchEpisode(id, { played: true })
      }
    }
    const onDurationChange = () => {
      if (Number.isFinite(audio.duration) && audio.duration > 0) {
        store.setDuration(audio.duration)
        updatePositionState()
      }
    }
    const onProgress = () => {
      if (audio.buffered.length > 0) {
        store.setBuffered(audio.buffered.end(audio.buffered.length - 1))
      }
    }
    const onPlay = () => {
      store.setPlaying(true)
      if (audioGraphRef.current?.ctx.state === 'suspended') {
        void audioGraphRef.current.ctx.resume().catch(() => undefined)
      }
      updatePositionState()
    }
    const onPause = () => {
      store.setPlaying(false)
      updatePositionState()
    }
    const onWaiting = () => store.setLoading(true)
    const onPlaying = () => store.setLoading(false)
    const onError = () => {
      const message = playbackErrorMessage(audio.error?.code)
      usePlayerStore.getState().setError(message)
      usePlayerStore.getState().setPlaying(false)
      usePlayerStore.getState().setLoading(false)
      useUiStore.getState().showToast(message, 'error')
    }
    const onEndedHandler = () => {
      store.setPlaying(false)
      store.setPosition(audio.duration || 0)
      savePosition()
      const id = episodeIdRef.current
      if (id !== null) onEnded?.(id)
    }

    audio.addEventListener('timeupdate', onTimeUpdate)
    audio.addEventListener('durationchange', onDurationChange)
    audio.addEventListener('loadedmetadata', onDurationChange)
    audio.addEventListener('progress', onProgress)
    audio.addEventListener('play', onPlay)
    audio.addEventListener('pause', onPause)
    audio.addEventListener('waiting', onWaiting)
    audio.addEventListener('playing', onPlaying)
    audio.addEventListener('ended', onEndedHandler)
    audio.addEventListener('error', onError)

    return () => {
      audio.removeEventListener('timeupdate', onTimeUpdate)
      audio.removeEventListener('durationchange', onDurationChange)
      audio.removeEventListener('loadedmetadata', onDurationChange)
      audio.removeEventListener('progress', onProgress)
      audio.removeEventListener('play', onPlay)
      audio.removeEventListener('pause', onPause)
      audio.removeEventListener('waiting', onWaiting)
      audio.removeEventListener('playing', onPlaying)
      audio.removeEventListener('ended', onEndedHandler)
      audio.removeEventListener('error', onError)
    }
  }, [audio, savePosition, onEnded, updatePositionState])

  // Flush the position regularly while playing, and when the app closes.
  useEffect(() => {
    if (saveTimer.current !== null) window.clearInterval(saveTimer.current)
    saveTimer.current = window.setInterval(() => {
      if (audio && !audio.paused) {
        savePosition()
        updatePositionState()
      }
    }, POSITION_SAVE_INTERVAL_MS)

    const onBeforeUnload = () => savePosition()
    window.addEventListener('beforeunload', onBeforeUnload)

    return () => {
      if (saveTimer.current !== null) window.clearInterval(saveTimer.current)
      window.removeEventListener('beforeunload', onBeforeUnload)
    }
  }, [audio, savePosition, updatePositionState])

  // Sleep timer: pause playback once the deadline passes.
  useEffect(() => {
    const timer = window.setInterval(() => {
      const { sleepAt } = usePlayerStore.getState()
      if (sleepAt === null || Date.now() < sleepAt) return
      usePlayerStore.getState().setSleepAt(null)
      if (audio && !audio.paused) {
        audio.pause()
        savePosition()
      }
      useUiStore.getState().showToast('Sleep timer ended — playback paused', 'info')
    }, 5000)
    return () => window.clearInterval(timer)
  }, [audio, savePosition])

  const togglePlay = useCallback(() => {
    if (!audio) return
    if (audio.paused) {
      if (audioGraphRef.current?.ctx.state === 'suspended') {
        void audioGraphRef.current.ctx.resume().catch(() => undefined)
      }
      void audio.play().catch(() => undefined)
    } else {
      audio.pause()
      savePosition()
    }
  }, [audio, savePosition])

  /** Loads an episode and starts playback (or toggles play if already loaded). */
  const playEpisode = useCallback(
    async (episode: Episode) => {
      if (!audio) return

      // Clicking the already-loaded episode toggles play/pause instead of reloading.
      if (episodeIdRef.current === episode.id && audio.src && !audio.error) {
        togglePlay()
        return
      }

      const player = usePlayerStore.getState()

      // Save the outgoing episode's position before switching.
      if (episodeIdRef.current !== null && episodeIdRef.current !== episode.id) {
        savePosition()
      }

      player.setEpisode(
        episode.id,
        episode.title,
        episode.podcastTitle,
        episode.podcastId,
        episode.artworkUrl ?? episode.podcastArtworkUrl
      )
      player.setLoading(true)
      player.setError(null)
      episodeIdRef.current = episode.id
      autoMarkedRef.current = false

      // Load chapters asynchronously without blocking playback startup.
      void window.api
        .getChapters(episode.id)
        .then((chapters) => {
          if (episodeIdRef.current === episode.id) {
            usePlayerStore.getState().setChapters(chapters)
          }
        })
        .catch(() => undefined)

      try {
        const source = await window.api.getMediaSource(episode.id)

        // The user may have selected a different episode while loading.
        if (usePlayerStore.getState().episodeId !== episode.id) return

        const currentPlayer = usePlayerStore.getState()
        currentPlayer.setStreaming(source.streaming)

        if (source.duration && source.duration > 0) {
          currentPlayer.setDuration(source.duration)
        }

        audio.src = source.url
        audio.playbackRate = currentPlayer.rate
        audio.volume = currentPlayer.volume

        // Resume from the fresh DB position when it makes sense.
        const stored = source.playPosition ?? episode.playPosition
        const nearEnd = source.duration !== null && stored > source.duration - RESUME_TAIL_SECONDS
        const shouldResume = stored > RESUME_MIN_SECONDS && !nearEnd

        if (shouldResume) {
          if (audio.readyState >= 1) {
            audio.currentTime = stored
            currentPlayer.setPosition(stored)
          } else {
            const onLoaded = () => {
              if (episodeIdRef.current === episode.id) {
                audio.currentTime = stored
                usePlayerStore.getState().setPosition(stored)
                updatePositionState()
              }
            }
            audio.addEventListener('loadedmetadata', onLoaded, { once: true })
          }
        }

        if (audioGraphRef.current?.ctx.state === 'suspended') {
          void audioGraphRef.current.ctx.resume().catch(() => undefined)
        }

        await audio.play()
        audio.playbackRate = usePlayerStore.getState().rate
        usePlayerStore.getState().setPlaying(true)
        updatePositionState()
      } catch (error) {
        const message = (error as Error).message
        usePlayerStore.getState().setError(message)
        usePlayerStore.getState().setPlaying(false)
        useUiStore.getState().showToast(message, 'error')
      } finally {
        usePlayerStore.getState().setLoading(false)
      }
    },
    [audio, savePosition, togglePlay, updatePositionState]
  )

  playEpisodeRef.current = playEpisode

  const skip = useCallback(
    (seconds: number) => {
      if (!audio) return
      const target = audio.currentTime + seconds
      audio.currentTime = Math.max(0, Math.min(target, audio.duration || target))
      usePlayerStore.getState().setPosition(audio.currentTime)
      updatePositionState()
    },
    [audio, updatePositionState]
  )

  const setRate = useCallback(
    (rate: number) => {
      if (audio) audio.playbackRate = rate
      usePlayerStore.getState().setRate(rate)
      void window.api.setSetting('lastPlaybackSpeed', rate)
    },
    [audio]
  )

  const cycleRate = useCallback(
    (direction: -1 | 1) => {
      const currentRate = usePlayerStore.getState().rate
      const idx = PLAYBACK_SPEEDS.indexOf(currentRate as (typeof PLAYBACK_SPEEDS)[number])
      const nextIdx = Math.max(
        0,
        Math.min(PLAYBACK_SPEEDS.length - 1, (idx >= 0 ? idx : 0) + direction)
      )
      const nextRate = PLAYBACK_SPEEDS[nextIdx]
      if (nextRate !== currentRate) {
        setRate(nextRate)
      }
    },
    [setRate]
  )

  const setVolume = useCallback(
    (volume: number) => {
      const clamped = Math.max(0, Math.min(1, volume))
      if (audio) {
        audio.volume = clamped
        audio.muted = clamped === 0
      }
      const store = usePlayerStore.getState()
      store.setVolume(clamped)
      store.setMuted(clamped === 0)
      void window.api.setSetting('defaultVolume', clamped)
    },
    [audio]
  )

  const toggleMute = useCallback(() => {
    if (!audio) return
    audio.muted = !audio.muted
    usePlayerStore.getState().setMuted(audio.muted)
  }, [audio])

  const seek = useCallback(
    (position: number) => {
      if (!audio) return
      const maxDuration =
        Number.isFinite(audio.duration) && audio.duration > 0
          ? audio.duration
          : usePlayerStore.getState().duration || position
      audio.currentTime = Math.max(0, Math.min(position, maxDuration))
      usePlayerStore.getState().setPosition(audio.currentTime)
      updatePositionState()
    },
    [audio, updatePositionState]
  )

  /** Stops and resets the player if the current episode belongs to the given podcast. */
  const stopIfPodcast = useCallback(
    (podcastId: number) => {
      if (usePlayerStore.getState().podcastId !== podcastId) return
      if (audio) {
        audio.pause()
        audio.removeAttribute('src')
        audio.load()
      }
      episodeIdRef.current = null
      autoMarkedRef.current = false
      usePlayerStore.getState().reset()
    },
    [audio]
  )

  const setVoiceBoost = useCallback((enabled: boolean) => {
    usePlayerStore.getState().setVoiceBoost(enabled)
    void window.api.setSetting('voiceBoost', enabled)
  }, [])

  // Sync OS MediaSession metadata and playback state.
  useEffect(() => {
    if (!('mediaSession' in navigator)) return
    if (episodeId === null) {
      navigator.mediaSession.metadata = null
      navigator.mediaSession.playbackState = 'none'
      return
    }
    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: episodeTitle,
        artist: podcastTitle,
        artwork: artworkUrl ? [{ src: artworkUrl }] : []
      })
    } catch {
      // Ignore malformed artwork URLs or unsupported environments.
    }
    navigator.mediaSession.playbackState = playing ? 'playing' : 'paused'
  }, [episodeId, episodeTitle, podcastTitle, artworkUrl, playing])

  // Wire OS MediaSession hardware/notification controls.
  useEffect(() => {
    if (!audio || !('mediaSession' in navigator)) return

    const ms = navigator.mediaSession
    const setHandler = (
      action: MediaSessionAction,
      handler: MediaSessionActionHandler | null
    ): void => {
      try {
        ms.setActionHandler(action, handler)
      } catch {
        // Some platforms don't support every action.
      }
    }

    setHandler('play', () => {
      if (audio.paused) {
        if (audioGraphRef.current?.ctx.state === 'suspended') {
          void audioGraphRef.current.ctx.resume().catch(() => undefined)
        }
        void audio.play().catch(() => undefined)
      }
    })
    setHandler('pause', () => {
      if (!audio.paused) {
        audio.pause()
        savePosition()
      }
    })
    setHandler('seekbackward', (details) => {
      const offset = details.seekOffset || usePlayerStore.getState().skipBackSecs
      skip(-offset)
    })
    setHandler('seekforward', (details) => {
      const offset = details.seekOffset || usePlayerStore.getState().skipForwardSecs
      skip(offset)
    })
    setHandler('seekto', (details) => {
      if (typeof details.seekTime === 'number') {
        seek(details.seekTime)
      }
    })
    setHandler('nexttrack', () => {
      const id = episodeIdRef.current
      if (id === null) return
      if (onNextTrack) {
        onNextTrack(id)
        return
      }
      savePosition()
      void window.api
        .autoAdvance(id)
        .then((next) => {
          void useQueueStore.getState().load()
          if (next) void playEpisodeRef.current(next)
        })
        .catch(() => undefined)
    })

    return () => {
      setHandler('play', null)
      setHandler('pause', null)
      setHandler('seekbackward', null)
      setHandler('seekforward', null)
      setHandler('seekto', null)
      setHandler('nexttrack', null)
    }
  }, [audio, savePosition, skip, seek, onNextTrack])

  return {
    playEpisode,
    togglePlay,
    skip,
    setRate,
    cycleRate,
    setVolume,
    toggleMute,
    seek,
    stopIfPodcast,
    setVoiceBoost
  }
}
