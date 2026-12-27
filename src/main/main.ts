import { currentLang, loadLang, onLangChange, setLang, tm } from './i18n';
import type { Lang } from '../shared/lang';
import { app, BrowserWindow, dialog, ipcMain, screen, session, Display } from 'electron';
import { execFile } from 'child_process';
import fs from 'fs';
import path from 'path';
import { startServer, GameServer } from './server';
import * as storage from './storage';
import { GAME_EXT, GameFile, LoadedGame } from '../shared/game';
import { PORT } from '../shared/protocol';

const BASE = `http://localhost:${PORT}`;

// App data (working copies, recent list) in %APPDATA%\\Bildequiz.
app.setName('Imagequiz');
// The data folder keeps its first name, so recent quizzes and settings from earlier versions are still found.
app.setPath('userData', path.join(app.getPath('appData'), 'Bildequiz'));

// The presentation plays sound without a click.
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

let server: GameServer;
let consoleWin: BrowserWindow | null = null;
let presentWin: BrowserWindow | null = null;
let current: LoadedGame | null = null;
/** Set once the user has answered the "save changes?" question, so closing can go ahead. */
let closeConfirmed = false;

function projectorDisplay(): Display {
  const primary = screen.getPrimaryDisplay();
  return screen.getAllDisplays().find((d) => d.id !== primary.id) ?? primary;
}

// ------------------------------------------------------------- projector screen (Windows)
// Like PowerPoint: when the projector is connected but mirrors the PC screen (or only one screen
// is on), switch Windows to "Extend" (Win+P) for the presentation, and back to "Duplicate" after.

const displaySwitch = () => path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'DisplaySwitch.exe');
/** We switched to Extend for this presentation, so switch back when it ends. */
let extendedByUs = false;
/** Extend found no second screen: don't wait for it again until a screen is plugged in or out. */
let noSecondScreen = false;
/** Called once the app is ready (Electron's screen module can't be used before that). */
function watchDisplays() {
  screen.on('display-added', () => (noSecondScreen = false));
  screen.on('display-removed', () => (noSecondScreen = false));
}

function extendDisplays(): Promise<void> {
  if (process.platform !== 'win32' || noSecondScreen || screen.getAllDisplays().length > 1 || !fs.existsSync(displaySwitch())) {
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    const done = () => {
      clearTimeout(timer);
      screen.off('display-added', added);
      if (screen.getAllDisplays().length > 1) extendedByUs = true;
      else noSecondScreen = true; // nothing to extend to (a laptop on its own)
      resolve();
    };
    const added = () => setTimeout(done, 700); // let Windows finish arranging the screens
    const timer = setTimeout(done, 3000);
    screen.on('display-added', added);
    execFile(displaySwitch(), ['/extend'], () => {});
  });
}

function restoreDisplays() {
  if (!extendedByUs) return;
  extendedByUs = false;
  execFile(displaySwitch(), ['/clone'], () => {});
}

/** Window and taskbar icon: logo A (assets/icon.ico, made from src/web/public/icon.svg). */
const ICON = path.join(app.getAppPath(), 'assets', process.platform === 'win32' ? 'icon.ico' : 'icon.png');

function createConsole() {
  const { workArea } = screen.getPrimaryDisplay();
  consoleWin = new BrowserWindow({
    width: Math.min(1400, workArea.width - 40),
    height: Math.min(900, workArea.height - 40),
    x: workArea.x + 20,
    y: workArea.y + 20,
    title: tm().appName,
    icon: ICON,
    backgroundColor: '#14161f',
    webPreferences: { preload: path.join(__dirname, 'preload.js') },
  });
  consoleWin.setMenu(null);
  consoleWin.loadURL(`${BASE}/console.html`);
  // Ask about unsaved changes before the app closes.
  consoleWin.on('close', (e) => {
    if (closeConfirmed || !current?.dirty) return;
    e.preventDefault();
    void confirmClose().then((ok) => {
      if (!ok) return;
      closeConfirmed = true;
      consoleWin?.close();
    });
  });
  consoleWin.on('closed', () => app.quit());
}

let presentCloseConfirmed = false;

/** A hidden window that runs the AI face cutout for phones (they never download the model). */
let segmentWin: BrowserWindow | null = null;
let segmentReady: Promise<void> | null = null;
function segmentWindow(): Promise<BrowserWindow> {
  if (!segmentWin || segmentWin.isDestroyed()) {
    segmentWin = new BrowserWindow({ show: false, webPreferences: { backgroundThrottling: false } });
    segmentReady = segmentWin.loadURL(`${BASE}/segment.html`);
    segmentWin.on('closed', () => (segmentWin = null));
  }
  const win = segmentWin;
  return segmentReady!.then(() => win);
}
async function segmentForPhone(dataUrl: string) {
  const win = await segmentWindow();
  return win.webContents.executeJavaScript(`window.segmentDataUrl(${JSON.stringify(dataUrl)})`, true);
}

async function confirmEndPresentation(parent: BrowserWindow | null): Promise<boolean> {
  const opts = {
    type: 'warning' as const,
    title: tm().endTitle,
    message: tm().endTitle,
    detail: tm().endDetail,
    buttons: [tm().endConfirm, tm().endKeep],
    defaultId: 1,
    cancelId: 1,
    noLink: true,
  };
  const r = parent && !parent.isDestroyed() ? await dialog.showMessageBox(parent, opts) : await dialog.showMessageBox(opts);
  return r.response === 0;
}

async function openPresentation() {
  if (presentWin && !presentWin.isDestroyed()) {
    presentWin.focus();
    return;
  }
  await extendDisplays();
  if (presentWin && !presentWin.isDestroyed()) return; // started twice while waiting
  const display = projectorDisplay();
  const separate = display.id !== screen.getPrimaryDisplay().id;
  presentWin = new BrowserWindow({
    ...display.bounds,
    frame: false,
    fullscreen: separate,
    backgroundColor: '#000000',
    title: tm().presentationTitle,
    icon: ICON,
    webPreferences: { backgroundThrottling: false },
  });
  presentWin.setMenu(null);
  if (!separate) presentWin.maximize();
  presentWin.loadURL(`${BASE}/present.html`);
  // Escape ends the presentation (the console goes back to the editor).
  presentCloseConfirmed = false;
  presentWin.webContents.on('before-input-event', (e, input) => {
    if (input.type === 'keyDown' && input.key === 'Escape') {
      e.preventDefault();
      presentWin?.close();
    }
  });
  // Escape, Alt+F4 or closing the window: warn that the points will be lost.
  presentWin.on('close', (e) => {
    if (presentCloseConfirmed) return;
    e.preventDefault();
    const win = presentWin;
    void confirmEndPresentation(win).then((ok) => {
      if (!ok || !win || win.isDestroyed()) return;
      presentCloseConfirmed = true;
      win.close();
    });
  });
  presentWin.on('closed', () => {
    presentWin = null;
    restoreDisplays();
    server.stopPresentation();
    consoleWin?.webContents.send('present:stopped');
  });
}

function updateTitle() {
  if (!consoleWin || consoleWin.isDestroyed()) return;
  if (!current) return consoleWin.setTitle(tm().appName);
  const name = current.file ? path.basename(current.file) : `${current.game.title} (${tm().notSaved})`;
  consoleWin.setTitle(`${current.dirty ? '• ' : ''}${name} – ${tm().appName}`);
}

function setCurrent(loaded: LoadedGame | null) {
  current = loaded;
  server.setGameDir(loaded?.dir ?? null);
  updateTitle();
  return loaded;
}

const fileFilters = () => [{ name: tm().fileType, extensions: [GAME_EXT] }];

/** Write the open game to its file (asking where, the first time or for "Lagre som"). */
async function saveToFile(saveAs: boolean): Promise<boolean> {
  if (!current) return false;
  let file = current.file;
  if (saveAs || !file) {
    const r = await dialog.showSaveDialog(consoleWin!, {
      title: saveAs ? tm().saveAs : tm().saveGame,
      defaultPath: file ?? path.join(app.getPath('documents'), storage.suggestedFileName(current.game.title)),
      filters: fileFilters(),
    });
    if (r.canceled || !r.filePath) return false;
    file = r.filePath.toLowerCase().endsWith(`.${GAME_EXT}`) ? r.filePath : `${r.filePath}.${GAME_EXT}`;
  }
  try {
    await storage.saveGameFile(current.dir, current.game, file);
  } catch (e) {
    dialog.showErrorBox(tm().couldNotSave, String((e as Error)?.message ?? e));
    return false;
  }
  current = { ...current, file, dirty: false };
  updateTitle();
  return true;
}

/** "Save changes?" when closing a game with changes. Returns false if the user cancels. */
async function confirmClose(): Promise<boolean> {
  if (!current?.dirty) return true;
  const never = !current.file;
  const r = await dialog.showMessageBox(consoleWin!, {
    type: 'question',
    title: tm().unsavedChanges,
    message: tm().askSave(current.game.title),
    detail: never ? tm().askSaveNew : tm().askSaveExisting,
    buttons: [tm().save, never ? tm().notNow : tm().dontSave, tm().cancel],
    defaultId: 0,
    cancelId: 2,
    noLink: true,
  });
  if (r.response === 2) return false;
  if (r.response === 0) return saveToFile(false);
  // A game that was never saved stays in the start screen's "unsaved" list (its working
  // copy is kept); for a saved file, "Don't save" throws the changes away.
  if (never) return true;
  current = { ...current, dirty: false };
  return true;
}

/** Close the open game: the working copy is only a cache once everything is saved. */
function closeCurrent() {
  if (!current) return;
  if (!current.dirty) storage.discardWork(current.dir);
  setCurrent(null);
}

async function openFile(file: string): Promise<LoadedGame | null> {
  if (path.basename(file).toLowerCase() === 'game.json') return setCurrent(storage.importGameFolder(path.dirname(file)));
  if (!fs.existsSync(file)) {
    dialog.showErrorBox(tm().fileMissing, `${file}\n\n${tm().fileMissingDetail}`);
    storage.removeRecent(file);
    return null;
  }
  const dirty = storage.findDirtyWork(file);
  if (dirty) {
    const r = await dialog.showMessageBox(consoleWin!, {
      type: 'question',
      title: tm().unsavedChanges,
      message: tm().recoverMessage(path.basename(file)),
      detail: tm().recoverDetail,
      buttons: [tm().continueWithChanges, tm().openSaved, tm().cancel],
      defaultId: 0,
      cancelId: 2,
      noLink: true,
    });
    if (r.response === 2) return null;
    if (r.response === 0) return setCurrent(storage.recoverGame(dirty));
    storage.discardWork(dirty);
  }
  try {
    return setCurrent(storage.openGameFile(file));
  } catch (e) {
    dialog.showErrorBox(tm().couldNotOpen, `${file}\n\n${(e as Error)?.message ?? e}`);
    return null;
  }
}

function registerIpc() {
  ipcMain.handle('games:recent', () => storage.listRecent());
  ipcMain.handle('games:removeRecent', (_e, file: string) => storage.removeRecent(file));
  ipcMain.handle('games:recoverable', () => storage.listRecoverable(current?.dir ?? null));
  ipcMain.handle('games:recover', (_e, dir: string) => setCurrent(storage.recoverGame(dir)));
  ipcMain.handle('games:discard', async (_e, dir: string) => {
    const r = await dialog.showMessageBox(consoleWin!, {
      type: 'warning',
      message: tm().discardMessage,
      detail: tm().discardDetail,
      buttons: [tm().discard, tm().cancel],
      defaultId: 1,
      cancelId: 1,
      noLink: true,
    });
    if (r.response !== 0) return false;
    storage.discardWork(dir);
    return true;
  });
  ipcMain.handle('games:create', (_e, title: string) => setCurrent(storage.createGame(title)));
  ipcMain.handle('games:open', async (_e, file?: string) => {
    if (!file) {
      const r = await dialog.showOpenDialog(consoleWin!, {
        title: tm().openQuiz,
        defaultPath: app.getPath('documents'),
        properties: ['openFile'],
        filters: [...fileFilters(), { name: tm().oldGameFile, extensions: ['json'] }],
      });
      if (r.canceled || !r.filePaths[0]) return null;
      file = r.filePaths[0];
    }
    return openFile(file);
  });
  ipcMain.handle('games:close', async () => {
    if (!(await confirmClose())) return false;
    closeCurrent();
    return true;
  });
  /** Autosave to the working copy. */
  ipcMain.handle('games:save', (_e, game: GameFile) => {
    if (!current) return;
    current.game = game;
    storage.saveWork(current.dir, game);
    if (!current.dirty) {
      current.dirty = true;
      updateTitle();
    }
  });
  /** Write the .imgquiz file. Returns the new state, or null if cancelled. */
  ipcMain.handle('games:saveFile', async (_e, game: GameFile, saveAs: boolean) => {
    if (!current) return null;
    current.game = game;
    storage.saveWork(current.dir, game);
    return (await saveToFile(saveAs)) ? { file: current.file, dirty: false } : null;
  });

  ipcMain.handle('images:importFiles', async () => {
    if (!current) return [];
    const r = await dialog.showOpenDialog(consoleWin!, {
      title: tm().addImages,
      properties: ['openFile', 'multiSelections'],
      filters: [{ name: tm().imagesFilter, extensions: ['jpg', 'jpeg', 'png', 'webp', 'gif', 'bmp'] }],
    });
    return r.canceled ? [] : storage.importImages(current.dir, storage.collectImages(r.filePaths));
  });
  ipcMain.handle('images:importFolder', async () => {
    if (!current) return [];
    const r = await dialog.showOpenDialog(consoleWin!, {
      title: tm().addFolders,
      properties: ['openDirectory', 'multiSelections'],
    });
    return r.canceled ? [] : storage.importImages(current.dir, storage.collectImages(r.filePaths));
  });
  ipcMain.handle('images:importPaths', (_e, paths: string[]) =>
    current ? storage.importImages(current.dir, storage.collectImages(paths)) : [],
  );
  ipcMain.handle('file:delete', (_e, rel: string) => current && storage.deleteFile(current.dir, rel));
  ipcMain.handle('face:save', (_e, characterId: string, dataUrl: string) =>
    current ? storage.saveFace(current.dir, characterId, dataUrl) : null,
  );

  ipcMain.handle('present:start', async (_e, game: GameFile) => {
    if (!current) return false;
    current.game = game;
    storage.saveWork(current.dir, game);
    // Characters made on phones and the scores only last for this presentation.
    server.startPresentation(game);
    await openPresentation();
    return true;
  });
  /** End the presentation (after the "points will be lost" question). Null if the user cancelled. */
  ipcMain.handle('present:stop', async () => {
    if (presentWin && !presentWin.isDestroyed()) {
      if (!(await confirmEndPresentation(consoleWin))) return null;
      presentCloseConfirmed = true;
      presentWin.close();
    } else {
      server.stopPresentation();
    }
    return current ? storage.readWork(current.dir) : null;
  });
  ipcMain.handle('present:focus', () => presentWin?.focus());
  ipcMain.handle('server:joinUrl', () => server.joinUrl);
  ipcMain.handle('lang:get', () => currentLang());
  ipcMain.handle('lang:set', (_e, lang: Lang) => setLang(lang));
}

app.whenReady().then(async () => {
  watchDisplays();
  storage.setDataDir(app.getPath('userData'));
  loadLang(app.getPath('userData'));
  server = await startServer(app.getPath('userData'));
  server.setLang(currentLang());
  onLangChange((l) => {
    server.setLang(l);
    updateTitle();
    if (presentWin && !presentWin.isDestroyed()) presentWin.setTitle(tm().presentationTitle);
  });

  // Webcam for taking face photos in the console.
  session.defaultSession.setPermissionRequestHandler((_wc, permission, cb) => cb(permission === 'media'));
  session.defaultSession.setPermissionCheckHandler((_wc, permission) => permission === 'media');

  registerIpc();
  createConsole();
  server.setSegmenter(segmentForPhone);
});

// The hidden cutout window doesn't count: quit when the visible windows are gone.
app.on('window-all-closed', () => app.quit());
app.on('before-quit', () => segmentWin?.destroy());
