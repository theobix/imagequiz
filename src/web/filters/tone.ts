import {
  BACKGROUND,
  Source,
  cached,
  ctx2d,
  gaussian,
  grayOf,
  makeCanvas,
  mulberry32,
  readPixels,
  resized,
  table,
} from './engine';
import { FImage, gaussF } from './gauss';
import { turingGL } from './turingGL';

/** S = the short side of the image. */
const short = (src: Source) => Math.min(src.width, src.height);

/** 7. Blur: σ_k = 0.17S · (0.0055/0.17)^((k/9)^1.6). */
export function renderBlur(src: Source, g: CanvasRenderingContext2D, k: number) {
  const sigma = 0.17 * short(src) * Math.pow(0.0055 / 0.17, Math.pow(k / 9, 1.6));
  g.drawImage(gaussian(src.canvas, sigma), 0, 0);
}

/** 8. Dark: multiply RGB by a fixed table. */
const DARK = [0, 0.012, 0.017, 0.024, 0.034, 0.048, 0.068, 0.1, 0.16, 0.3];
export function renderDark(src: Source, g: CanvasRenderingContext2D, k: number) {
  g.fillStyle = '#000';
  g.fillRect(0, 0, src.width, src.height);
  g.globalAlpha = table(DARK, k, true);
  g.drawImage(src.canvas, 0, 0);
  g.globalAlpha = 1;
}

/** Box-average down to w×h (halving first, so every pixel counts). */
function boxDown(img: HTMLCanvasElement, w: number, h: number): HTMLCanvasElement {
  let c = img;
  while (c.width / 2 >= w && c.height / 2 >= h) c = resized(c, Math.round(c.width / 2), Math.round(c.height / 2));
  return resized(c, w, h);
}

/** 10. Pixelation: N blocks on the short side, nearest-neighbour upscale. */
const PIXEL_N = [2, 3, 4, 5, 6, 8, 10, 13, 19, 30];
export function renderPixelate(src: Source, g: CanvasRenderingContext2D, k: number) {
  const { width: w, height: h } = src;
  const n = Math.max(1, Math.round(table(PIXEL_N, k, true)));
  const S = short(src);
  const bw = Math.max(1, Math.round((n * w) / S));
  const bh = Math.max(1, Math.round((n * h) / S));
  const small = cached(src, `pix:${bw}x${bh}`, () => boxDown(src.canvas, bw, bh));
  g.imageSmoothingEnabled = false;
  g.drawImage(small, 0, 0, w, h);
  g.imageSmoothingEnabled = true;
}

/**
 * 11. TV static: blocks of max(6, S/130) px with a fixed random threshold u. Where
 * u < f_k the photo shows; elsewhere the average colour of another random block.
 */
const STATIC_F = [0, 0.03, 0.06, 0.1, 0.15, 0.21, 0.29, 0.4, 0.55, 0.75];
export function renderStatic(src: Source, g: CanvasRenderingContext2D, k: number, seed: number) {
  const { width: w, height: h } = src;
  const b = Math.max(6, Math.round(short(src) / 130));
  const cols = Math.ceil(w / b);
  const rows = Math.ceil(h / b);
  const n = cols * rows;
  const lay = cached(src, `static:${seed}`, () => {
    const rand = mulberry32(seed ^ 0x57a71c);
    const u = new Float32Array(n);
    const other = new Uint32Array(n);
    for (let i = 0; i < n; i++) {
      u[i] = rand();
      other[i] = Math.floor(rand() * n);
    }
    // Average colour per block: put the photo on a grid of whole blocks, then box-average.
    const grid = makeCanvas(cols * b, rows * b);
    const gg = ctx2d(grid);
    gg.drawImage(src.canvas, 0, 0, w, h, 0, 0, cols * b, rows * b);
    const avg = readPixels(boxDown(grid, cols, rows)).data;
    return { u, other, avg };
  });
  const f = table(STATIC_F, k);
  const small = makeCanvas(cols, rows);
  const sg = ctx2d(small);
  const id = sg.createImageData(cols, rows);
  const d = id.data;
  for (let i = 0; i < n; i++) {
    if (lay.u[i] < f) continue; // transparent: the photo shows through
    const j = lay.other[i] * 4;
    d[i * 4] = lay.avg[j];
    d[i * 4 + 1] = lay.avg[j + 1];
    d[i * 4 + 2] = lay.avg[j + 2];
    d[i * 4 + 3] = 255;
  }
  sg.putImageData(id, 0, 0);
  g.drawImage(src.canvas, 0, 0);
  g.imageSmoothingEnabled = false;
  g.drawImage(small, 0, 0, cols * b, rows * b);
  g.imageSmoothingEnabled = true;
}

/**
 * 9. Reversed Turing patterns: repeated sharpen + blur on the photo itself
 * (short side 420 px, each RGB channel separately), t = 1…110. Step 0 shows
 * t = 110 and later steps show earlier t, back to t = 1.
 */
const TURING_T = [110, 64, 40, 26, 17, 11, 7, 4, 2, 1];
function turingFrames(src: Source): Map<number, HTMLCanvasElement> {
  return cached(src, 'turing', () => {
    const S = short(src);
    const lw = Math.max(1, Math.round((src.width * 420) / S));
    const lh = Math.max(1, Math.round((src.height * 420) / S));
    const N = lw * lh;
    const base = readPixels(resized(src.canvas, lw, lh)).data;
    // Fast path: the GPU.
    const gpu = turingGL(base, lw, lh, TURING_T);
    if (gpu) {
      const out = new Map<number, HTMLCanvasElement>();
      for (const [t, id] of gpu) {
        const c = makeCanvas(lw, lh);
        ctx2d(c).putImageData(id, 0, 0);
        out.set(t, c);
      }
      return out;
    }
    const img: FImage = { w: lw, h: lh, d: new Float32Array(N * 3) };
    const x = img.d;
    for (let i = 0; i < N; i++) {
      x[i * 3] = base[i * 4] / 255;
      x[i * 3 + 1] = base[i * 4 + 1] / 255;
      x[i * 3 + 2] = base[i * 4 + 2] / 255;
    }
    const frames = new Map<number, HTMLCanvasElement>();
    const keep = new Set(TURING_T);
    for (let t = 1; t <= 110; t++) {
      const s = 1.3 + 3.6 * Math.pow(Math.min(1, t / 70), 0.8);
      // sharpen: x ← clip(x + 4(x − G_2s(x)))
      let g = gaussF(img, 2 * s).d;
      for (let i = 0; i < x.length; i++) x[i] = Math.min(1, Math.max(0, x[i] + 4 * (x[i] - g[i])));
      // blur: x ← G_0.62s(x)
      x.set(gaussF(img, 0.62 * s).d);
      // even out light: x ← x − 0.10·min(1, t/20)·(G_7s(x) − 0.5)
      g = gaussF(img, 7 * s).d;
      const a = 0.1 * Math.min(1, t / 20);
      for (let i = 0; i < x.length; i++) x[i] -= a * (g[i] - 0.5);
      if (keep.has(t)) {
        // Contrast boost for display only, for t > 4.
        const c = makeCanvas(lw, lh);
        const cg = ctx2d(c);
        const id = cg.createImageData(lw, lh);
        for (let i = 0; i < N; i++) {
          for (let ch = 0; ch < 3; ch++) {
            const v = x[i * 3 + ch];
            id.data[i * 4 + ch] = (t > 4 ? 1.5 * (v - 0.5) + 0.5 : v) * 255;
          }
          id.data[i * 4 + 3] = 255;
        }
        cg.putImageData(id, 0, 0);
        frames.set(t, c);
      }
    }
    return frames;
  });
}

export function renderTuring(src: Source, g: CanvasRenderingContext2D, k: number) {
  const t = TURING_T[Math.max(0, Math.min(9, Math.round(k)))];
  const frame = turingFrames(src).get(t)!;
  g.imageSmoothingQuality = 'high';
  g.drawImage(frame, 0, 0, src.width, src.height);
}

/**
 * 12. Outline sketch that gains colour: edges of the blurred grayscale (short side
 * 630 px), thresholded more and more loosely, drawn light on a dark background,
 * with the photo blended in over the last steps.
 */
const SKETCH_PHOTO = [0, 0, 0, 0, 0, 0, 0, 0.1, 0.25, 0.5];
const LINE = [235, 232, 215];
export function renderSketch(src: Source, g: CanvasRenderingContext2D, k: number) {
  const bg = BACKGROUND.map((v) => v * 0.6);
  if (k < 0.5) {
    g.fillStyle = `rgb(${bg.join(',')})`;
    g.fillRect(0, 0, src.width, src.height);
    return;
  }
  const frame = cached(src, `sketch:${k.toFixed(3)}`, () => {
    const S = short(src);
    const lw = Math.max(3, Math.round((src.width * 630) / S));
    const lh = Math.max(3, Math.round((src.height * 630) / S));
    const small = cached(src, 'sketch:base', () => resized(src.canvas, lw, lh));
    const photo = cached(src, 'sketch:photo', () => readPixels(small).data);
    const j = Math.max(0, (k - 1) / 8);
    const sigma = 6 * Math.pow(1 / 6, j);
    const T = 0.95 - 0.8 * Math.pow(j, 0.8);
    const gray = grayOf(readPixels(gaussian(small, sigma)).data);
    // Gradient magnitude (central differences).
    const E = new Float32Array(lw * lh);
    for (let y = 1; y < lh - 1; y++) {
      for (let x = 1; x < lw - 1; x++) {
        const i = y * lw + x;
        const gx = (gray[i + 1] - gray[i - 1]) / 2;
        const gy = (gray[i + lw] - gray[i - lw]) / 2;
        E[i] = Math.sqrt(gx * gx + gy * gy);
      }
    }
    // Divide by the 99.3rd percentile (from a sample).
    const every = Math.max(1, Math.floor(E.length / 60000));
    const sample: number[] = [];
    for (let i = 0; i < E.length; i += every) sample.push(E[i]);
    sample.sort((a, b) => a - b);
    const p = sample[Math.floor(sample.length * 0.993)] || 1;
    const blend = table(SKETCH_PHOTO, k);
    const out = makeCanvas(lw, lh);
    const og = ctx2d(out);
    const id = og.createImageData(lw, lh);
    const d = id.data;
    for (let i = 0; i < E.length; i++) {
      const m = Math.min(1, Math.max(0, (E[i] / p - T) / 0.18));
      for (let c = 0; c < 3; c++) {
        const v = bg[c] + (LINE[c] - bg[c]) * m;
        d[i * 4 + c] = v + (photo[i * 4 + c] - v) * blend;
      }
      d[i * 4 + 3] = 255;
    }
    og.putImageData(id, 0, 0);
    return out;
  });
  g.imageSmoothingQuality = 'high';
  g.drawImage(frame, 0, 0, src.width, src.height);
}
