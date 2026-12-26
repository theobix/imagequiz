import { Source, cached, ctx2d, detailMap, gaussian, makeCanvas, readPixels } from './engine';

/**
 * 13. Unwinding swirl. d ∈ [−1, 1] from the centre, ρ = |d|, w = clip(1 − ρ/1.42),
 * A_k = 26·(1/26)^((k/9)^1.35) radians. Each output pixel samples the source at d
 * rotated by A_k·w (bilinear, mirrored edges), after a σ = A_k/9 px pre-blur.
 */
export function renderSwirl(src: Source, g: CanvasRenderingContext2D, k: number, center: [number, number] | null = null) {
  const { width: W, height: H } = src;
  const A = 26 * Math.pow(1 / 26, Math.pow(k / 9, 1.35));
  const sigma = A / 9;
  const inp = sigma > 0.4 ? readPixels(gaussian(src.canvas, sigma)).data : src.pixels().data;
  const out = g.createImageData(W, H);
  const o = out.data;
  const hw = W / 2;
  const hh = H / 2;
  // Centre of the swirl (the middle unless tuned by hand); the falloff keeps the half-size scale.
  const cx = (center?.[0] ?? 0.5) * W;
  const cy = (center?.[1] ?? 0.5) * H;
  const mirror = (v: number, n: number) => {
    const p = 2 * (n - 1);
    if (p <= 0) return 0;
    v = Math.abs(v) % p;
    return v > n - 1 ? p - v : v;
  };
  for (let y = 0; y < H; y++) {
    const dy = (y + 0.5 - cy) / hh;
    for (let x = 0; x < W; x++) {
      const dx = (x + 0.5 - cx) / hw;
      const rho = Math.sqrt(dx * dx + dy * dy);
      const w = Math.min(1, Math.max(0, 1 - rho / 1.42));
      const a = A * w;
      const c = Math.cos(a);
      const s = Math.sin(a);
      const sx = mirror((dx * c - dy * s) * hw + cx - 0.5, W);
      const sy = mirror((dx * s + dy * c) * hh + cy - 0.5, H);
      const x0 = Math.min(W - 2, Math.floor(sx));
      const y0 = Math.min(H - 2, Math.floor(sy));
      const tx = sx - x0;
      const ty = sy - y0;
      const i00 = (y0 * W + x0) * 4;
      const i01 = i00 + 4;
      const i10 = i00 + W * 4;
      const i11 = i10 + 4;
      const di = (y * W + x) * 4;
      for (let ch = 0; ch < 3; ch++) {
        const top = inp[i00 + ch] + (inp[i01 + ch] - inp[i00 + ch]) * tx;
        const bot = inp[i10 + ch] + (inp[i11 + ch] - inp[i10 + ch]) * tx;
        o[di + ch] = top + (bot - top) * ty;
      }
      o[di + 3] = 255;
    }
  }
  g.putImageData(out, 0, 0);
}

/** Automatic zoom focus: the most detailed area near the centre (0–1 coordinates). */
export function autoFocus(src: Source): [number, number] {
  return cached(src, 'zoomFocus', () => {
    const m = detailMap(src);
    const c = makeCanvas(m.w, m.h);
    const cg = ctx2d(c);
    const id = cg.createImageData(m.w, m.h);
    let max = 1;
    for (let i = 0; i < m.d.length; i++) max = Math.max(max, m.d[i]);
    for (let i = 0; i < m.d.length; i++) {
      const v = (m.d[i] / max) * 255;
      id.data[i * 4] = id.data[i * 4 + 1] = id.data[i * 4 + 2] = v;
      id.data[i * 4 + 3] = 255;
    }
    cg.putImageData(id, 0, 0);
    const smooth = readPixels(gaussian(c, m.h * 0.04)).data;
    let best = -1;
    let bx = 0.5;
    let by = 0.5;
    for (let y = 0; y < m.h; y++) {
      const fy = y / m.h;
      if (fy < 0.2 || fy > 0.8) continue;
      for (let x = 0; x < m.w; x++) {
        const fx = x / m.w;
        if (fx < 0.2 || fx > 0.8) continue;
        const d2 = (fx - 0.5) ** 2 + (fy - 0.5) ** 2;
        const v = smooth[(y * m.w + x) * 4] * Math.exp(-d2 / (2 * 0.22 * 0.22));
        if (v > best) {
          best = v;
          bx = fx;
          by = fy;
        }
      }
    }
    return [bx, by] as [number, number];
  });
}

/**
 * 14. Zoom out from a detail: crop scale z_k = 0.045·(0.74/0.045)^((k/9)^1.15),
 * left = p_x·W(1 − z), top = p_y·H(1 − z), cropped from the sharpest copy we have.
 */
export function renderZoom(src: Source, g: CanvasRenderingContext2D, k: number, focus: [number, number] | null, zoomStart: number | null = null) {
  const { width: W, height: H } = src;
  // z = share of the image shown: from zoomStart (default 4.5 %) out to 74 % on the last filtered step.
  const z0 = Math.min(0.6, Math.max(0.01, zoomStart ?? 0.045));
  const z = z0 * Math.pow(0.74 / z0, Math.pow(k / 9, 1.15));
  const [px, py] = focus ?? autoFocus(src);
  const img: CanvasImageSource = src.original ?? src.canvas;
  const OW = src.original?.width ?? W;
  const OH = src.original?.height ?? H;
  const sw = z * OW;
  const sh = z * OH;
  const left = px * OW * (1 - z);
  const top = py * OH * (1 - z);
  g.imageSmoothingQuality = 'high';
  g.drawImage(img, left, top, sw, sh, 0, 0, W, H);
}
