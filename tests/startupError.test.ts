import { describe, expect, it, vi } from 'vitest'
import { reportStartupFailure } from '../src/main/startupError'

describe('startup failure', () => {
  it('logs the error, shows it, and exits', () => {
    const log = vi.fn()
    const showErrorBox = vi.fn()
    const exit = vi.fn()

    reportStartupFailure(new Error('duplicate column name: favorite'), {
      log,
      showErrorBox,
      exit
    })

    expect(log).toHaveBeenCalledOnce()
    expect(String(log.mock.calls[0][0])).toContain('duplicate column name: favorite')
    expect(showErrorBox).toHaveBeenCalledWith('j-Tunes failed to start', 'duplicate column name: favorite')
    expect(exit).toHaveBeenCalledWith(1)
  })
})
