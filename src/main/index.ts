import { app, BrowserWindow, dialog, Menu, nativeTheme, protocol } from 'electron'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { AppContext } from './appContext'
import { closeDb } from './db/connection'
import { registerIpcHandlers } from './ipc'
import { createWindow, resolvePreloadPath } from './window'
import { buildApplicationMenu } from './menu'
import { runUpdateSweep } from './ipc/updates.ipc'
import { authorizeLocalFile, parseMediaEpisodeId, serveLocalFile } from './services/mediaAccess'
import { bindSingleInstance } from './singleInstance'
import { reportStartupFailure } from './startupError'

// Screenshot runs point the app at a throwaway profile. Unset in normal use.
const userDataOverride = process.env.JTUNES_USER_DATA
if (userDataOverride) {
  app.setPath('userData', userDataOverride)
}

const currentDir = dirname(fileURLToPath(import.meta.url))

protocol.registerSchemesAsPrivileged([
  {
    scheme: 'media',
    privileges: {
      standard: true,
      secure: true,
      bypassCSP: true,
      stream: true,
      supportFetchAPI: true
    }
  }
])

let mainWindow: BrowserWindow | null = null
let appContext: AppContext | null = null
let ipcRegistered = false

function focusExistingWindow(): void {
  if (!mainWindow) return
  if (mainWindow.isMinimized()) mainWindow.restore()
  mainWindow.focus()
}

function failStartup(error: unknown): void {
  reportStartupFailure(error, {
    log: (message) => console.error(message),
    showErrorBox: (title, content) => dialog.showErrorBox(title, content),
    exit: (code) => app.exit(code)
  })
}

function bootstrap(): void {
  try {
    bootstrapApp()
  } catch (error) {
    failStartup(error)
  }
}

function bootstrapApp(): void {
  if (!appContext) {
    appContext = new AppContext((channel, payload) => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send(channel, payload)
      }
    })
  }

  const settings = appContext.getSettings()
  nativeTheme.themeSource = settings.theme

  mainWindow = createWindow({
    preloadPath: resolvePreloadPath(),
    rendererUrl: process.env['ELECTRON_RENDERER_URL'],
    rendererFile: join(currentDir, '../renderer/index.html'),
    theme: settings.theme,
    bounds: appContext.settings.getWindowBounds(),
    onBoundsChange: (bounds) => {
      appContext?.settings.setWindowBounds(bounds)
    }
  })

  mainWindow.on('closed', () => {
    mainWindow = null
  })

  if (!ipcRegistered) {
    registerIpcHandlers(appContext, () => mainWindow)
    ipcRegistered = true
  }

  Menu.setApplicationMenu(buildApplicationMenu(() => mainWindow))

  // Schedule periodic background feed updates (respecting periodicUpdateMinutes).
  appContext.startPeriodicUpdates(() => {
    if (appContext) {
      void runUpdateSweep(appContext).catch(() => undefined)
    }
  })

  // Check for new episodes once the window is visible, so startup is not
  // blocked by a large library's worth of feed requests.
  mainWindow.once('ready-to-show', () => {
    if (!settings.checkUpdatesOnStartup) return
    setTimeout(() => {
      if (appContext) {
        void runUpdateSweep(appContext).catch(() => undefined)
      }
    }, 1500)
  })
}

function start(): void {
  try {
    startApp()
  } catch (error) {
    failStartup(error)
  }
}

function startApp(): void {
  protocol.handle('media', async (request) => {
    try {
      const episodeId = parseMediaEpisodeId(request.url)
      if (episodeId == null || !appContext) {
        return new Response('Not found', { status: 404 })
      }

      const episode = appContext.episodes.getById(episodeId)
      if (!episode) return new Response('Not found', { status: 404 })

      const decision = await authorizeLocalFile({
        filePath: episode.file_path,
        downloadDir: appContext.getDownloadDir(),
        allowedDirs: appContext.getAllowedDownloadDirs(),
        imported: episode.is_imported === 1
      })
      if (!decision.ok) {
        const status = decision.status
        return new Response(status === 403 ? 'Forbidden' : 'Not found', { status })
      }

      return serveLocalFile(decision.path, request)
    } catch {
      return new Response('Internal error', { status: 500 })
    }
  })

  bootstrap()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) bootstrap()
  })
}

bindSingleInstance({
  gotLock: app.requestSingleInstanceLock(),
  quit: () => app.quit(),
  on: (event, handler) => {
    if (event === 'second-instance') app.on('second-instance', handler)
    else app.on('window-all-closed', handler)
  },
  whenReady: (handler) => {
    void app.whenReady().then(handler)
  },
  onSecondInstance: focusExistingWindow,
  onReady: start,
  onWindowAllClosed: () => {
    if (process.platform !== 'darwin') app.quit()
  }
})

app.on('will-quit', () => {
  appContext?.stopPeriodicUpdates()
  appContext?.downloads.pauseAll()
  closeDb()
})
