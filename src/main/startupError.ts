/**
 * A failed startup used to reject from the ready handler and leave Electron
 * running with no window. Surface the message, then exit.
 */
export function reportStartupFailure(
  error: unknown,
  report: {
    log: (message: string) => void
    showErrorBox: (title: string, content: string) => void
    exit: (code: number) => void
  }
): void {
  const message = error instanceof Error && error.message ? error.message : String(error)
  const logged = error instanceof Error && error.stack ? error.stack : message
  report.log(logged)
  report.showErrorBox('j-Tunes failed to start', message)
  report.exit(1)
}
