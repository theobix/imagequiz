import type { Lang } from './lang';
import type { Character, GameImage, GameSettings, ThemeId } from './game';

export const PORT = 3000;

export type Slide =
  | { kind: 'title' }
  /** step 0..steps-1 are filtered; step === steps is the final, unfiltered image. */
  | { kind: 'image'; index: number; step: number }
  | { kind: 'end' };

/** The parts of the game the presentation and phones need. */
export interface PublicGame {
  title: string;
  subtitle: string;
  theme: ThemeId;
  settings: GameSettings;
  characters: Character[];
  images: GameImage[];
}

export interface SessionState {
  /** The app's language (set on the PC; the projector and phones follow it). */
  lang?: Lang;
  presenting: boolean;
  game: PublicGame | null;
  slide: Slide;
  scores: Record<string, number>;
  /** Character who buzzed first, or null when the buzzers are open. */
  lockedBy: string | null;
  /** Epoch ms when the lock (= answer time) ends; 0 when open. */
  lockUntil: number;
  /** Characters that have used their buzz on this image. */
  buzzedThisRound: string[];
  /** Characters made on a phone during this presentation (not picked from the PC's list). */
  phoneMade: string[];
  round: number;
  /** Characters claimed by a phone. */
  taken: string[];
  /** Characters whose phone is connected right now. */
  online: string[];
  /** Epoch ms when the image timer runs out (0 = no timer / not running). */
  imageDeadline: number;
  /** Remaining image time while paused (ms), 0 if not paused. */
  imagePausedMs: number;
  /** Epoch ms of the next automatic step (0 = auto-step off or paused). */
  autoNextAt: number;
  /** True while auto-step waits for the host after a buzz. */
  autoPaused: boolean;
  /** True while the remaining steps play quickly after a correct answer. */
  fastForward: boolean;
  /** Points given for the last correct answer (shown with "Riktig!"). */
  awarded?: number;
  showQr: boolean;
  showScores: boolean;
  joinUrl: string;
}

export interface ServerToClient {
  state: (s: SessionState) => void;
  buzzed: (e: { characterId: string; test?: boolean }) => void;
  /** Sent to one phone: the character it holds (or null), and whether this phone made it (and may edit it). */
  me: (e: { characterId: string | null; canEdit: boolean }) => void;
  'claim:denied': (e: { characterId: string }) => void;
}

export interface ClientToServer {
  // phones
  claim: (e: { characterId: string }) => void;
  unclaim: () => void;
  buzz: () => void;
  /**
   * Create a character (no id) or edit the one this phone created (with id), when the game
   * allows it. The face must be a path returned by POST /api/face. The phone then holds it.
   */
  'character:save': (e: { id?: string; character: Omit<Character, 'id'> }, ack: (r: CharacterSaveResult) => void) => void;
  // host (only accepted from the PC itself)
  'slide:next': () => void;
  'slide:prev': () => void;
  'slide:final': () => void;
  'slide:nextImage': () => void;
  'slide:prevImage': () => void;
  'slide:goto': (e: { index: number }) => void;
  'slide:title': () => void;
  'answer:correct': () => void;
  'answer:wrong': () => void;
  'auto:resume': () => void;
  'score:add': (e: { characterId: string; delta: number }) => void;
  'score:reset': (e: { characterId: string }) => void;
  'score:resetAll': () => void;
  'round:reset': () => void;
  'round:resetPlayer': (e: { characterId: string }) => void;
  'claim:release': (e: { characterId: string }) => void;
  'qr:toggle': () => void;
  'scores:toggle': () => void;
  'test:buzz': (e: { characterId: string }) => void;
}

export type CharacterSaveResult = { ok: true; id: string } | { ok: false; error: string };

export function finalStep(game: PublicGame): number {
  return game.settings.stepsPerImage;
}
