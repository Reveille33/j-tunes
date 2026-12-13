import type { YearCount } from './types'

/**
 * The year to keep when the dropdown's options change.
 * A year the current show does not have becomes All years (`null`).
 */
export function yearForShow(selected: number | null, years: number[]): number | null {
  if (selected == null) return null
  return years.includes(selected) ? selected : null
}

/**
 * Years to show in the dropdown.
 * When a search or other restrictive filter is active, years with no matches
 * are hidden. The year the user already picked stays, even at zero.
 */
export function visibleYearCounts(
  counts: YearCount[],
  selected: number | null,
  hideEmpty: boolean
): YearCount[] {
  const visible = hideEmpty ? counts.filter((row) => row.count > 0) : counts.slice()
  if (selected != null && !visible.some((row) => row.year === selected)) {
    const existing = counts.find((row) => row.year === selected)
    visible.push({ year: selected, count: existing?.count ?? 0 })
    visible.sort((a, b) => b.year - a.year)
  }
  return visible
}

export function allYearsLabel(total: number): string {
  return `All years (${total.toLocaleString()})`
}

export function yearLabel(year: number, count: number): string {
  return `${year} (${count.toLocaleString()})`
}

/** Match total for the filter bar while a search is active. */
export function matchCountLabel(
  listTotal: number,
  matchTotal: number,
  yearSelected: boolean
): string {
  if (yearSelected && listTotal !== matchTotal) {
    return `${listTotal.toLocaleString()} of ${matchTotal.toLocaleString()} matches`
  }
  const noun = matchTotal === 1 ? 'match' : 'matches'
  return `${matchTotal.toLocaleString()} ${noun}`
}
