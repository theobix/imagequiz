import type { Character } from '../../shared/game';
import type { SessionState } from '../../shared/protocol';

/**
 * The characters actually playing: chosen on a phone that is connected. Someone who already
 * has points stays on the board while their phone sleeps, so scores don't jump around.
 */
export function playing(state: SessionState): Character[] {
  const g = state.game;
  if (!g) return [];
  return g.characters.filter(
    (c) => state.taken.includes(c.id) && (state.online.includes(c.id) || (state.scores[c.id] ?? 0) > 0),
  );
}
