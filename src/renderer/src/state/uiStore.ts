import { create } from 'zustand'
import { defaultSortDirection } from '@shared/sortDirection'
import type { Episode, Podcast, SearchScope, SortBy, SortDirection, Theme } from '@shared/types'

export type { SearchScope }
export type ViewFilter = 'all' | 'unplayed' | 'downloaded' | 'favorites'
export type PodcastSort = 'name' | 'recent' | 'unplayed'
export type RightDrawerTab = 'queue' | 'downloads' | 'details'

export type ContextMenuState =
  | { x: number; y: number; kind: 'episode'; episode: Episode }
  | { x: number; y: number; kind: 'podcast'; podcast: Podcast }
  | null

interface UiState {
  theme: Theme
  searchTerm: string
  searchScope: SearchScope
  sortBy: SortBy
  direction: SortDirection
  userPickedSortWhileSearching: boolean
  viewFilter: ViewFilter
  podcastSort: PodcastSort
  year: number | null
  descriptionTerm: string
  /** Whether descriptions are shown in the list at all. */
  descriptionsVisible: boolean
  /** Whether shown descriptions skip the line clamp and height cap. */
  descriptionsFull: boolean
  /** Ids of episodes whose description is expanded. */
  expandedEpisodes: Set<number>
  sidebarWidth: number
  selectedPodcastId: number | null
  selectedPlaylistId: number | null
  rightDrawer: RightDrawerTab | null
  detailEpisodeId: number | null
  settingsLoaded: boolean
  isAddPodcastOpen: boolean
  isImportOpen: boolean
  isSettingsOpen: boolean
  isStatsOpen: boolean
  isStorageOpen: boolean
  isOpmlImportOpen: boolean
  isItunesImportOpen: boolean
  isPaletteOpen: boolean
  isShortcutsOpen: boolean
  /** Episodes ticked for a bulk action. */
  selectedEpisodeIds: Set<number>
  lastSelectedEpisodeId: number | null
  contextMenu: ContextMenuState
  toast: { message: string; kind: 'info' | 'error' | 'success' } | null

  setTheme: (theme: Theme) => void
  setSearchTerm: (term: string) => void
  setSearchScope: (scope: SearchScope) => void
  setSortBy: (sortBy: SortBy) => void
  toggleDirection: () => void
  setViewFilter: (filter: ViewFilter) => void
  setPodcastSort: (sort: PodcastSort) => void
  setYear: (year: number | null) => void
  setDescriptionTerm: (term: string) => void
  setDescriptionsVisible: (visible: boolean) => void
  setDescriptionsFull: (full: boolean) => void
  toggleEpisodeExpanded: (episodeId: number) => void
  setSidebarWidth: (width: number) => void
  selectPodcast: (podcastId: number | null) => void
  selectPlaylist: (playlistId: number | null) => void
  openEpisodeDetails: (episodeId: number) => void
  toggleRightDrawer: (tab: RightDrawerTab) => void
  closeRightDrawer: () => void
  setSettingsLoaded: (loaded: boolean) => void
  setAddPodcastOpen: (open: boolean) => void
  setImportOpen: (open: boolean) => void
  setSettingsOpen: (open: boolean) => void
  setStatsOpen: (open: boolean) => void
  setStorageOpen: (open: boolean) => void
  setOpmlImportOpen: (open: boolean) => void
  setItunesImportOpen: (open: boolean) => void
  setPaletteOpen: (open: boolean) => void
  setShortcutsOpen: (open: boolean) => void
  toggleEpisodeSelected: (episodeId: number) => void
  selectEpisodeRange: (episodeIds: number[], targetId: number) => void
  setSelection: (episodeIds: number[]) => void
  clearSelection: () => void
  openContextMenu: (menu: NonNullable<ContextMenuState>) => void
  closeContextMenu: () => void
  clearFilters: () => void
  showToast: (message: string, kind?: 'info' | 'error' | 'success') => void
  hideToast: () => void
}

function themeBeforePaint(): Theme {
  const injected = (globalThis as { jTunesInitialTheme?: unknown }).jTunesInitialTheme
  return injected === 'light' ? 'light' : 'dark'
}

export const useUiStore = create<UiState>((set) => ({
  theme: themeBeforePaint(),
  searchTerm: '',
  searchScope: 'all',
  sortBy: 'release_date',
  direction: 'desc',
  userPickedSortWhileSearching: false,
  viewFilter: 'all',
  podcastSort: 'name',
  year: null,
  descriptionTerm: '',
  descriptionsVisible: false,
  descriptionsFull: false,
  expandedEpisodes: new Set<number>(),
  sidebarWidth: 260,
  selectedPodcastId: null,
  selectedPlaylistId: null,
  rightDrawer: null,
  detailEpisodeId: null,
  settingsLoaded: false,
  isAddPodcastOpen: false,
  isImportOpen: false,
  isSettingsOpen: false,
  isStatsOpen: false,
  isStorageOpen: false,
  isOpmlImportOpen: false,
  isItunesImportOpen: false,
  isPaletteOpen: false,
  isShortcutsOpen: false,
  selectedEpisodeIds: new Set<number>(),
  lastSelectedEpisodeId: null,
  contextMenu: null,
  toast: null,

  setTheme: (theme) => set({ theme }),
  setSearchTerm: (searchTerm) =>
    set((state) => {
      if (!searchTerm.trim()) {
        return {
          searchTerm,
          userPickedSortWhileSearching: false,
          ...(state.sortBy === 'relevance'
            ? { sortBy: 'release_date' as SortBy, direction: 'desc' as SortDirection }
            : {})
        }
      }
      return { searchTerm }
    }),
  setSearchScope: (searchScope) => set({ searchScope }),
  setSortBy: (sortBy) =>
    set((state) => ({
      sortBy,
      direction: defaultSortDirection(sortBy),
      userPickedSortWhileSearching:
        state.searchTerm.trim().length > 0 ? true : state.userPickedSortWhileSearching
    })),
  toggleDirection: () =>
    set((state) => ({ direction: state.direction === 'asc' ? 'desc' : 'asc' })),
  setViewFilter: (viewFilter) => set({ viewFilter }),
  setPodcastSort: (podcastSort) => set({ podcastSort }),
  setYear: (year) => set({ year }),
  setDescriptionTerm: (descriptionTerm) => set({ descriptionTerm }),
  setDescriptionsVisible: (descriptionsVisible) => set({ descriptionsVisible }),
  setDescriptionsFull: (descriptionsFull) => set({ descriptionsFull }),
  toggleEpisodeExpanded: (episodeId) =>
    set((state) => {
      const next = new Set(state.expandedEpisodes)
      if (next.has(episodeId)) next.delete(episodeId)
      else next.add(episodeId)
      return { expandedEpisodes: next }
    }),
  setSidebarWidth: (sidebarWidth) => set({ sidebarWidth }),
  selectPodcast: (selectedPodcastId) => set({ selectedPodcastId, selectedPlaylistId: null }),
  selectPlaylist: (selectedPlaylistId) => set({ selectedPlaylistId, selectedPodcastId: null }),
  openEpisodeDetails: (episodeId) => set({ detailEpisodeId: episodeId, rightDrawer: 'details' }),
  toggleRightDrawer: (tab) =>
    set((state) => ({ rightDrawer: state.rightDrawer === tab ? null : tab })),
  closeRightDrawer: () => set({ rightDrawer: null }),
  setSettingsLoaded: (settingsLoaded) => set({ settingsLoaded }),
  setAddPodcastOpen: (isAddPodcastOpen) => set({ isAddPodcastOpen }),
  setImportOpen: (isImportOpen) => set({ isImportOpen }),
  setSettingsOpen: (isSettingsOpen) => set({ isSettingsOpen }),
  setStatsOpen: (isStatsOpen) => set({ isStatsOpen }),
  setStorageOpen: (isStorageOpen) => set({ isStorageOpen }),
  setOpmlImportOpen: (isOpmlImportOpen) => set({ isOpmlImportOpen }),
  setItunesImportOpen: (isItunesImportOpen) => set({ isItunesImportOpen }),
  setPaletteOpen: (isPaletteOpen) => set({ isPaletteOpen }),
  setShortcutsOpen: (isShortcutsOpen) => set({ isShortcutsOpen }),
  toggleEpisodeSelected: (episodeId) =>
    set((state) => {
      const next = new Set(state.selectedEpisodeIds)
      if (next.has(episodeId)) next.delete(episodeId)
      else next.add(episodeId)
      return { selectedEpisodeIds: next, lastSelectedEpisodeId: episodeId }
    }),
  selectEpisodeRange: (episodeIds, targetId) =>
    set((state) => {
      const next = new Set(state.selectedEpisodeIds)
      const anchorId = state.lastSelectedEpisodeId
      const targetIdx = episodeIds.indexOf(targetId)
      const anchorIdx = anchorId !== null ? episodeIds.indexOf(anchorId) : -1

      if (anchorIdx === -1 || targetIdx === -1) {
        next.add(targetId)
      } else {
        const start = Math.min(anchorIdx, targetIdx)
        const end = Math.max(anchorIdx, targetIdx)
        for (let i = start; i <= end; i++) {
          next.add(episodeIds[i])
        }
      }

      return { selectedEpisodeIds: next, lastSelectedEpisodeId: targetId }
    }),
  setSelection: (episodeIds) =>
    set({
      selectedEpisodeIds: new Set(episodeIds),
      lastSelectedEpisodeId: episodeIds.length > 0 ? episodeIds[episodeIds.length - 1] : null
    }),
  clearSelection: () =>
    set({ selectedEpisodeIds: new Set<number>(), lastSelectedEpisodeId: null }),
  openContextMenu: (contextMenu) => set({ contextMenu }),
  closeContextMenu: () => set({ contextMenu: null }),
  clearFilters: () =>
    set((state) => ({
      searchTerm: '',
      searchScope: 'all',
      viewFilter: 'all',
      year: null,
      descriptionTerm: '',
      userPickedSortWhileSearching: false,
      ...(state.sortBy === 'relevance'
        ? { sortBy: 'release_date' as SortBy, direction: 'desc' as SortDirection }
        : {})
    })),
  showToast: (message, kind = 'info') => set({ toast: { message, kind } }),
  hideToast: () => set({ toast: null })
}))
