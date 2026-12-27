import type { BodyId, HeadwearId, ItemId } from './avatar-parts';
import type { FilterId } from './filters';
import { ALL_FILTER_IDS, randomFilter } from './filters';

export type ThemeId = 'default' | 'christmas';

export interface GameSettings {
  /** Filtered steps per image before the final (unfiltered) image. */
  stepsPerImage: number;
  /** Optional time limit per image (counts from step 0; at 0 the final image is shown). */
  imageTimerSec: number | null;
  /**
   * Time to answer after a buzz; the other buzzers are locked that long.
   * null = manual: locked until the host presses Riktig / Feil / Fortsett.
   */
  answerTimerSec: number | null;
  /** Optional auto-advance interval between steps. */
  autoStepSec: number | null;
  /** Phones may create their own character (name, look and face photo) when joining. */
  allowPlayerCharacters: boolean;
  /** The effects "Tilfeldig alle" and new images pick from. */
  randomFilters: FilterId[];
  /** 'one': 1 point per correct answer. 'early': more points the earlier it is guessed. */
  scoring: Scoring;
}

export type Scoring = 'one' | 'early';

/**
 * Points for a correct answer at this step (0 = most hidden, stepsPerImage = the answer image,
 * where buzzing is closed). 'early': stepsPerImage points at the first step, down to 1 at the last.
 */
export function pointsFor(settings: Pick<GameSettings, 'scoring' | 'stepsPerImage'>, step: number): number {
  if (settings.scoring !== 'early') return 1;
  const n = settings.stepsPerImage;
  return Math.max(1, n - Math.max(0, step));
}

export interface Character {
  id: string;
  name: string;
  color: string;
  body: BodyId;
  headwear: HeadwearId | null;
  item: ItemId | null;
  /** Relative path inside the game folder (faces/<id>.png), or null for the default face. */
  face: string | null;
}

export interface GameImage {
  id: string;
  /** Relative path inside the game folder (images/<id>.<ext>). */
  file: string;
  name: string;
  filter: FilterId;
  seed: number;
  /**
   * Zoom: the point (0–1) it zooms out from (missing = automatic, the most detailed area near the centre).
   * Swirl: the centre of the swirl (missing = the middle of the image).
   */
  focus?: [number, number] | null;
  /** Zoom only: how much of the image the first step shows (0.02–0.4). Missing = 0.045. */
  zoomStart?: number | null;
}

export interface GameFile {
  version: 1;
  title: string;
  subtitle: string;
  theme: ThemeId;
  settings: GameSettings;
  characters: Character[];
  images: GameImage[];
}

/** File extension of a saved game: a zip with game.json, images/ and faces/. */
export const GAME_EXT = 'imgquiz';

/** A game as the console sees it: the file plus its unpacked working copy. */
export interface LoadedGame {
  /** Working folder (in the app's data folder) that autosave writes to and /media serves. */
  dir: string;
  /** The .imgquiz file it belongs to, or null if it has never been saved. */
  file: string | null;
  /** Changes since the .imgquiz file was last written. */
  dirty: boolean;
  game: GameFile;
}

/** An entry in the list of recent quizzes. */
export interface GameSummary {
  file: string;
  title: string;
  /** When it was last saved (ms). */
  modified: number;
  images: number;
  characters: number;
  /** False if the file has been moved or deleted. */
  exists: boolean;
}

/** A working copy with changes that were never saved to a file (e.g. after a crash). */
export interface RecoverableGame {
  dir: string;
  file: string | null;
  title: string;
  modified: number;
}

export const MAX_CHARACTERS = 8;

export const CHARACTER_COLORS = [
  '#c62828', '#2e7d32', '#f9a825', '#1565c0', '#6a1b9a', '#00838f', '#ef6c00', '#ad1457',
];

export const DEFAULT_SETTINGS: GameSettings = {
  stepsPerImage: 10,
  imageTimerSec: null,
  answerTimerSec: 10,
  autoStepSec: null,
  allowPlayerCharacters: true,
  randomFilters: ALL_FILTER_IDS,
  scoring: 'early',
};

export function uid(prefix = ''): string {
  return prefix + Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-4);
}

export function newSeed(): number {
  return Math.floor(Math.random() * 2 ** 31);
}

/** A new character; the name comes from the page, in its language ("Player 3"). */
export function newCharacter(index: number, name: string): Character {
  return {
    id: uid('c'),
    name,
    color: CHARACTER_COLORS[index % CHARACTER_COLORS.length],
    body: 'hverdag-mann',
    headwear: null,
    item: null,
    face: null,
  };
}

export function newGame(title: string): GameFile {
  return {
    version: 1,
    title,
    subtitle: '',
    theme: 'default',
    settings: { ...DEFAULT_SETTINGS },
    characters: [],
    images: [],
  };
}

export function newImage(file: string, name: string): GameImage {
  return { id: uid('i'), file, name, filter: randomFilter(), seed: newSeed() };
}

/** Fill in anything missing from an older or hand-edited game.json. */
/** Answer time slider: ANSWER_MIN…ANSWER_MAX seconds, and one more notch for "Manuell". */
export const ANSWER_MIN = 3;
export const ANSWER_MAX = 60;

function normalizeSettings(raw: (Partial<GameSettings> & { lockSec?: number }) | undefined): GameSettings {
  const { lockSec, ...rest } = raw ?? {};
  const s: GameSettings = { ...DEFAULT_SETTINGS, ...rest };
  // Older files: no answer time meant "locked for lockSec seconds". Keep that behaviour.
  if (raw && typeof lockSec === 'number' && raw.answerTimerSec == null) s.answerTimerSec = lockSec;
  const known = Array.isArray(s.randomFilters) ? s.randomFilters.filter((id) => ALL_FILTER_IDS.includes(id)) : [];
  s.randomFilters = known.length ? known : ALL_FILTER_IDS;
  if (s.scoring !== 'one' && s.scoring !== 'early') s.scoring = DEFAULT_SETTINGS.scoring;
  return s;
}

export function normalizeGame(input: Partial<GameFile> & { scores?: unknown }): GameFile {
  // Scores used to be saved in the file; they only live for one presentation now.
  const { scores: _old, ...g } = input;
  void _old;
  const base = newGame(g.title ?? '');
  return {
    ...base,
    ...g,
    version: 1,
    settings: normalizeSettings(g.settings),
    characters: (g.characters ?? base.characters).slice(0, MAX_CHARACTERS),
    images: g.images ?? [],
  };
}

/**
 * Clean up a character sent by a phone: only known parts, a short name, a hex colour,
 * and a face path that the server itself handed out (checked by the caller).
 */
export function sanitizeCharacter(
  input: unknown,
  ids: { bodies: readonly string[]; headwear: readonly string[]; items: readonly string[] },
): Omit<Character, 'id'> | null {
  if (!input || typeof input !== 'object') return null;
  const c = input as Record<string, unknown>;
  const name = typeof c.name === 'string' ? c.name.replace(/[\u0000-\u001f]/g, '').trim().slice(0, 16) : '';
  if (!name) return null;
  const color = typeof c.color === 'string' && /^#[0-9a-f]{6}$/i.test(c.color) ? c.color : null;
  const body = typeof c.body === 'string' && ids.bodies.includes(c.body) ? c.body : null;
  if (!color || !body) return null;
  const headwear = typeof c.headwear === 'string' && ids.headwear.includes(c.headwear) ? c.headwear : null;
  const item = typeof c.item === 'string' && ids.items.includes(c.item) ? c.item : null;
  const face = typeof c.face === 'string' && /^faces\/[a-z0-9-]+\.png$/i.test(c.face) ? c.face : null;
  return { name, color, body, headwear, item, face } as Omit<Character, 'id'>;
}
