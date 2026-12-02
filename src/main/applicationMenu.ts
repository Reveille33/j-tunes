import type { MenuItemConstructorOptions } from 'electron'
import { APP_NAME } from '@shared/constants'
import type { MenuAction } from '@shared/types'

/** Label for the Help menu item on Windows and Linux. */
export const ABOUT_MENU_LABEL = `About ${APP_NAME}`

/**
 * Name and version shown by the native about panel.
 * Callers pass `app.getVersion()`, which reads package.json.
 */
export function aboutPanelOptions(version: string): {
  applicationName: string
  applicationVersion: string
} {
  return {
    applicationName: APP_NAME,
    applicationVersion: version
  }
}

export interface ApplicationMenuActions {
  platform: NodeJS.Platform
  /** macOS app-menu title. Packaged builds use the product name. */
  appName: string
  openSettings: () => void
  showAbout: () => void
  send: (action: MenuAction) => void
}

/**
 * Menu template.
 *
 * Settings asks the focused window's renderer to open the Settings dialog.
 * It lives in the app menu on macOS and in File everywhere.
 *
 * About uses the native about panel. On macOS it stays the standard app-menu
 * item (`role: 'about'`). Other platforms get it in Help, so About is not
 * listed twice.
 */
export function applicationMenuTemplate(
  actions: ApplicationMenuActions
): MenuItemConstructorOptions[] {
  const { platform, appName, openSettings, showAbout, send } = actions
  const isMac = platform === 'darwin'

  return [
    ...(isMac
      ? ([
          {
            label: appName,
            submenu: [
              { role: 'about' },
              { type: 'separator' },
              {
                label: 'Settings…',
                accelerator: 'CmdOrCtrl+,',
                click: openSettings
              },
              { type: 'separator' },
              { role: 'services' },
              { type: 'separator' },
              { role: 'hide' },
              { role: 'hideOthers' },
              { role: 'unhide' },
              { type: 'separator' },
              { role: 'quit' }
            ]
          }
        ] satisfies MenuItemConstructorOptions[])
      : []),
    {
      label: 'File',
      submenu: [
        {
          label: 'Add Podcast…',
          accelerator: 'CmdOrCtrl+N',
          click: () => send('add-podcast')
        },
        {
          label: 'Check for Updates',
          accelerator: 'CmdOrCtrl+U',
          click: () => send('check-updates')
        },
        { type: 'separator' },
        {
          label: 'Import Legacy Library…',
          click: () => send('import-legacy')
        },
        {
          label: 'Import OPML…',
          click: () => send('import-opml')
        },
        {
          label: 'Export OPML…',
          click: () => send('export-opml')
        },
        { type: 'separator' },
        {
          label: 'Settings…',
          accelerator: 'CmdOrCtrl+,',
          click: openSettings
        },
        { type: 'separator' },
        isMac ? { role: 'close' } : { role: 'quit' }
      ]
    },
    {
      label: 'Edit',
      submenu: [
        { role: 'undo' },
        { role: 'redo' },
        { type: 'separator' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'selectAll' }
      ]
    },
    {
      label: 'Playback',
      submenu: [
        { label: 'Play / Pause', click: () => send('toggle-play') },
        { label: 'Skip Back', click: () => send('skip-back') },
        { label: 'Skip Forward', click: () => send('skip-forward') },
        { type: 'separator' },
        { label: 'Toggle Voice Boost', click: () => send('toggle-voice-boost') },
        { label: 'Up Next Queue', click: () => send('toggle-queue') }
      ]
    },
    {
      label: 'View',
      submenu: [
        { label: 'All Episodes', click: () => send('view-all') },
        { label: 'Unplayed', click: () => send('view-unplayed') },
        { label: 'Downloaded', click: () => send('view-downloaded') },
        { label: 'Favorites', click: () => send('view-favorites') },
        { type: 'separator' },
        { label: 'Toggle Descriptions', click: () => send('toggle-descriptions') },
        { label: 'Toggle Theme', click: () => send('toggle-theme') },
        { type: 'separator' },
        { label: 'Active Downloads', click: () => send('toggle-downloads') },
        { label: 'Listening Statistics…', click: () => send('open-stats') },
        { label: 'Manage Storage…', click: () => send('open-storage') },
        {
          label: 'Command Palette…',
          accelerator: 'CmdOrCtrl+K',
          click: () => send('open-palette')
        },
        { type: 'separator' },
        { role: 'reload' },
        { role: 'forceReload' },
        { role: 'toggleDevTools' },
        { type: 'separator' },
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { type: 'separator' },
        { role: 'togglefullscreen' }
      ]
    },
    {
      label: 'Window',
      submenu: [
        { role: 'minimize' },
        { role: 'zoom' },
        ...(isMac
          ? ([{ type: 'separator' }, { role: 'front' }] satisfies MenuItemConstructorOptions[])
          : ([{ role: 'close' }] satisfies MenuItemConstructorOptions[]))
      ]
    },
    {
      label: 'Help',
      submenu: [
        { label: 'Keyboard Shortcuts', click: () => send('open-shortcuts') },
        // macOS already has About in the app menu.
        ...(isMac ? [] : [{ label: ABOUT_MENU_LABEL, click: showAbout }])
      ]
    }
  ]
}
