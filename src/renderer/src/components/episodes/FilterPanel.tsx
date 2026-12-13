import { useUiStore, type ViewFilter } from '../../state/uiStore'
import { usePodcastStore } from '../../state/podcastStore'
import { useEpisodeStore } from '../../state/episodeStore'
import { IconChevronDown, IconChevronUp, IconX } from '../Icons'
import type { SortBy } from '@shared/types'
import { allYearsLabel, matchCountLabel, visibleYearCounts, yearLabel } from '@shared/yearFilter'

const FILTERS: { id: ViewFilter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'unplayed', label: 'Unplayed' },
  { id: 'downloaded', label: 'Downloaded' },
  { id: 'favorites', label: 'Favorites' }
]

const BASE_SORTS: { id: SortBy; label: string }[] = [
  { id: 'release_date', label: 'Release date' },
  { id: 'title', label: 'Title' },
  { id: 'duration', label: 'Duration' },
  { id: 'podcast', label: 'Podcast' }
]

/**
 * The toolbar above the episode list: quick view tabs, year filter, sort
 * control, global description toggle, live result count, and one-click clear.
 */
export function FilterPanel(): React.JSX.Element {
  const viewFilter = useUiStore((s) => s.viewFilter)
  const setViewFilter = useUiStore((s) => s.setViewFilter)
  const searchTerm = useUiStore((s) => s.searchTerm)
  const descriptionTerm = useUiStore((s) => s.descriptionTerm)
  const sortBy = useUiStore((s) => s.sortBy)
  const setSortBy = useUiStore((s) => s.setSortBy)
  const userPickedSortWhileSearching = useUiStore((s) => s.userPickedSortWhileSearching)
  const direction = useUiStore((s) => s.direction)
  const toggleDirection = useUiStore((s) => s.toggleDirection)
  const year = useUiStore((s) => s.year)
  const setYear = useUiStore((s) => s.setYear)
  const descriptionsVisible = useUiStore((s) => s.descriptionsVisible)
  const setDescriptionsVisible = useUiStore((s) => s.setDescriptionsVisible)
  const clearFilters = useUiStore((s) => s.clearFilters)
  const descriptionsFull = useUiStore((s) => s.descriptionsFull)
  const setDescriptionsFull = useUiStore((s) => s.setDescriptionsFull)
  const yearCounts = usePodcastStore((s) => s.yearCounts)
  const matchTotal = usePodcastStore((s) => s.matchTotal)
  const yearCountsReady = usePodcastStore((s) => s.yearCountsReady)
  const total = useEpisodeStore((s) => s.total)
  const loading = useEpisodeStore((s) => s.loading)

  const isSearching = searchTerm.trim().length > 0
  const effectiveSortBy: SortBy =
    isSearching && !userPickedSortWhileSearching ? 'relevance' : sortBy

  const sortOptions = isSearching
    ? [{ id: 'relevance' as SortBy, label: 'Relevance' }, ...BASE_SORTS]
    : BASE_SORTS

  const hasActiveFilters =
    isSearching ||
    descriptionTerm.trim().length > 0 ||
    year !== null ||
    viewFilter !== 'all'
  const hideEmptyYears = isSearching || descriptionTerm.trim().length > 0 || viewFilter !== 'all'
  const yearOptions = visibleYearCounts(yearCounts, year, hideEmptyYears)
  const resultLabel =
    loading && total === 0
      ? 'Loading…'
      : isSearching
        ? matchCountLabel(total, matchTotal, year != null)
        : `${total.toLocaleString()} ${total === 1 ? 'episode' : 'episodes'}`

  const handleToggleDescriptions = (checked: boolean) => {
    setDescriptionsVisible(checked)
    void window.api.setSetting('globalDescriptionsVisible', checked)
  }

  return (
    <div className="filter-panel">
      <div className="filter-group filter-tabs" role="tablist" aria-label="Episode filter">
        {FILTERS.map((filter) => (
          <button
            key={filter.id}
            type="button"
            role="tab"
            aria-selected={viewFilter === filter.id}
            className={`filter-tab${viewFilter === filter.id ? ' is-active' : ''}`}
            onClick={() => setViewFilter(filter.id)}
          >
            {filter.label}
          </button>
        ))}
      </div>

      <div className="filter-group">
        <label className="filter-label" htmlFor="year-filter">
          Year
        </label>
        <select
          id="year-filter"
          className="filter-select filter-select-year"
          value={year ?? ''}
          onChange={(event) => {
            const value = event.target.value
            setYear(value ? Number(value) : null)
          }}
        >
          <option value="">{yearCountsReady ? allYearsLabel(matchTotal) : 'All years'}</option>
          {yearOptions.map((row) => (
            <option key={row.year} value={row.year}>
              {yearLabel(row.year, row.count)}
            </option>
          ))}
        </select>
      </div>

      <div className="filter-group">
        <label className="filter-label" htmlFor="sort-filter">
          Sort
        </label>
        <select
          id="sort-filter"
          className="filter-select"
          value={effectiveSortBy}
          onChange={(event) => setSortBy(event.target.value as SortBy)}
        >
          {sortOptions.map((sort) => (
            <option key={sort.id} value={sort.id}>
              {sort.label}
            </option>
          ))}
        </select>
        <button
          type="button"
          className="icon-button icon-button-sm"
          onClick={toggleDirection}
          disabled={effectiveSortBy === 'relevance'}
          title={direction === 'asc' ? 'Ascending' : 'Descending'}
          aria-label={`Sort ${direction === 'asc' ? 'ascending' : 'descending'}`}
        >
          {direction === 'asc' ? <IconChevronUp size={14} /> : <IconChevronDown size={14} />}
        </button>
      </div>

      <div className="filter-group">
        <label className="filter-toggle">
          <input
            type="checkbox"
            checked={descriptionsVisible}
            onChange={(event) => handleToggleDescriptions(event.target.checked)}
          />
          <span>Show descriptions</span>
        </label>
        <label className="filter-toggle">
          <input
            type="checkbox"
            checked={descriptionsFull}
            onChange={(event) => setDescriptionsFull(event.target.checked)}
          />
          <span>Show full descriptions</span>
        </label>
      </div>

      <div className="filter-group filter-group-end">
        {hasActiveFilters ? (
          <button
            type="button"
            className="button button-small filter-clear-btn"
            onClick={clearFilters}
            title="Clear all active filters"
          >
            <IconX size={13} />
            <span>Clear filters</span>
          </button>
        ) : null}

        <span className="filter-result-count" aria-live="polite">
          {resultLabel}
        </span>
      </div>
    </div>
  )
}
