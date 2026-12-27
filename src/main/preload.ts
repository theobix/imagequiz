// Bridge between the console page and the main process (file access, dialogs, presenting).
// Runs sandboxed: only 'electron' may be required here.
import { contextBridge, ipcRenderer, webUtils } from 'electron';

const api = {
  listRecent: () => ipcRenderer.invoke('games:recent'),
  removeRecent: (file: string) => ipcRenderer.invoke('games:removeRecent', file),
  listRecoverable: () => ipcRenderer.invoke('games:recoverable'),
  recoverGame: (dir: string) => ipcRenderer.invoke('games:recover', dir),
  discardRecovery: (dir: string) => ipcRenderer.invoke('games:discard', dir),
  createGame: (title: string) => ipcRenderer.invoke('games:create', title),
  openGame: (file?: string) => ipcRenderer.invoke('games:open', file),
  closeGame: () => ipcRenderer.invoke('games:close'),
  saveGame: (game: unknown) => ipcRenderer.invoke('games:save', game),
  saveFile: (game: unknown, saveAs: boolean) => ipcRenderer.invoke('games:saveFile', game, saveAs),
  importFiles: () => ipcRenderer.invoke('images:importFiles'),
  importFolder: () => ipcRenderer.invoke('images:importFolder'),
  importDropped: (files: File[]) =>
    ipcRenderer.invoke('images:importPaths', files.map((f) => webUtils.getPathForFile(f)).filter(Boolean)),
  deleteFile: (rel: string) => ipcRenderer.invoke('file:delete', rel),
  saveFace: (characterId: string, dataUrl: string) => ipcRenderer.invoke('face:save', characterId, dataUrl),
  startPresenting: (game: unknown) => ipcRenderer.invoke('present:start', game),
  stopPresenting: () => ipcRenderer.invoke('present:stop'),
  focusPresentation: () => ipcRenderer.invoke('present:focus'),
  joinUrl: () => ipcRenderer.invoke('server:joinUrl'),
  getLang: () => ipcRenderer.invoke('lang:get') as Promise<'en' | 'no'>,
  setLang: (lang: 'en' | 'no') => ipcRenderer.invoke('lang:set', lang),
  onPresentStopped: (cb: () => void) => {
    ipcRenderer.on('present:stopped', cb);
  },
};

contextBridge.exposeInMainWorld('api', api);
export type Api = typeof api;
