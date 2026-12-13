import { useCallback, useEffect, useRef } from 'react'
import { useEpisodeStore } from '../state/episodeStore'
import { usePodcastStore } from '../state/podcastStore'
import { useUiStore } from '../state/uiStore'
import { isCurrentEpisodePage } from '@shared/episodePaging'
import { MAX_LOADED_EPISODES, PAGE_SIZE, SEARCH_DEBOUNCE_MS } from '@shared/constants'
import type { EpisodeQuery } from '@shared/types'

/**
 * Loads episodes for the current filters, sort and search term.
 *
 * Text search terms are debounced so typing does not fire a query per
 * keystroke, while tab, podcast, year, scope, and sort changes run immediately.
 * Results are fetched in pages so a 50k-episode library never sends more than
 * the renderer can hold.
 */
export function useEpisodes(): {
  refresh: () => Promise<void>
  loadMore: () => Promise<void>
} {
  const searchTerm = useUiStore((s) => s.searchTerm)
  const searchScope = useUiStore((s) => s.searchScope)
  const sortBy = useUiStore((s) => s.sortBy)
  const direction = useUiStore((s) => s.direction)
  const userPickedSortWhileSearching = useUiStore((s) => s.userPickedSortWhileSearching)
  const viewFilter = useUiStore((s) => s.viewFilter)
  const year = useUiStore((s) => s.year)
  const descriptionTerm = useUiStore((s) => s.descriptionTerm)
  const selectedPodcastId = useUiStore((s) => s.selectedPodcastId)

  const requestId = useRef(0)
  const loadId = useRef(0)
  const prevTextRef = useRef({ searchTerm, descriptionTerm })

  const buildQuery = useCallback(
    (offset: number): EpisodeQuery => {
      const trimmedSearch = searchTerm.trim()
      const effectiveSortBy =
        trimmedSearch && !userPickedSortWhileSearching ? 'relevance' : sortBy

      return {
        filters: {
          text: trimmedSearch || null,
          searchScope: trimmedSearch ? searchScope : null,
          podcastId: selectedPodcastId,
          year,
          played: viewFilter === 'unplayed' ? false : null,
          downloadState: viewFilter === 'downloaded' ? 'done' : null,
          favorite: viewFilter === 'favorites' ? true : null,
          descriptionTerm: descriptionTerm.trim() || null
        },
        sortBy: effectiveSortBy,
        direction,
        limit: PAGE_SIZE,
        offset
      }
    },
    [
      searchTerm,
      searchScope,
      selectedPodcastId,
      year,
      viewFilter,
      descriptionTerm,
      sortBy,
      direction,
      userPickedSortWhileSearching
    ]
  )

  const refresh = useCallback(async () => {
    const id = ++requestId.current
    const store = useEpisodeStore.getState()
    store.setLoading(true)
    store.setLoadingMore(false)

    try {
      const query = buildQuery(0)
      const filters = query.filters ?? {}
      const [page, yearCounts] = await Promise.all([
        window.api.queryEpisodes(query),
        window.api.listYearCounts({
          podcastId: filters.podcastId,
          played: filters.played,
          downloadState: filters.downloadState,
          descriptionTerm: filters.descriptionTerm,
          text: filters.text,
          searchScope: filters.searchScope,
          favorite: filters.favorite
        })
      ])
      // Ignore a response that a newer request has superseded.
      if (id !== requestId.current) return
      useEpisodeStore.getState().setEpisodes(page.rows, page.total, page.hasMore)
      usePodcastStore.getState().setYearCounts(yearCounts.counts, yearCounts.total)
    } catch (error) {
      if (id !== requestId.current) return
      useEpisodeStore.getState().setError((error as Error).message)
    }
  }, [buildQuery])

  const loadMore = useCallback(async () => {
    const store = useEpisodeStore.getState()
    if (!store.hasMore || store.loadingMore) return
    if (store.episodes.length >= MAX_LOADED_EPISODES) return

    const startedRequest = requestId.current
    const startedLoad = ++loadId.current
    const offset = store.episodes.length
    store.setLoadingMore(true)
    try {
      const page = await window.api.queryEpisodes(buildQuery(offset))
      if (!isCurrentEpisodePage(startedRequest, requestId.current, startedLoad, loadId.current)) {
        return
      }
      const current = useEpisodeStore.getState()
      // A refresh replaced the list while this page was in flight.
      if (current.episodes.length !== offset) return
      current.appendEpisodes(page.rows, page.total, page.hasMore)
    } catch {
      // A failed page load leaves the already-loaded rows intact.
    } finally {
      if (isCurrentEpisodePage(startedRequest, requestId.current, startedLoad, loadId.current)) {
        useEpisodeStore.getState().setLoadingMore(false)
      }
    }
  }, [buildQuery])

  // Debounce text input changes; run tab, podcast, year, scope, and sort changes immediately.
  useEffect(() => {
    const textChanged =
      prevTextRef.current.searchTerm !== searchTerm ||
      prevTextRef.current.descriptionTerm !== descriptionTerm
    prevTextRef.current = { searchTerm, descriptionTerm }

    if (textChanged) {
      const timer = setTimeout(() => {
        void refresh()
      }, SEARCH_DEBOUNCE_MS)
      return () => clearTimeout(timer)
    }

    void refresh()
    return undefined
  }, [refresh, searchTerm, descriptionTerm])

  return { refresh, loadMore }
}
