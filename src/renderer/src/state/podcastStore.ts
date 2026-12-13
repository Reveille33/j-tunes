import { create } from 'zustand'
import type { Podcast, YearCount } from '@shared/types'

interface PodcastState {
  podcasts: Podcast[]
  years: number[]
  /** Per-year counts for the open view, ignoring the selected year. */
  yearCounts: YearCount[]
  /** Matches for that view, including episodes with no year. */
  matchTotal: number
  yearCountsReady: boolean
  loading: boolean
  error: string | null

  setPodcasts: (podcasts: Podcast[]) => void
  setYears: (years: number[]) => void
  setYearCounts: (counts: YearCount[], total: number) => void
  setLoading: (loading: boolean) => void
  setError: (error: string | null) => void
  updatePodcast: (podcast: Podcast) => void
  removePodcast: (podcastId: number) => void
}

export const usePodcastStore = create<PodcastState>((set) => ({
  podcasts: [],
  years: [],
  yearCounts: [],
  matchTotal: 0,
  yearCountsReady: false,
  loading: false,
  error: null,

  setPodcasts: (podcasts) => set({ podcasts, loading: false, error: null }),
  setYears: (years) => set({ years }),
  setYearCounts: (yearCounts, matchTotal) =>
    set({ yearCounts, matchTotal, yearCountsReady: true }),
  setLoading: (loading) => set({ loading }),
  setError: (error) => set({ error, loading: false }),
  updatePodcast: (podcast) =>
    set((state) => ({
      podcasts: state.podcasts.map((p) => (p.id === podcast.id ? podcast : p))
    })),
  removePodcast: (podcastId) =>
    set((state) => ({
      podcasts: state.podcasts.filter((p) => p.id !== podcastId)
    }))
}))
