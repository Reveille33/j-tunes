import { create } from 'zustand'
import type { Chapter } from '@shared/types'

interface PlayerState {
  episodeId: number | null
  episodeTitle: string
  podcastTitle: string
  podcastId: number | null
  artworkUrl: string | null
  playing: boolean
  position: number
  duration: number
  buffered: number
  rate: number
  volume: number
  muted: boolean
  streaming: boolean
  voiceBoost: boolean
  skipBackSecs: number
  skipForwardSecs: number
  chapters: Chapter[]
  showRemainingTime: boolean
  /** True while the source is being loaded. */
  loading: boolean
  error: string | null
  /** Epoch ms at which playback should auto-pause, or null when off. */
  sleepAt: number | null

  setEpisode: (
    episodeId: number | null,
    title: string,
    podcastTitle: string,
    podcastId?: number | null,
    artworkUrl?: string | null
  ) => void
  setPlaying: (playing: boolean) => void
  setPosition: (position: number) => void
  setDuration: (duration: number) => void
  setBuffered: (buffered: number) => void
  setRate: (rate: number) => void
  setVolume: (volume: number) => void
  setMuted: (muted: boolean) => void
  setStreaming: (streaming: boolean) => void
  setVoiceBoost: (voiceBoost: boolean) => void
  setSkipBackSecs: (secs: number) => void
  setSkipForwardSecs: (secs: number) => void
  setChapters: (chapters: Chapter[]) => void
  setShowRemainingTime: (show: boolean) => void
  toggleShowRemainingTime: () => void
  setLoading: (loading: boolean) => void
  setError: (error: string | null) => void
  setSleepAt: (sleepAt: number | null) => void
  reset: () => void
}

export const usePlayerStore = create<PlayerState>((set) => ({
  episodeId: null,
  episodeTitle: '',
  podcastTitle: '',
  podcastId: null,
  artworkUrl: null,
  playing: false,
  position: 0,
  duration: 0,
  buffered: 0,
  rate: 1,
  volume: 1,
  muted: false,
  streaming: false,
  voiceBoost: false,
  skipBackSecs: 15,
  skipForwardSecs: 30,
  chapters: [],
  showRemainingTime: false,
  loading: false,
  error: null,
  sleepAt: null,

  setEpisode: (episodeId, episodeTitle, podcastTitle, podcastId = null, artworkUrl = null) =>
    set({
      episodeId,
      episodeTitle,
      podcastTitle,
      podcastId,
      artworkUrl,
      position: 0,
      duration: 0,
      buffered: 0,
      streaming: false,
      chapters: [],
      error: null
    }),
  setPlaying: (playing) => set({ playing }),
  setPosition: (position) => set({ position }),
  setDuration: (duration) => set({ duration }),
  setBuffered: (buffered) => set({ buffered }),
  setRate: (rate) => set({ rate }),
  setVolume: (volume) => set({ volume }),
  setMuted: (muted) => set({ muted }),
  setStreaming: (streaming) => set({ streaming }),
  setVoiceBoost: (voiceBoost) => set({ voiceBoost }),
  setSkipBackSecs: (skipBackSecs) => set({ skipBackSecs }),
  setSkipForwardSecs: (skipForwardSecs) => set({ skipForwardSecs }),
  setChapters: (chapters) => set({ chapters }),
  setShowRemainingTime: (showRemainingTime) => set({ showRemainingTime }),
  toggleShowRemainingTime: () =>
    set((state) => ({ showRemainingTime: !state.showRemainingTime })),
  setLoading: (loading) => set({ loading }),
  setError: (error) => set({ error }),
  setSleepAt: (sleepAt) => set({ sleepAt }),
  reset: () =>
    set({
      episodeId: null,
      episodeTitle: '',
      podcastTitle: '',
      podcastId: null,
      artworkUrl: null,
      playing: false,
      position: 0,
      duration: 0,
      buffered: 0,
      streaming: false,
      chapters: [],
      loading: false,
      error: null
    })
}))
