import { BrowserWindow, nativeTheme, screen, shell } from 'electron'
import { themeArgument } from '@shared/themeArg'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Theme } from '@shared/types'
import type { WindowBounds } from './db/repositories/settingsRepo'

const currentDir = dirname(fileURLToPath(import.meta.url))

const DEFAULT_WIDTH = 1280
const DEFAULT_HEIGHT = 820
const MIN_WIDTH = 900
const MIN_HEIGHT = 600

function resolveInitialBounds(saved?: WindowBounds | null): {
  x?: number
  y?: number
  width: number
  height: number
} {
  if (!saved) return { width: DEFAULT_WIDTH, height: DEFAULT_HEIGHT }

  let width = Math.max(MIN_WIDTH, Math.round(saved.width))
  let height = Math.max(MIN_HEIGHT, Math.round(saved.height))

  if (typeof saved.x === 'number' && typeof saved.y === 'number') {
    const x = Math.round(saved.x)
    const y = Math.round(saved.y)
    try {
      const display = screen.getDisplayMatching({ x, y, width, height })
      const wa = display.workArea
      const visibleX = Math.min(x + width, wa.x + wa.width) - Math.max(x, wa.x)
      const visibleY = Math.min(y + height, wa.y + wa.height) - Math.max(y, wa.y)
      if (visibleX >= 100 && visibleY >= 60) {
        width = Math.min(width, Math.max(MIN_WIDTH, wa.width))
        height = Math.min(height, Math.max(MIN_HEIGHT, wa.height))
        return { x, y, width, height }
      }
    } catch {
      // Fall back to default centered placement if display lookup fails.
    }
  }

  return { width, height }
}

/**
 * Creates the main application window with the security hardening the
 * architecture requires: context isolation on, node integration off and
 * the sandbox enabled.
 */
export function createWindow(options: {
  preloadPath: string
  rendererUrl?: string
  rendererFile?: string
  theme: Theme
  bounds?: WindowBounds | null
  onBoundsChange?: (bounds: WindowBounds) => void
  onMaximizeChange?: (maximized: boolean) => void
}): BrowserWindow {
  const isDark =
    options.theme === 'system' ? nativeTheme.shouldUseDarkColors : options.theme === 'dark'
  const initialBounds = resolveInitialBounds(options.bounds)

  const win = new BrowserWindow({
    ...initialBounds,
    minWidth: MIN_WIDTH,
    minHeight: MIN_HEIGHT,
    show: false,
    backgroundColor: isDark ? '#181a1f' : '#f5f6f8',
    title: 'j-Tunes',
    autoHideMenuBar: false,
    webPreferences: {
      preload: options.preloadPath,
      additionalArguments: [themeArgument(options.theme)],
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      spellcheck: false
    }
  })

  win.once('ready-to-show', () => {
    if (options.bounds?.maximized) {
      win.maximize()
    }
    win.show()
  })

  let saveTimer: ReturnType<typeof setTimeout> | null = null
  const persistBoundsNow = (): void => {
    if (saveTimer) {
      clearTimeout(saveTimer)
      saveTimer = null
    }
    if (win.isDestroyed()) return
    const normal = win.getNormalBounds()
    options.onBoundsChange?.({
      x: normal.x,
      y: normal.y,
      width: normal.width,
      height: normal.height,
      maximized: win.isMaximized()
    })
  }
  const schedulePersistBounds = (): void => {
    if (!options.onBoundsChange) return
    if (saveTimer) clearTimeout(saveTimer)
    saveTimer = setTimeout(persistBoundsNow, 300)
  }

  win.on('resize', schedulePersistBounds)
  win.on('move', schedulePersistBounds)
  win.on('maximize', () => {
    options.onMaximizeChange?.(true)
    schedulePersistBounds()
  })
  win.on('unmaximize', () => {
    options.onMaximizeChange?.(false)
    schedulePersistBounds()
  })
  win.on('close', persistBoundsNow)

  // External links open in the user's browser, never inside the app.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) void shell.openExternal(url)
    return { action: 'deny' }
  })

  win.webContents.on('will-navigate', (event, url) => {
    const isDevServer = options.rendererUrl && url.startsWith(options.rendererUrl)
    if (!isDevServer) {
      event.preventDefault()
      if (/^https?:\/\//i.test(url)) void shell.openExternal(url)
    }
  })

  if (options.rendererUrl) {
    void win.loadURL(options.rendererUrl)
  } else if (options.rendererFile) {
    void win.loadFile(options.rendererFile)
  }

  return win
}

/** Resolves the preload script path in both dev and packaged builds. */
export function resolvePreloadPath(): string {
  return join(currentDir, '../preload/index.cjs')
}
