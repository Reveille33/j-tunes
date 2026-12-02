import { app, Menu } from 'electron'
import type { BrowserWindow } from 'electron'
import { IPC } from '@shared/ipc'
import type { MenuAction } from '@shared/types'
import { aboutPanelOptions, applicationMenuTemplate } from './applicationMenu'

/**
 * Builds the application menu and points the native about panel at j-Tunes
 * plus `app.getVersion()`.
 *
 * Commands are dispatched to the renderer over `app:menu-action`. Settings
 * also emits `app:open-settings` so older listeners still open the dialog.
 *
 * The macOS app-menu About item calls the panel itself, so the options are
 * set here, not only from the Help item used on other platforms.
 */
export function buildApplicationMenu(getWindow: () => BrowserWindow | null): Menu {
  const send = (action: MenuAction): void => {
    const win = getWindow()
    if (!win || win.isDestroyed()) return
    win.webContents.send(IPC.APP_MENU_ACTION, action)
    if (action === 'open-settings') {
      win.webContents.send(IPC.APP_OPEN_SETTINGS)
    }
  }

  const showAbout = (): void => {
    app.setAboutPanelOptions(aboutPanelOptions(app.getVersion()))
    app.showAboutPanel()
  }

  app.setAboutPanelOptions(aboutPanelOptions(app.getVersion()))

  return Menu.buildFromTemplate(
    applicationMenuTemplate({
      platform: process.platform,
      appName: app.name,
      openSettings: () => send('open-settings'),
      showAbout,
      send
    })
  )
}
