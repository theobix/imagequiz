import type { FilterId } from '../../shared/filters';
import { renderSwirl, renderZoom } from './warp';
import { renderStatic, renderDark, renderBlur, renderPixelate, renderTuring, renderSketch } from './tone';
import { renderCovers, renderSpotlights, renderBlinds } from './covers';

/**
 * Filter engine: every step of every image is generated from
 * (source image, filter, seed, step, steps), so nothing needs to be stored and
 * a new seed gives a new random variant.
 *
 * The effects follow the original PowerPoint generator, which had 11 frames per
 * photo: k = 0 (hidden) … 9 (last filtered frame), 10 = the untouched photo.
 * With a different number of steps, the steps are spread evenly over k = 0…9.
 */

export interface Source {
  canvas: HTMLCanvasElement;
  width: number;
  height: number;
  /** The photo at (close to) full resolution, for the zoom effect. Null for small thumbnails. */
  original: ImageBitmap | null;
  /** Lazily read pixels (for per-pixel filters). */
  pixels(): ImageData;
  /** Per-source cache for things like noise maps and cell layouts. */
  cache: Map<string, unknown>;
}

export interface StepOptions {
  filter: FilterId;
  seed: number;
  step: number;
  steps: number;
  /** Theme cover colours: cover A, cover B, outline. */
  cover: [string, string, string];
  /** Zoom focus / swirl centre (0–1); automatic when missing. */
  focus?: [number, number] | null;
  /** Zoom: share of the image the first step shows. */
  zoomStart?: number | null;
}

/** Background colour used by the sketch effect (from the original slides). */
export const BACKGROUND: [number, number, number] = [14, 26, 20];

/** Position of a step on the original 0…9 scale (9 = last filtered frame). */
export function specK(step: number, steps: number): number {
  if (steps <= 1) return 9;
  return Math.min(9, (9 * step) / (steps - 1));
}

/** Growth curve F_k = (r^k − 1) / (r^10 − 1). */
export function growth(k: number, r = 1.35): number {
  return (Math.pow(r, k) - 1) / (Math.pow(r, 10) - 1);
}

/** Read a per-k table (k = 0…9) at a fractional k; `geometric` interpolates in log space. */
export function table(values: number[], k: number, geometric = false): number {
  const i = Math.max(0, Math.min(values.length - 1, k));
  const i0 = Math.floor(i);
  const i1 = Math.min(values.length - 1, i0 + 1);
  const t = i - i0;
  const a = values[i0];
  const b = values[i1];
  if (geometric && a > 0 && b > 0) return a * Math.pow(b / a, t);
  return a + (b - a) * t;
}

/**
 * How many of n cells are revealed at each filtered step: round(n·F_k), rising by at
 * least 1 per step (the final image shows everything anyway).
 */
export function revealCounts(n: number, steps: number): number[] {
  const out: number[] = [];
  for (let s = 0; s < steps; s++) {
    let c = Math.round(n * growth(specK(s, steps)));
    if (s > 0) c = Math.max(c, out[s - 1] + 1);
    out.push(Math.min(n, c));
  }
  return out;
}

export function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function shuffled<T>(items: T[], rand: () => number): T[] {
  const a = items.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function cached<T>(src: Source, key: string, make: () => T): T {
  if (!src.cache.has(key)) src.cache.set(key, make());
  return src.cache.get(key) as T;
}

export function makeCanvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

export function ctx2d(c: HTMLCanvasElement): CanvasRenderingContext2D {
  return c.getContext('2d', { willReadFrequently: true })!;
}

/** A copy of an image or canvas at w×h. */
export function resized(img: CanvasImageSource, w: number, h: number): HTMLCanvasElement {
  const c = makeCanvas(w, h);
  const g = ctx2d(c);
  g.imageSmoothingQuality = 'high';
  g.drawImage(img, 0, 0, w, h);
  return c;
}

/**
 * Gaussian blur with standard deviation `sigma` (px), returned as an opaque canvas
 * of the same size. Edges are normalised (no dark border): the browser blurs with
 * transparent surroundings, and reading back un-premultiplies the colour.
 * Large blurs run on a smaller copy and are scaled back up.
 */
export function gaussian(img: HTMLCanvasElement, sigma: number): HTMLCanvasElement {
  const w = img.width;
  const h = img.height;
  if (sigma < 0.3) return resized(img, w, h);
  const f = Math.max(1, sigma / 6);
  const sw = Math.max(1, Math.round(w / f));
  const sh = Math.max(1, Math.round(h / f));
  const small = f > 1 ? resized(img, sw, sh) : img;
  const t = makeCanvas(sw, sh);
  const tg = ctx2d(t);
  tg.filter = `blur(${sigma / f}px)`;
  tg.drawImage(small, 0, 0);
  tg.filter = 'none';
  const id = tg.getImageData(0, 0, sw, sh);
  for (let i = 3; i < id.data.length; i += 4) id.data[i] = 255;
  tg.putImageData(id, 0, 0);
  return f > 1 ? resized(t, w, h) : t;
}

export function readPixels(c: HTMLCanvasElement): ImageData {
  return ctx2d(c).getImageData(0, 0, c.width, c.height);
}

/** Gray (0–255) of an RGBA buffer. */
export function grayOf(d: Uint8ClampedArray): Float32Array {
  const g = new Float32Array(d.length / 4);
  for (let i = 0; i < g.length; i++) g[i] = d[i * 4] * 0.299 + d[i * 4 + 1] * 0.587 + d[i * 4 + 2] * 0.114;
  return g;
}

/**
 * Detail map: |gray − G3(gray)| on a copy about 300 px high (cached).
 * Used to reveal dull areas first and faces last, and to find a zoom focus.
 */
export interface DetailMap {
  w: number;
  h: number;
  /** map px per source px */
  scale: number;
  d: Float32Array;
}
export function detailMap(src: Source): DetailMap {
  return cached(src, 'detail', () => {
    const h = Math.min(300, src.height);
    const scale = h / src.height;
    const w = Math.max(1, Math.round(src.width * scale));
    const small = resized(src.canvas, w, h);
    const g0 = grayOf(readPixels(small).data);
    const g1 = grayOf(readPixels(gaussian(small, 3)).data);
    const d = new Float32Array(g0.length);
    for (let i = 0; i < d.length; i++) d[i] = Math.abs(g0[i] - g1[i]);
    return { w, h, scale, d };
  });
}

/** Load an image URL, applying EXIF rotation, downscaled to fit maxW×maxH. */
export async function loadSource(url: string, maxW = 1920, maxH = 1080): Promise<Source> {
  const blob = await fetch(url).then((r) => {
    if (!r.ok) throw new Error(`Kunne ikke laste ${url}`);
    return r.blob();
  });
  const full = await createImageBitmap(blob, { imageOrientation: 'from-image' });
  const scale = Math.min(1, maxW / full.width, maxH / full.height);
  const w = Math.max(1, Math.round(full.width * scale));
  const h = Math.max(1, Math.round(full.height * scale));
  const canvas = makeCanvas(w, h);
  const g = ctx2d(canvas);
  g.imageSmoothingQuality = 'high';
  g.drawImage(full, 0, 0, w, h);
  // Big (projector/preview) sources keep a sharper copy for zooming into details.
  let original: ImageBitmap | null = null;
  if (maxW >= 960 && scale < 1) {
    const cap = Math.min(1, 4096 / Math.max(full.width, full.height));
    original =
      cap < 1
        ? await createImageBitmap(full, { resizeWidth: Math.round(full.width * cap), resizeHeight: Math.round(full.height * cap), resizeQuality: 'high' })
        : full;
  }
  if (original !== full) full.close();
  let px: ImageData | null = null;
  return {
    canvas,
    width: w,
    height: h,
    original,
    pixels: () => (px ??= g.getImageData(0, 0, w, h)),
    cache: new Map(),
  };
}

/** Draw one step into `out` (resized to the source size). */
export function renderStep(src: Source, o: StepOptions, out: HTMLCanvasElement) {
  if (out.width !== src.width) out.width = src.width;
  if (out.height !== src.height) out.height = src.height;
  const g = ctx2d(out);
  g.save();
  g.filter = 'none';
  g.globalAlpha = 1;
  g.globalCompositeOperation = 'source-over';
  g.imageSmoothingEnabled = true;
  g.clearRect(0, 0, out.width, out.height);
  if (o.step >= o.steps) {
    g.drawImage(src.canvas, 0, 0);
    g.restore();
    return;
  }
  const k = specK(o.step, o.steps);
  switch (o.filter) {
    case 'swirl':
      renderSwirl(src, g, k, o.focus ?? null);
      break;
    case 'zoom':
      renderZoom(src, g, k, o.focus ?? null, o.zoomStart ?? null);
      break;
    case 'noise':
      renderStatic(src, g, k, o.seed);
      break;
    case 'dark':
      renderDark(src, g, k);
      break;
    case 'blur':
      renderBlur(src, g, k);
      break;
    case 'pixelate':
      renderPixelate(src, g, k);
      break;
    case 'pattern':
      renderTuring(src, g, k);
      break;
    case 'sketch':
      renderSketch(src, g, k);
      break;
    case 'spotlights':
      renderSpotlights(src, g, k, o.seed, o.cover);
      break;
    case 'stripes':
      renderBlinds(src, g, k, o.cover);
      break;
    default:
      renderCovers(src, g, o.filter, o.step, o.steps, o.seed, o.cover);
  }
  g.restore();
}
