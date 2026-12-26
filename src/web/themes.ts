import type { ThemeId } from '../shared/game';

export interface Theme {
  id: ThemeId;
  label: string;
  /** Slide background. */
  bg: string;
  /** Soft radial glow behind slides. */
  glow: string;
  text: string;
  accent: string;
  /** Title card / scoreboard card gradient and border. */
  cardFrom: string;
  cardTo: string;
  cardBorder: string;
  /** Three shades for the cover filters (squares, triangles, circles, shards, stripes). */
  cover: [string, string, string];
  /** Confetti colours for the buzz animation. */
  confetti: string[];
  snow: boolean;
  lights: boolean;
  trees: boolean;
  bells: boolean;
  /** Little decoration on top of score cards. */
  snowCaps: boolean;
}

export const THEMES: Record<ThemeId, Theme> = {
  default: {
    id: 'default',
    label: 'Standard',
    bg: '#10131f',
    glow: 'rgba(77, 208, 225, 0.12)',
    text: '#ffffff',
    accent: '#ffd54f',
    cardFrom: '#24305e',
    cardTo: '#121a36',
    cardBorder: '#ffd54f',
    cover: ['#2c3e75', '#233263', '#152044'],
    confetti: ['#ffd54f', '#4dd0e1', '#ff6e91', '#b388ff', '#69f0ae', '#ffffff'],
    snow: false,
    lights: false,
    trees: false,
    bells: false,
    snowCaps: false,
  },
  christmas: {
    id: 'christmas',
    label: 'Jul',
    bg: '#0e1a14',
    glow: 'rgba(255, 213, 79, 0.10)',
    text: '#ffffff',
    accent: '#ffd54f',
    cardFrom: '#7a0f1a',
    cardTo: '#3b060c',
    cardBorder: '#ffd54f',
    cover: ['#7a0f19', '#610a13', '#3b040a'],
    confetti: ['#d32f2f', '#2e7d32', '#ffd54f', '#ffffff', '#c0c0c0'],
    snow: true,
    lights: true,
    trees: true,
    bells: true,
    snowCaps: false,
  },
};

export function theme(id: ThemeId | undefined): Theme {
  return THEMES[id ?? 'default'] ?? THEMES.default;
}
