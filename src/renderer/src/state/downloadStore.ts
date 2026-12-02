import { create } from 'zustand'
import type { DownloadQueueItem } from '@shared/types'

export interface DownloadState {
  /** Active, queued, paused, or errored downloads keyed by episode id. */
  items: Record<number, DownloadQueueItem>

  load: () => Promise<void>
  upsert: (item: DownloadQueueItem) => void
  remove: (episodeId: number) => void
}

const isTerminalState = (state: DownloadQueueItem['state']): boolean =>
  state === 'done' || state === 'none'

/**
 * Isolates high-frequency download progress ticks (every 250ms) from
 * `episodeStore.episodes` so active downloads never trigger full list re-renders.
 */
export const useDownloadStore = create<DownloadState>((set) => ({
  items: {},

  load: async () => {
    try {
      const list = await window.api.listDownloads()
      const next: Record<number, DownloadQueueItem> = {}
      for (const item of list) {
        if (!isTerminalState(item.state)) {
          next[item.episodeId] = item
        }
      }
      set({ items: next })
    } catch {
      // Keep existing state if IPC fails.
    }
  },

  upsert: (item) =>
    set((state) => {
      if (isTerminalState(item.state)) {
        if (!(item.episodeId in state.items)) return state
        const next = { ...state.items }
        delete next[item.episodeId]
        return { items: next }
      }
      return {
        items: {
          ...state.items,
          [item.episodeId]: item
        }
      }
    }),

  remove: (episodeId) =>
    set((state) => {
      if (!(episodeId in state.items)) return state
      const next = { ...state.items }
      delete next[episodeId]
      return { items: next }
    })
}))

export const selectDownloadItem =
  (episodeId: number) =>
  (state: DownloadState): DownloadQueueItem | undefined =>
    state.items[episodeId]

export const selectActiveDownloadCount = (state: DownloadState): number => {
  let count = 0
  for (const item of Object.values(state.items)) {
    if (item.state === 'downloading' || item.state === 'queued') count++
  }
  return count
}

export const selectDownloadCount = (state: DownloadState): number =>
  Object.keys(state.items).length
