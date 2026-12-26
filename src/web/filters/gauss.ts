/**
 * Fast approximate Gaussian blur on float RGB images (3 interleaved channels),
 * done as three box blurs with running sums. Large sigmas run on a smaller copy.
 * Edges are clamped (like scipy's "nearest"/"reflect" closely enough for this use).
 */

export interface FImage {
  w: number;
  h: number;
  /** RGB interleaved, length w*h*3 */
  d: Float32Array;
}

/** Box radii for 3 passes approximating a Gaussian of `sigma`. */
function boxRadii(sigma: number): number[] {
  const n = 3;
  const wIdeal = Math.sqrt((12 * sigma * sigma) / n + 1);
  let wl = Math.floor(wIdeal);
  if (wl % 2 === 0) wl--;
  const wu = wl + 2;
  const mIdeal = (12 * sigma * sigma - n * wl * wl - 4 * n * wl - 3 * n) / (-4 * wl - 4);
  const m = Math.round(mIdeal);
  return Array.from({ length: n }, (_, i) => ((i < m ? wl : wu) - 1) / 2);
}

/** One box blur pass along rows (horizontal) from a to b. */
function boxH(a: Float32Array, b: Float32Array, w: number, h: number, r: number) {
  if (r <= 0) {
    b.set(a);
    return;
  }
  const inv = 1 / (2 * r + 1);
  for (let y = 0; y < h; y++) {
    const row = y * w * 3;
    const lastI = row + (w - 1) * 3;
    let a0 = r * a[row], a1 = r * a[row + 1], a2 = r * a[row + 2];
    for (let i = 0; i < r; i++) {
      const j = row + Math.min(i, w - 1) * 3;
      a0 += a[j];
      a1 += a[j + 1];
      a2 += a[j + 2];
    }
    for (let x = 0; x < w; x++) {
      const ai = x + r < w ? row + (x + r) * 3 : lastI;
      a0 += a[ai];
      a1 += a[ai + 1];
      a2 += a[ai + 2];
      const o = row + x * 3;
      b[o] = a0 * inv;
      b[o + 1] = a1 * inv;
      b[o + 2] = a2 * inv;
      const si = x - r >= 0 ? row + (x - r) * 3 : row;
      a0 -= a[si];
      a1 -= a[si + 1];
      a2 -= a[si + 2];
    }
  }
}

/** One box blur pass along columns (vertical) from a to b, walking row by row (cache friendly). */
function boxV(a: Float32Array, b: Float32Array, w: number, h: number, r: number) {
  if (r <= 0) {
    b.set(a);
    return;
  }
  const inv = 1 / (2 * r + 1);
  const stride = w * 3;
  const acc = new Float32Array(stride);
  const lastRow = (h - 1) * stride;
  for (let c = 0; c < stride; c++) acc[c] = r * a[c];
  for (let i = 0; i < r; i++) {
    const row = Math.min(i, h - 1) * stride;
    for (let c = 0; c < stride; c++) acc[c] += a[row + c];
  }
  for (let y = 0; y < h; y++) {
    const addRow = y + r < h ? (y + r) * stride : lastRow;
    const subRow = y - r >= 0 ? (y - r) * stride : 0;
    const out = y * stride;
    for (let c = 0; c < stride; c++) {
      acc[c] += a[addRow + c];
      b[out + c] = acc[c] * inv;
      acc[c] -= a[subRow + c];
    }
  }
}

function blurSame(img: FImage, sigma: number): FImage {
  const { w, h } = img;
  let a = img.d.slice();
  let b = new Float32Array(a.length);
  for (const r of boxRadii(sigma)) {
    const ri = Math.round(r);
    boxH(a, b, w, h, ri);
    boxV(b, a, w, h, ri);
  }
  void b;
  return { w, h, d: a };
}

/** Box-average downscale by an integer factor. */
function down(img: FImage, f: number): FImage {
  const w = Math.max(1, Math.floor(img.w / f));
  const h = Math.max(1, Math.floor(img.h / f));
  const d = new Float32Array(w * h * 3);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let r = 0, g = 0, b = 0, n = 0;
      for (let yy = y * f; yy < Math.min(img.h, (y + 1) * f); yy++)
        for (let xx = x * f; xx < Math.min(img.w, (x + 1) * f); xx++) {
          const i = (yy * img.w + xx) * 3;
          r += img.d[i];
          g += img.d[i + 1];
          b += img.d[i + 2];
          n++;
        }
      const o = (y * w + x) * 3;
      d[o] = r / n;
      d[o + 1] = g / n;
      d[o + 2] = b / n;
    }
  return { w, h, d };
}

/** Bilinear upscale to w×h (index/weight tables precomputed per axis). */
function up(img: FImage, w: number, h: number): FImage {
  const d = new Float32Array(w * h * 3);
  const sd = img.d;
  const axis = (n: number, sn: number) => {
    const i0 = new Int32Array(n);
    const i1 = new Int32Array(n);
    const t = new Float32Array(n);
    const sc = sn / n;
    for (let i = 0; i < n; i++) {
      const f = Math.min(sn - 1, Math.max(0, (i + 0.5) * sc - 0.5));
      i0[i] = Math.floor(f);
      i1[i] = Math.min(sn - 1, i0[i] + 1);
      t[i] = f - i0[i];
    }
    return { i0, i1, t };
  };
  const X = axis(w, img.w);
  const Y = axis(h, img.h);
  const ss = img.w * 3;
  for (let y = 0; y < h; y++) {
    const r0 = Y.i0[y] * ss, r1 = Y.i1[y] * ss, ty = Y.t[y];
    let o = y * w * 3;
    for (let x = 0; x < w; x++) {
      const c0 = X.i0[x] * 3, c1 = X.i1[x] * 3, tx = X.t[x];
      for (let c = 0; c < 3; c++) {
        const a = sd[r0 + c0 + c], b = sd[r0 + c1 + c];
        const e = sd[r1 + c0 + c], f = sd[r1 + c1 + c];
        const top = a + (b - a) * tx;
        d[o++] = top + (e + (f - e) * tx - top) * ty;
      }
    }
  }
  return { w, h, d };
}

export function gaussF(img: FImage, sigma: number): FImage {
  if (sigma < 0.3) return { w: img.w, h: img.h, d: img.d.slice() };
  // Blurs this wide have no fine detail left, so a smaller copy loses nothing visible.
  const f = Math.floor(sigma / 1.6);
  if (f >= 2) return up(blurSame(down(img, f), sigma / f), img.w, img.h);
  return blurSame(img, sigma);
}
