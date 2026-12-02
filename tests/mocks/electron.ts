import { tmpdir } from 'node:os'
import { join } from 'node:path'

const noop = (): void => {}
const asyncNoop = async (): Promise<void> => {}

export const app = {
  getPath: (name: string): string => join(tmpdir(), 'jtunes-test', name),
  getName: (): string => 'j-Tunes',
  getVersion: (): string => '0.0.0-test',
  isPackaged: false,
  isReady: (): boolean => true,
  whenReady: async (): Promise<void> => {},
  on: noop,
  once: noop,
  off: noop,
  quit: noop,
  setName: noop,
  requestSingleInstanceLock: (): boolean => true
}

export const shell = {
  openExternal: asyncNoop,
  openPath: async (): Promise<string> => '',
  showItemInFolder: noop,
  trashItem: asyncNoop
}

export const dialog = {
  showOpenDialog: async (): Promise<{ canceled: boolean; filePaths: string[] }> => ({
    canceled: true,
    filePaths: []
  }),
  showSaveDialog: async (): Promise<{ canceled: boolean; filePath?: string }> => ({
    canceled: true
  }),
  showMessageBox: async (): Promise<{ response: number; checkboxChecked: boolean }> => ({
    response: 0,
    checkboxChecked: false
  })
}

export const ipcMain = {
  handle: noop,
  handleOnce: noop,
  removeHandler: noop,
  on: noop,
  once: noop,
  off: noop,
  removeListener: noop,
  removeAllListeners: noop
}

export class BrowserWindow {
  static getAllWindows(): BrowserWindow[] {
    return []
  }
  static getFocusedWindow(): BrowserWindow | null {
    return null
  }
  static fromWebContents(): BrowserWindow | null {
    return null
  }
  webContents = {
    send: noop,
    on: noop,
    once: noop,
    openDevTools: noop,
    setWindowOpenHandler: noop
  }
  isDestroyed(): boolean {
    return false
  }
  isMinimized(): boolean {
    return false
  }
  restore(): void {}
  focus(): void {}
  show(): void {}
  close(): void {}
  loadURL = asyncNoop
  loadFile = asyncNoop
  on = noop
  once = noop
}

export class Notification {
  static isSupported(): boolean {
    return false
  }
  on = noop
  show(): void {}
  close(): void {}
}

export const Menu = {
  buildFromTemplate: (): Record<string, unknown> => ({}),
  setApplicationMenu: noop,
  getApplicationMenu: (): null => null
}

export const protocol = {
  registerSchemesAsPrivileged: noop,
  handle: noop,
  unhandle: noop
}

export const screen = {
  getPrimaryDisplay: (): { workAreaSize: { width: number; height: number } } => ({
    workAreaSize: { width: 1280, height: 800 }
  }),
  getAllDisplays: (): Array<{ bounds: { x: number; y: number; width: number; height: number } }> => [
    { bounds: { x: 0, y: 0, width: 1280, height: 800 } }
  ]
}

export const nativeTheme = {
  themeSource: 'system' as 'system' | 'light' | 'dark',
  shouldUseDarkColors: false,
  on: noop,
  off: noop
}

export const contextBridge = {
  exposeInMainWorld: noop
}

export const ipcRenderer = {
  invoke: async (): Promise<unknown> => undefined,
  send: noop,
  on: noop,
  once: noop,
  off: noop,
  removeListener: noop
}

export default {
  app,
  shell,
  dialog,
  ipcMain,
  BrowserWindow,
  Notification,
  Menu,
  protocol,
  screen,
  nativeTheme,
  contextBridge,
  ipcRenderer
}
