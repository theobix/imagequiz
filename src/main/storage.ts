import fs from 'fs';
import path from 'path';
import AdmZip from 'adm-zip';
import {
  GAME_EXT,
  GameFile,
  GameImage,
  GameSummary,
  LoadedGame,
  RecoverableGame,
  newGame,
  newImage,
  normalizeGame,
  uid,
} from '../shared/game';

/*
 * Saved games are single .imgquiz files (zip: game.json, images/, faces/) that the user
 * can put anywhere. While a game is open it is unpacked to a working folder in the app's
 * data folder (%APPDATA%\Bildequiz\work\<id>); autosave writes there, and "Lagre" writes
 * the .imgquiz file. The list of recent quizzes is %APPDATA%\Bildequiz\recent.json.
 */

const IMAGE_EXT = /\.(jpe?g|png|webp|gif|bmp)$/i;
const MAX_RECENT = 20;

let dataDir = path.join(process.cwd(), '.bildequiz');

/** Set by main.ts at startup to app.getPath('userData'). */
export function setDataDir(dir: string) {
  dataDir = dir;
  fs.mkdirSync(workRoot(), { recursive: true });
}

const workRoot = () => path.join(dataDir, 'work');
const recentFile = () => path.join(dataDir, 'recent.json');
const gameJson = (dir: string) => path.join(dir, 'game.json');
const metaJson = (dir: string) => path.join(dir, 'meta.json');

interface WorkMeta {
  /** The .imgquiz file this working copy belongs to (null = never saved). */
  file: string | null;
  /** Changed since the file was last written. */
  dirty: boolean;
}

function readMeta(dir: string): WorkMeta {
  try {
    return JSON.parse(fs.readFileSync(metaJson(dir), 'utf8')) as WorkMeta;
  } catch {
    return { file: null, dirty: false };
  }
}

function writeJson(file: string, data: unknown) {
  const tmp = file + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2));
  fs.renameSync(tmp, file);
}

function writeMeta(dir: string, meta: WorkMeta) {
  writeJson(metaJson(dir), meta);
}

function newWorkDir(): string {
  const dir = path.join(workRoot(), uid('w'));
  fs.mkdirSync(path.join(dir, 'images'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'faces'), { recursive: true });
  return dir;
}

function load(dir: string): LoadedGame {
  const meta = readMeta(dir);
  const game = normalizeGame(JSON.parse(fs.readFileSync(gameJson(dir), 'utf8')));
  return { dir, file: meta.file, dirty: meta.dirty, game };
}

/** Remove a working copy (only ever folders inside the work root). */
export function discardWork(dir: string) {
  const full = path.resolve(dir);
  if (!full.startsWith(path.resolve(workRoot()) + path.sep)) return;
  fs.rmSync(full, { recursive: true, force: true });
}

// ------------------------------------------------------------------ recent list

interface RecentEntry {
  file: string;
  title: string;
  modified: number;
  images: number;
  characters: number;
}

function readRecent(): RecentEntry[] {
  try {
    const list = JSON.parse(fs.readFileSync(recentFile(), 'utf8'));
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

function sameFile(a: string, b: string) {
  return path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase();
}

function addRecent(file: string, game: GameFile) {
  const entry: RecentEntry = {
    file,
    title: game.title,
    modified: Date.now(),
    images: game.images.length,
    characters: game.characters.length,
  };
  const list = [entry, ...readRecent().filter((r) => !sameFile(r.file, file))].slice(0, MAX_RECENT);
  writeJson(recentFile(), list);
}

export function listRecent(): GameSummary[] {
  return readRecent().map((r) => ({ ...r, exists: fs.existsSync(r.file) }));
}

export function removeRecent(file: string) {
  writeJson(recentFile(), readRecent().filter((r) => !sameFile(r.file, file)));
}

/** Working copies with unsaved changes (left over after a crash or "don't save" never chosen). */
export function listRecoverable(openDir: string | null): RecoverableGame[] {
  if (!fs.existsSync(workRoot())) return [];
  const out: RecoverableGame[] = [];
  for (const name of fs.readdirSync(workRoot())) {
    const dir = path.join(workRoot(), name);
    if (openDir && sameFile(dir, openDir)) continue;
    try {
      const meta = readMeta(dir);
      if (!meta.dirty) {
        discardWork(dir); // a clean copy is just a cache: tidy up
        continue;
      }
      const g = JSON.parse(fs.readFileSync(gameJson(dir), 'utf8')) as GameFile;
      out.push({ dir, file: meta.file, title: g.title, modified: fs.statSync(gameJson(dir)).mtimeMs });
    } catch {
      discardWork(dir);
    }
  }
  return out.sort((a, b) => b.modified - a.modified);
}

// ------------------------------------------------------------------ games

/** A new, unsaved game (it gets a file on the first "Lagre"). */
export function createGame(title: string): LoadedGame {
  const dir = newWorkDir();
  const game = newGame(title);
  writeJson(gameJson(dir), game);
  writeMeta(dir, { file: null, dirty: true });
  return { dir, file: null, dirty: true, game };
}

/** Open a working copy that has unsaved changes. */
export function recoverGame(dir: string): LoadedGame {
  return load(dir);
}

/** The working copy of a file that has unsaved changes, if any. */
export function findDirtyWork(file: string): string | null {
  return listRecoverable(null).find((r) => r.file && sameFile(r.file, file))?.dir ?? null;
}

/** Unpack an .imgquiz file into a fresh working copy. */
export function openGameFile(file: string): LoadedGame {
  const zip = new AdmZip(file);
  const dir = newWorkDir();
  try {
    let hasGame = false;
    for (const entry of zip.getEntries()) {
      if (entry.isDirectory) continue;
      const target = insideGame(dir, entry.entryName);
      if (!target || path.basename(target) === 'meta.json') continue; // ignore anything odd
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, entry.getData());
      if (entry.entryName === 'game.json') hasGame = true;
    }
    if (!hasGame) throw new Error('Filen inneholder ikke et spill (game.json mangler).');
    writeMeta(dir, { file, dirty: false });
    const loaded = load(dir);
    addRecent(file, loaded.game);
    return loaded;
  } catch (e) {
    discardWork(dir);
    throw e;
  }
}

/** Import an old-style game folder (with game.json) as a new unsaved game. */
export function importGameFolder(folder: string): LoadedGame {
  const game = normalizeGame(JSON.parse(fs.readFileSync(gameJson(folder), 'utf8')));
  const dir = newWorkDir();
  for (const rel of referencedFiles(game)) {
    const from = insideGame(folder, rel);
    const to = insideGame(dir, rel);
    if (from && to && fs.existsSync(from)) {
      fs.mkdirSync(path.dirname(to), { recursive: true });
      fs.copyFileSync(from, to);
    }
  }
  writeJson(gameJson(dir), game);
  writeMeta(dir, { file: null, dirty: true });
  return load(dir);
}

/** Autosave: write game.json in the working copy and mark it as changed. */
export function saveWork(dir: string, game: GameFile) {
  writeJson(gameJson(dir), game);
  const meta = readMeta(dir);
  if (!meta.dirty) writeMeta(dir, { ...meta, dirty: true });
}

/** Re-read game.json from the working copy (e.g. for scores after presenting). */
export function readWork(dir: string): GameFile {
  return load(dir).game;
}

function referencedFiles(game: GameFile): string[] {
  const files = new Set<string>();
  for (const img of game.images) files.add(img.file);
  for (const c of game.characters) if (c.face) files.add(c.face);
  return [...files];
}

/**
 * Write the working copy to an .imgquiz file (only files the game uses, so deleted
 * images and replaced faces don't pile up). Photos are stored uncompressed: they are
 * already compressed, and it keeps saving fast.
 */
export async function saveGameFile(dir: string, game: GameFile, file: string) {
  writeJson(gameJson(dir), game);
  const zip = new AdmZip();
  zip.addFile('game.json', Buffer.from(JSON.stringify(game, null, 2), 'utf8'));
  for (const rel of referencedFiles(game)) {
    const full = insideGame(dir, rel);
    if (!full || !fs.existsSync(full)) continue;
    zip.addFile(rel.replace(/\\/g, '/'), fs.readFileSync(full));
    const entry = zip.getEntry(rel.replace(/\\/g, '/'));
    if (entry && IMAGE_EXT.test(rel)) entry.header.method = 0; // stored
  }
  const tmp = `${file}.${process.pid}.tmp`;
  await zip.writeZipPromise(tmp, { overwrite: true });
  fs.renameSync(tmp, file);
  writeMeta(dir, { file, dirty: false });
  addRecent(file, game);
}

export function suggestedFileName(title: string): string {
  const name = title.replace(/[<>:"/\\|?*\x00-\x1f]+/g, '').trim() || 'Bildequiz';
  return `${name}.${GAME_EXT}`;
}

/** Resolve a relative path inside a game folder, refusing anything that escapes it. */
export function insideGame(dir: string, rel: string): string | null {
  const full = path.resolve(dir, rel);
  return full.startsWith(path.resolve(dir) + path.sep) ? full : null;
}

export function collectImages(paths: string[]): string[] {
  const out: string[] = [];
  const walk = (p: string) => {
    let st: fs.Stats;
    try {
      st = fs.statSync(p);
    } catch {
      return;
    }
    if (st.isDirectory()) {
      for (const name of fs.readdirSync(p).sort((a, b) => a.localeCompare(b, 'nb'))) walk(path.join(p, name));
    } else if (IMAGE_EXT.test(p)) {
      out.push(p);
    }
  };
  paths.forEach(walk);
  return out;
}

/** Copy image files into the game's images/ folder. Returns new entries with random filters. */
export function importImages(dir: string, files: string[]): GameImage[] {
  const imgDir = path.join(dir, 'images');
  fs.mkdirSync(imgDir, { recursive: true });
  return files.map((src) => {
    const id = uid('f');
    const ext = path.extname(src).toLowerCase();
    const rel = `images/${id}${ext}`;
    fs.copyFileSync(src, path.join(dir, rel));
    return newImage(rel, path.basename(src, path.extname(src)));
  });
}

export function saveFace(dir: string, characterId: string, pngDataUrl: string): string {
  const faceDir = path.join(dir, 'faces');
  fs.mkdirSync(faceDir, { recursive: true });
  // A new name each time, so pages never show a cached old face.
  const rel = `faces/${characterId}-${Date.now().toString(36)}.png`;
  const b64 = pngDataUrl.replace(/^data:image\/png;base64,/, '');
  fs.writeFileSync(path.join(dir, rel), Buffer.from(b64, 'base64'));
  return rel;
}

export function deleteFile(dir: string, rel: string) {
  const full = insideGame(dir, rel);
  if (full && fs.existsSync(full)) fs.unlinkSync(full);
}
