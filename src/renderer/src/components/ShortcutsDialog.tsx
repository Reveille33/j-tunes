import { usePlayerStore } from '../state/playerStore'
import { useEscapeKey } from '../hooks/useEscapeKey'
import { IconX } from './Icons'

export interface ShortcutsDialogProps {
  onClose: () => void
}

/** Keyboard help, opened with `?`. */
export function ShortcutsDialog({ onClose }: ShortcutsDialogProps): React.JSX.Element {
  useEscapeKey(onClose)

  const skipBackSecs = usePlayerStore((s) => s.skipBackSecs)
  const skipForwardSecs = usePlayerStore((s) => s.skipForwardSecs)

  const shortcuts: { keys: string; description: string }[] = [
    { keys: 'Ctrl / ⌘ + K', description: 'Open the command palette' },
    { keys: 'Ctrl / ⌘ + ,', description: 'Open Settings' },
    { keys: '?', description: 'Show keyboard shortcuts' },
    { keys: 'Space / K', description: 'Play or pause' },
    {
      keys: '← / →',
      description: `Skip back ${skipBackSecs}s / forward ${skipForwardSecs}s`
    },
    { keys: ', / .', description: 'Decrease / increase playback speed' },
    { keys: '↑ / ↓', description: 'Move between episode rows' },
    { keys: 'Home / End', description: 'Jump to the first / last row' },
    { keys: 'Enter', description: 'Play the focused episode' },
    { keys: 'Shift + Click', description: 'Select a range of episodes' },
    { keys: 'Right-click', description: 'Open episode or podcast context menu' },
    { keys: 'Esc', description: 'Close a dialog or menu' }
  ]

  return (
    <div className="dialog-backdrop" onClick={onClose}>
      <div
        className="dialog dialog-small"
        role="dialog"
        aria-modal="true"
        aria-labelledby="shortcuts-title"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="dialog-header">
          <h2 id="shortcuts-title">Keyboard shortcuts</h2>
          <button type="button" className="icon-button" onClick={onClose} aria-label="Close">
            <IconX size={16} />
          </button>
        </div>

        <div className="dialog-body">
          <dl className="shortcut-list">
            {shortcuts.map((shortcut) => (
              <div key={shortcut.keys} className="shortcut-row">
                <dt>
                  <kbd>{shortcut.keys}</kbd>
                </dt>
                <dd>{shortcut.description}</dd>
              </div>
            ))}
          </dl>

          <div className="dialog-actions">
            <button type="button" className="button button-primary" onClick={onClose}>
              Done
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
