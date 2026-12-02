import { app, Menu } from 'electron'
import type { BrowserWindow, MenuItemConstructorOptions } from 'electron'
import { IPC } from '@shared/ipc'
import type { MenuAction } from '@shared/types'

/**
 * Builds the native application menu.
 *
 * Commands are dispatched to the renderer over `app:menu-action` (with
 * `app:open-settings` also emitted for Settings for backwards compatibility).
 */
export function buildApplicationMenu(
  getWindow: () => BrowserWindow | null
): Menu {
  const send = (action: MenuAction): void => {
    const win = getWindow()
    if (!win || win.isDestroyed()) return
    win.webContents.send(IPC.APP_MENU_ACTION, action)
    if (action === 'open-settings') {
      win.webContents.send(IPC.APP_OPEN_SETTINGS)
    }
  }

  const isMac = process.platform === 'darwin'

  const template: MenuItemConstructorOptions[] = [
    ...(isMac
      ? ([
          {
            label: app.name,
            submenu: [
              { role: 'about' },
              { type: 'separator' },
              {
                label: 'Settings…',
                accelerator: 'CmdOrCtrl+,',
                click: () => send('open-settings')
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
          click: () => send('open-settings')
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
        {
          label: 'Play / Pause',
          click: () => send('toggle-play')
        },
        {
          label: 'Skip Back',
          click: () => send('skip-back')
        },
        {
          label: 'Skip Forward',
          click: () => send('skip-forward')
        },
        { type: 'separator' },
        {
          label: 'Toggle Voice Boost',
          click: () => send('toggle-voice-boost')
        },
        {
          label: 'Up Next Queue',
          click: () => send('toggle-queue')
        }
      ]
    },
    {
      label: 'View',
      submenu: [
        {
          label: 'All Episodes',
          click: () => send('view-all')
        },
        {
          label: 'Unplayed',
          click: () => send('view-unplayed')
        },
        {
          label: 'Downloaded',
          click: () => send('view-downloaded')
        },
        {
          label: 'Favorites',
          click: () => send('view-favorites')
        },
        { type: 'separator' },
        {
          label: 'Toggle Descriptions',
          click: () => send('toggle-descriptions')
        },
        {
          label: 'Toggle Theme',
          click: () => send('toggle-theme')
        },
        { type: 'separator' },
        {
          label: 'Active Downloads',
          click: () => send('toggle-downloads')
        },
        {
          label: 'Listening Statistics…',
          click: () => send('open-stats')
        },
        {
          label: 'Manage Storage…',
          click: () => send('open-storage')
        },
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
        {
          label: 'Keyboard Shortcuts',
          click: () => send('open-shortcuts')
        }
      ]
    }
  ]

  return Menu.buildFromTemplate(template)
}
