import { app, BrowserWindow, dialog, ipcMain, screen, session, Display } from 'electron';
import fs from 'fs';
import path from 'path';
import { startServer, GameServer } from './server';
import * as storage from './storage';
import { GAME_EXT, GameFile, LoadedGame } from '../shared/game';
import { PORT } from '../shared/protocol';

const BASE = `http://localhost:${PORT}`;

// App data (working copies, recent list) in %APPDATA%\\Bildequiz.
app.setName('Bildequiz');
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

function createConsole() {
  const { workArea } = screen.getPrimaryDisplay();
  consoleWin = new BrowserWindow({
    width: Math.min(1400, workArea.width - 40),
    height: Math.min(900, workArea.height - 40),
    x: workArea.x + 20,
    y: workArea.y + 20,
    title: 'Bildequiz',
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
    title: 'Avslutte presentasjonen?',
    message: 'Avslutte presentasjonen?',
    detail: 'Alle poeng fra denne runden går tapt. Poeng lagres ikke.',
    buttons: ['Avslutt og nullstill poeng', 'Fortsett presentasjonen'],
    defaultId: 1,
    cancelId: 1,
    noLink: true,
  };
  const r = parent && !parent.isDestroyed() ? await dialog.showMessageBox(parent, opts) : await dialog.showMessageBox(opts);
  return r.response === 0;
}

function openPresentation() {
  if (presentWin && !presentWin.isDestroyed()) {
    presentWin.focus();
    return;
  }
  const display = projectorDisplay();
  const separate = display.id !== screen.getPrimaryDisplay().id;
  presentWin = new BrowserWindow({
    ...display.bounds,
    frame: false,
    fullscreen: separate,
    backgroundColor: '#000000',
    title: 'Bildequiz – Presentasjon',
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
    server.stopPresentation();
    consoleWin?.webContents.send('present:stopped');
  });
}

function updateTitle() {
  if (!consoleWin || consoleWin.isDestroyed()) return;
  if (!current) return consoleWin.setTitle('Bildequiz');
  const name = current.file ? path.basename(current.file) : `${current.game.title} (ikke lagret)`;
  consoleWin.setTitle(`${current.dirty ? '• ' : ''}${name} – Bildequiz`);
}

function setCurrent(loaded: LoadedGame | null) {
  current = loaded;
  server.setGameDir(loaded?.dir ?? null);
  updateTitle();
  return loaded;
}

const fileFilters = [{ name: 'Bildequiz', extensions: [GAME_EXT] }];

/** Write the open game to its file (asking where, the first time or for "Lagre som"). */
async function saveToFile(saveAs: boolean): Promise<boolean> {
  if (!current) return false;
  let file = current.file;
  if (saveAs || !file) {
    const r = await dialog.showSaveDialog(consoleWin!, {
      title: saveAs ? 'Lagre som' : 'Lagre spillet',
      defaultPath: file ?? path.join(app.getPath('documents'), storage.suggestedFileName(current.game.title)),
      filters: fileFilters,
    });
    if (r.canceled || !r.filePath) return false;
    file = r.filePath.toLowerCase().endsWith(`.${GAME_EXT}`) ? r.filePath : `${r.filePath}.${GAME_EXT}`;
  }
  try {
    await storage.saveGameFile(current.dir, current.game, file);
  } catch (e) {
    dialog.showErrorBox('Kunne ikke lagre', String((e as Error)?.message ?? e));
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
    title: 'Ulagrede endringer',
    message: `Vil du lagre endringene i «${current.game.title}»?`,
    detail: never
      ? 'Spillet er ikke lagret ennå. Velger du «Ikke lagre», forsvinner det.'
      : 'Velger du «Ikke lagre», går endringene siden sist du lagret tapt.',
    buttons: ['Lagre', 'Ikke lagre', 'Avbryt'],
    defaultId: 0,
    cancelId: 2,
    noLink: true,
  });
  if (r.response === 2) return false;
  if (r.response === 0) return saveToFile(false);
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
    dialog.showErrorBox('Fant ikke filen', `${file}\n\nDen er kanskje flyttet eller slettet. Den fjernes fra listen.`);
    storage.removeRecent(file);
    return null;
  }
  const dirty = storage.findDirtyWork(file);
  if (dirty) {
    const r = await dialog.showMessageBox(consoleWin!, {
      type: 'question',
      title: 'Ulagrede endringer',
      message: `Det finnes endringer i «${path.basename(file)}» som aldri ble lagret.`,
      detail: 'Vil du fortsette der du slapp, eller åpne filen slik den sist ble lagret?',
      buttons: ['Fortsett med endringene', 'Åpne lagret fil', 'Avbryt'],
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
    dialog.showErrorBox('Kunne ikke åpne', `${file}\n\n${(e as Error)?.message ?? e}`);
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
      message: 'Forkaste de ulagrede endringene?',
      detail: 'Dette kan ikke angres.',
      buttons: ['Forkast', 'Avbryt'],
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
        title: 'Åpne bildequiz',
        defaultPath: app.getPath('documents'),
        properties: ['openFile'],
        filters: [...fileFilters, { name: 'Gammelt spill (game.json)', extensions: ['json'] }],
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
      title: 'Legg til bilder',
      properties: ['openFile', 'multiSelections'],
      filters: [{ name: 'Bilder', extensions: ['jpg', 'jpeg', 'png', 'webp', 'gif', 'bmp'] }],
    });
    return r.canceled ? [] : storage.importImages(current.dir, storage.collectImages(r.filePaths));
  });
  ipcMain.handle('images:importFolder', async () => {
    if (!current) return [];
    const r = await dialog.showOpenDialog(consoleWin!, {
      title: 'Legg til mappe(r) med bilder',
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

  ipcMain.handle('present:start', (_e, game: GameFile) => {
    if (!current) return false;
    current.game = game;
    storage.saveWork(current.dir, game);
    // Characters made on phones and the scores only last for this presentation.
    server.startPresentation(game);
    openPresentation();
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
}

app.whenReady().then(async () => {
  storage.setDataDir(app.getPath('userData'));
  server = await startServer(app.getPath('userData'));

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
