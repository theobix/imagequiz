/**
 * The reveal effects from the original PowerPoint generator.
 * (Old ids are kept so saved games still load: noise = TV static,
 * pattern = reversed Turing, stripes = blinds, circles = overlapping discs.)
 */
export type FilterId =
  // A. cover shapes that disappear
  | 'squares'
  | 'triangles'
  | 'hexagons'
  | 'shards'
  | 'diamonds'
  | 'circles'
  // B. filters
  | 'blur'
  | 'dark'
  | 'pattern'
  | 'pixelate'
  | 'noise'
  | 'sketch'
  // C. geometry
  | 'swirl'
  | 'zoom'
  // D. partial windows
  | 'spotlights'
  | 'stripes';

/** All effects, in the order the pickers show them. Their names are in the pages' dictionaries. */
export const FILTERS: { id: FilterId }[] = [
  { id: 'squares' },
  { id: 'triangles' },
  { id: 'hexagons' },
  { id: 'shards' },
  { id: 'diamonds' },
  { id: 'circles' },
  { id: 'blur' },
  { id: 'dark' },
  { id: 'pattern' },
  { id: 'pixelate' },
  { id: 'noise' },
  { id: 'sketch' },
  { id: 'swirl' },
  { id: 'zoom' },
  { id: 'spotlights' },
  { id: 'stripes' },
];

/** Squares, hexagons, triangles and shards count as one type of effect. */
export function filterType(id: FilterId): string {
  return id === 'squares' || id === 'hexagons' || id === 'triangles' || id === 'shards' ? 'tiles' : id;
}

/** Effects with randomness baked in (cell order, static, spotlight positions): "Ny variant" gives a new one. */
export const SEEDED_FILTERS: FilterId[] = ['squares', 'triangles', 'hexagons', 'shards', 'diamonds', 'circles', 'noise', 'spotlights'];
/** Effects that can be tuned by hand in the tuning window. */
export const TUNABLE_FILTERS: FilterId[] = ['zoom', 'swirl'];
export const DEFAULT_ZOOM_START = 0.045;

export const ALL_FILTER_IDS: FilterId[] = FILTERS.map((f) => f.id);

/** The effects grouped the way the console shows them. */
export type FilterGroup = 'covers' | 'filters' | 'geometry' | 'windows';
export const FILTER_GROUPS: { key: FilterGroup; ids: FilterId[] }[] = [
  { key: 'covers', ids: ['squares', 'triangles', 'hexagons', 'shards', 'diamonds', 'circles'] },
  { key: 'filters', ids: ['blur', 'dark', 'pattern', 'pixelate', 'noise', 'sketch'] },
  { key: 'geometry', ids: ['swirl', 'zoom'] },
  { key: 'windows', ids: ['spotlights', 'stripes'] },
];

/**
 * A random filter from `allowed` (default: all), not of the same type as `prev` when there is
 * another choice (so the same effect doesn't come twice in a row).
 */
export function randomFilter(prev?: FilterId | null, allowed: FilterId[] = ALL_FILTER_IDS): FilterId {
  const all = allowed.length ? allowed : ALL_FILTER_IDS;
  const other = prev ? all.filter((id) => filterType(id) !== filterType(prev)) : all;
  const pool = other.length ? other : all;
  return pool[Math.floor(Math.random() * pool.length)];
}

/** Random filters for a whole list, no type twice in a row (when the allowed set makes that possible). */
export function randomFilters(count: number, prev?: FilterId | null, allowed?: FilterId[]): FilterId[] {
  const out: FilterId[] = [];
  let last = prev ?? null;
  for (let i = 0; i < count; i++) {
    last = randomFilter(last, allowed);
    out.push(last);
  }
  return out;
}

