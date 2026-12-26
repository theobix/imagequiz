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

export const FILTERS: { id: FilterId; label: string }[] = [
  { id: 'squares', label: 'Ruter' },
  { id: 'triangles', label: 'Trekanter' },
  { id: 'hexagons', label: 'Sekskanter' },
  { id: 'shards', label: 'Glasskår' },
  { id: 'diamonds', label: 'Diamanter' },
  { id: 'circles', label: 'Sirkler' },
  { id: 'blur', label: 'Uskarp' },
  { id: 'dark', label: 'Mørke' },
  { id: 'pattern', label: 'Turing-mønster' },
  { id: 'pixelate', label: 'Piksler' },
  { id: 'noise', label: 'TV-støy' },
  { id: 'sketch', label: 'Skisse' },
  { id: 'swirl', label: 'Virvel' },
  { id: 'zoom', label: 'Zoom' },
  { id: 'spotlights', label: 'Lyskjegler' },
  { id: 'stripes', label: 'Persienner' },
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
export const FILTER_GROUPS: { label: string; ids: FilterId[] }[] = [
  { label: 'Dekker', ids: ['squares', 'triangles', 'hexagons', 'shards', 'diamonds', 'circles'] },
  { label: 'Filtre', ids: ['blur', 'dark', 'pattern', 'pixelate', 'noise', 'sketch'] },
  { label: 'Geometri', ids: ['swirl', 'zoom'] },
  { label: 'Vinduer', ids: ['spotlights', 'stripes'] },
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

export function filterLabel(id: FilterId): string {
  return FILTERS.find((f) => f.id === id)?.label ?? id;
}
