import { useMemo } from 'react'
import { useUiStore } from '../../state/uiStore'
import { useEpisodeStore } from '../../state/episodeStore'

export interface BulkActionsBarProps {
  count: number
  busy: boolean
  onMarkPlayed: () => void
  onMarkUnplayed: () => void
  onAddToQueue: () => void
  onDownloadSelected: () => void
  onDeleteDownloads: () => void
  onSelectAll: () => void
  onClear: () => void
}

/**
 * The action strip shown while one or more episodes are selected.
 */
export function BulkActionsBar({
  count,
  busy,
  onMarkPlayed,
  onMarkUnplayed,
  onAddToQueue,
  onDownloadSelected,
  onDeleteDownloads,
  onSelectAll,
  onClear
}: BulkActionsBarProps): React.JSX.Element {
  const selectedEpisodeIds = useUiStore((s) => s.selectedEpisodeIds)
  const episodes = useEpisodeStore((s) => s.episodes)

  const hasDownloadedSelected = useMemo(() => {
    for (const episode of episodes) {
      if (selectedEpisodeIds.has(episode.id) && episode.downloadState === 'done') {
        return true
      }
    }
    return false
  }, [episodes, selectedEpisodeIds])

  return (
    <div className="bulk-bar">
      <span className="bulk-count">{count} selected</span>

      <div className="bulk-actions">
        <button type="button" className="button button-small" onClick={onMarkPlayed} disabled={busy}>
          Mark played
        </button>
        <button
          type="button"
          className="button button-small"
          onClick={onMarkUnplayed}
          disabled={busy}
        >
          Mark unplayed
        </button>
        <button type="button" className="button button-small" onClick={onAddToQueue} disabled={busy}>
          Add to Up Next
        </button>
        <button
          type="button"
          className="button button-small"
          onClick={onDownloadSelected}
          disabled={busy}
        >
          Download
        </button>
        {hasDownloadedSelected ? (
          <button
            type="button"
            className="button button-small button-danger"
            onClick={onDeleteDownloads}
            disabled={busy}
          >
            Delete downloads
          </button>
        ) : null}
        <button type="button" className="button button-small" onClick={onSelectAll} disabled={busy}>
          Select all loaded
        </button>
        <button type="button" className="button button-small" onClick={onClear} disabled={busy}>
          Clear
        </button>
      </div>
    </div>
  )
}
