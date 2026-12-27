import type { Lang } from '../../shared/lang';
import type { GameFile, GameImage, GameSummary, LoadedGame, RecoverableGame } from '../../shared/game';
import { getT } from './i18n';

/** The bridge from src/main/preload.ts (only present in the Electron console window). */
export interface Api {
  listRecent(): Promise<GameSummary[]>;
  removeRecent(file: string): Promise<void>;
  listRecoverable(): Promise<RecoverableGame[]>;
  recoverGame(dir: string): Promise<LoadedGame>;
  /** Asks for confirmation; true if discarded. */
  discardRecovery(dir: string): Promise<boolean>;
  createGame(title: string): Promise<LoadedGame>;
  /** Without a file: shows an open dialog (.imgquiz, or an old game.json). */
  openGame(file?: string): Promise<LoadedGame | null>;
  /** Asks to save unsaved changes; false if the user cancelled. */
  closeGame(): Promise<boolean>;
  /** Autosave to the working copy. */
  saveGame(game: GameFile): Promise<void>;
  /** Write the .imgquiz file (asks where the first time, or always with saveAs). Null if cancelled. */
  saveFile(game: GameFile, saveAs: boolean): Promise<{ file: string; dirty: false } | null>;
  importFiles(): Promise<GameImage[]>;
  importFolder(): Promise<GameImage[]>;
  importDropped(files: File[]): Promise<GameImage[]>;
  deleteFile(rel: string): Promise<void>;
  saveFace(characterId: string, dataUrl: string): Promise<string | null>;
  startPresenting(game: GameFile): Promise<boolean>;
  stopPresenting(): Promise<LoadedGame['game'] | null>;
  focusPresentation(): Promise<void>;
  joinUrl(): Promise<string>;
  getLang(): Promise<Lang>;
  setLang(lang: Lang): Promise<void>;
  onPresentStopped(cb: () => void): void;
}

declare global {
  interface Window {
    api?: Api;
  }
}

export function api(): Api {
  if (!window.api) throw new Error(getT().start.needsApp);
  return window.api;
}
