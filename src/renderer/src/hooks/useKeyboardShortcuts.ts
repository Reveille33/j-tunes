import { useEffect } from 'react'
import { usePlayerStore } from '../state/playerStore'

interface ShortcutHandlers {
  onTogglePlay: () => void
  onSkip: (seconds: number) => void
  onCycleRate?: (direction: -1 | 1) => void
}

const INTERACTIVE_ROLES = new Set([
  'button',
  'checkbox',
  'switch',
  'menuitem',
  'menuitemcheckbox',
  'menuitemradio',
  'option',
  'radio',
  'tab',
  'link'
])

function isSpaceInteractiveTarget(target: HTMLElement | null): boolean {
  if (!target) return false
  if (target.tagName === 'BUTTON' || target.tagName === 'A' || target.tagName === 'SUMMARY') {
    return true
  }
  const role = target.getAttribute('role')
  return role !== null && INTERACTIVE_ROLES.has(role)
}

/**
 * Global keyboard shortcuts.
 *
 * Space / k toggles playback, the arrow keys skip by the user's configured
 * intervals, and the comma and period keys change playback speed. Shortcuts
 * are ignored while a text field has focus, and Space is not stolen from
 * focused buttons or interactive controls.
 */
export function useKeyboardShortcuts({
  onTogglePlay,
  onSkip,
  onCycleRate
}: ShortcutHandlers): void {
  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return
      }

      if (event.ctrlKey || event.metaKey || event.altKey) return

      switch (event.key) {
        case ' ':
          if (isSpaceInteractiveTarget(target)) return
          event.preventDefault()
          onTogglePlay()
          break
        case 'k':
          event.preventDefault()
          onTogglePlay()
          break
        case 'ArrowLeft': {
          event.preventDefault()
          const { skipBackSecs } = usePlayerStore.getState()
          onSkip(-skipBackSecs)
          break
        }
        case 'ArrowRight': {
          event.preventDefault()
          const { skipForwardSecs } = usePlayerStore.getState()
          onSkip(skipForwardSecs)
          break
        }
        case ',':
        case '<':
          event.preventDefault()
          onCycleRate?.(-1)
          break
        case '.':
        case '>':
          event.preventDefault()
          onCycleRate?.(1)
          break
        default:
          break
      }
    }

    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [onTogglePlay, onSkip, onCycleRate])
}
