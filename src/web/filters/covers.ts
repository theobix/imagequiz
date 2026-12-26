import type { FilterId } from '../../shared/filters';
import { Source, cached, ctx2d, detailMap, growth, makeCanvas, mulberry32, revealCounts, shuffled } from './engine';

type Pt = [number, number];
interface Cell {
  /** Convex polygon (screen coordinates). */
  poly?: Pt[];
  disc?: { x: number; y: number; r: number };
  /** 0 = cover A, 1 = cover B */
  shade: 0 | 1;
}
interface Layout {
  /** Cells in reveal order: the first c_k are gone at step k. */
  order: Cell[];
  /** Discs only: the stacking order (bottom first). */
  stack?: Cell[];
}

/** Sutherland–Hodgman clip of a polygon to the half-plane nx*x + ny*y <= c. */
function clip(poly: Pt[], nx: number, ny: number, c: number): Pt[] {
  const out: Pt[] = [];
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i];
    const q = poly[(i + 1) % poly.length];
    const dp = nx * p[0] + ny * p[1] - c;
    const dq = nx * q[0] + ny * q[1] - c;
    if (dp <= 0) out.push(p);
    if ((dp <= 0) !== (dq <= 0)) {
      const t = dp / (dp - dq);
      out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]);
    }
  }
  return out;
}

function area(poly: Pt[]): number {
  let a = 0;
  for (let i = 0; i < poly.length; i++) {
    const [x0, y0] = poly[i];
    const [x1, y1] = poly[(i + 1) % poly.length];
    a += x0 * y1 - x1 * y0;
  }
  return a / 2;
}

function centroid(poly: Pt[]): Pt {
  let cx = 0, cy = 0, a = 0;
  for (let i = 0; i < poly.length; i++) {
    const [x0, y0] = poly[i];
    const [x1, y1] = poly[(i + 1) % poly.length];
    const f = x0 * y1 - x1 * y0;
    a += f;
    cx += (x0 + x1) * f;
    cy += (y0 + y1) * f;
  }
  if (Math.abs(a) < 1e-9) return poly[0];
  return [cx / (3 * a), cy / (3 * a)];
}

/** Voronoi cells of `sites`, clipped to the image (half-plane clipping). */
function voronoi(sites: Pt[], w: number, h: number): Pt[][] {
  return sites.map(([ax, ay], i) => {
    let poly: Pt[] = [[0, 0], [w, 0], [w, h], [0, h]];
    for (let k = 0; k < sites.length && poly.length; k++) {
      if (k === i) continue;
      const [bx, by] = sites[k];
      // Keep the half-plane closer to site i than to site k.
      poly = clip(poly, bx - ax, by - ay, (bx * bx + by * by - ax * ax - ay * ay) / 2);
    }
    return poly;
  });
}

function hexLattice(w: number, h: number, s: number, pad: number): Pt[] {
  const pts: Pt[] = [];
  const rowH = 0.866 * s;
  for (let j = 0, y = 0; y <= h + pad; j++, y += rowH) {
    for (let x = j % 2 ? s / 2 : 0; x <= w + pad; x += s) pts.push([x, y]);
  }
  return pts;
}

/** Mean detail inside each cell (on the ~300 px detail map). */
function cellDetail(src: Source, cells: Cell[]): number[] {
  const m = detailMap(src);
  const sc = m.scale;
  return cells.map((cell) => {
    let sum = 0;
    let n = 0;
    if (cell.disc) {
      const { x, y, r } = cell.disc;
      const cx = x * sc, cy = y * sc, rr = r * sc;
      for (let py = Math.max(0, Math.floor(cy - rr)); py < Math.min(m.h, Math.ceil(cy + rr)); py++) {
        for (let px = Math.max(0, Math.floor(cx - rr)); px < Math.min(m.w, Math.ceil(cx + rr)); px++) {
          if ((px + 0.5 - cx) ** 2 + (py + 0.5 - cy) ** 2 <= rr * rr) {
            sum += m.d[py * m.w + px];
            n++;
          }
        }
      }
    } else if (cell.poly) {
      const poly = cell.poly.map(([x, y]) => [x * sc, y * sc] as Pt);
      const xs = poly.map((p) => p[0]);
      const ys = poly.map((p) => p[1]);
      for (let py = Math.max(0, Math.floor(Math.min(...ys))); py < Math.min(m.h, Math.ceil(Math.max(...ys))); py++) {
        for (let px = Math.max(0, Math.floor(Math.min(...xs))); px < Math.min(m.w, Math.ceil(Math.max(...xs))); px++) {
          const qx = px + 0.5, qy = py + 0.5;
          let pos = false, neg = false;
          for (let i = 0; i < poly.length; i++) {
            const [x0, y0] = poly[i];
            const [x1, y1] = poly[(i + 1) % poly.length];
            const cr = (x1 - x0) * (qy - y0) - (y1 - y0) * (qx - x0);
            if (cr > 0) pos = true;
            else if (cr < 0) neg = true;
          }
          if (!(pos && neg)) {
            sum += m.d[py * m.w + px];
            n++;
          }
        }
      }
      if (!n) {
        const [cx, cy] = centroid(poly);
        const i = Math.min(m.h - 1, Math.max(0, Math.floor(cy))) * m.w + Math.min(m.w - 1, Math.max(0, Math.floor(cx)));
        return m.d[i] ?? 0;
      }
    }
    return n ? sum / n : 0;
  });
}

/** Dull areas first, detailed areas (faces) last: sort by rand + 0.55·detailRank/n. */
function revealOrder(src: Source, cells: Cell[], rand: () => number): Cell[] {
  const n = cells.length;
  const detail = cellDetail(src, cells);
  const rank = new Array<number>(n);
  detail
    .map((d, i) => [d, i] as const)
    .sort((a, b) => a[0] - b[0])
    .forEach(([, i], r) => (rank[i] = r));
  const key = cells.map((_, i) => rand() + (0.55 * rank[i]) / n);
  return cells.map((c, i) => [c, key[i]] as const).sort((a, b) => a[1] - b[1]).map(([c]) => c);
}

function layout(src: Source, filter: FilterId, seed: number): Layout {
  return cached(src, `cells:${filter}:${seed}`, () => {
    const { width: W, height: H } = src;
    const S = Math.min(W, H);
    const rand = mulberry32(seed ^ 0xc0ffee);
    const cells: Cell[] = [];
    const polys = (list: Pt[][], shade: (i: number) => 0 | 1) =>
      list.forEach((poly, i) => {
        if (poly.length >= 3 && Math.abs(area(poly)) > 1) cells.push({ poly, shade: shade(i) });
      });

    if (filter === 'squares') {
      const cell = S / 7;
      const cols = Math.max(1, Math.round(W / cell));
      const rows = Math.max(1, Math.round(H / cell));
      const cw = W / cols, ch = H / rows;
      for (let j = 0; j < rows; j++)
        for (let i = 0; i < cols; i++) {
          const x0 = i * cw, y0 = j * ch, x1 = x0 + cw, y1 = y0 + ch;
          cells.push({ poly: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]], shade: ((i + j) % 2) as 0 | 1 });
        }
    } else if (filter === 'triangles') {
      const cell = S / 5;
      const cols = Math.max(1, Math.round(W / cell));
      const rows = Math.max(1, Math.round(H / cell));
      const cw = W / cols, ch = H / rows;
      for (let j = 0; j < rows; j++)
        for (let i = 0; i < cols; i++) {
          const x0 = i * cw, y0 = j * ch, x1 = x0 + cw, y1 = y0 + ch;
          const tl: Pt = [x0, y0], tr: Pt = [x1, y0], br: Pt = [x1, y1], bl: Pt = [x0, y1];
          if ((i + j) % 2 === 0) {
            cells.push({ poly: [tl, tr, br], shade: 0 }, { poly: [tl, br, bl], shade: 1 });
          } else {
            cells.push({ poly: [tl, tr, bl], shade: 0 }, { poly: [tr, br, bl], shade: 1 });
          }
        }
    } else if (filter === 'hexagons') {
      const s = S / 6.5;
      polys(voronoi(hexLattice(W, H, s, s), W, H), () => (rand() < 0.5 ? 0 : 1));
    } else if (filter === 'shards') {
      const n = Math.floor(55 * Math.max(1, (0.8 * Math.max(W, H)) / S));
      let sites: Pt[] = Array.from({ length: n }, () => [rand() * W, rand() * H] as Pt);
      // Two Lloyd iterations even the shards out.
      for (let it = 0; it < 2; it++) sites = voronoi(sites, W, H).map((p, i) => (p.length >= 3 ? centroid(p) : sites[i]));
      polys(voronoi(sites, W, H), () => (rand() < 0.5 ? 0 : 1));
    } else if (filter === 'diamonds') {
      const nx = Math.max(1, Math.round((5 * W) / S));
      const ny = Math.max(1, Math.round((5 * H) / S));
      const ax = nx / W, ay = ny / H;
      for (let i = 0; i < nx + ny; i++)
        for (let j = -ny; j < nx; j++) {
          let poly: Pt[] = [[0, 0], [W, 0], [W, H], [0, H]];
          poly = clip(poly, -ax, -ay, -i); // p >= i
          poly = clip(poly, ax, ay, i + 1); // p <= i+1
          poly = clip(poly, -ax, ay, -j); // q >= j
          poly = clip(poly, ax, -ay, j + 1); // q <= j+1
          if (poly.length >= 3 && Math.abs(area(poly)) > 1) cells.push({ poly, shade: ((((i + j) % 2) + 2) % 2) as 0 | 1 });
        }
    } else if (filter === 'circles') {
      const s = S / 6;
      for (const [x, y] of hexLattice(W, H, s, s)) {
        cells.push({ disc: { x, y, r: 0.66 * s }, shade: rand() < 0.5 ? 0 : 1 });
      }
      const stack = shuffled(cells, rand);
      return { order: revealOrder(src, cells, rand), stack };
    }
    return { order: revealOrder(src, cells, rand) };
  });
}

function path(g: CanvasRenderingContext2D, cell: Cell) {
  g.beginPath();
  if (cell.disc) {
    g.arc(cell.disc.x, cell.disc.y, cell.disc.r, 0, Math.PI * 2);
  } else if (cell.poly) {
    cell.poly.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
    g.closePath();
  }
}

/** Outline widths were ~2 px on 2347×1260 frames; scale them for smaller canvases. */
const px = (src: Source, v: number) => Math.max(0.5, (v * Math.max(src.width, src.height)) / 2347);

/** A. Cover shapes that disappear (squares, triangles, hexagons, shards, diamonds, discs). */
export function renderCovers(
  src: Source,
  g: CanvasRenderingContext2D,
  filter: FilterId,
  step: number,
  steps: number,
  seed: number,
  cover: [string, string, string],
) {
  g.drawImage(src.canvas, 0, 0);
  const lay = layout(src, filter, seed);
  const n = lay.order.length;
  const gone = new Set(lay.order.slice(0, revealCounts(n, steps)[step] ?? n));

  if (lay.stack) {
    // Overlapping discs: redraw the ones left, in stacking order.
    g.lineWidth = px(src, 3);
    g.strokeStyle = cover[2];
    for (const cell of lay.stack) {
      if (gone.has(cell)) continue;
      path(g, cell);
      g.fillStyle = cover[cell.shade];
      g.fill();
      g.stroke();
    }
    return;
  }

  const edge = px(src, 2);
  for (const cell of lay.order) {
    if (gone.has(cell)) continue;
    path(g, cell);
    g.fillStyle = cover[cell.shade];
    g.fill();
    // Same-colour hairline hides antialiasing seams between neighbours.
    g.strokeStyle = cover[cell.shade];
    g.lineWidth = 1;
    g.stroke();
    // Outline about 2 px in from each edge (clip to the cell, stroke twice as wide).
    g.save();
    g.clip();
    g.strokeStyle = cover[2];
    g.lineWidth = edge * 2;
    g.stroke();
    g.restore();
  }
}

function hexRgb(hex: string): [number, number, number] {
  const m = hex.replace('#', '');
  const v = m.length === 3 ? m.split('').map((c) => c + c).join('') : m;
  return [parseInt(v.slice(0, 2), 16), parseInt(v.slice(2, 4), 16), parseInt(v.slice(4, 6), 16)];
}

/**
 * 15. Growing spotlights: 4 random centres in the middle 80 %, > 0.38S apart. The radius
 * is the F_k quantile of the distance to the nearest centre, so the visible area follows
 * the growth curve. Outside: cover B × 0.75.
 */
export function renderSpotlights(src: Source, g: CanvasRenderingContext2D, k: number, seed: number, cover: [string, string, string]) {
  const { width: W, height: H } = src;
  const S = Math.min(W, H);
  const lay = cached(src, `spots:${seed}`, () => {
    const rand = mulberry32(seed ^ 0x5b07);
    let minD = 0.38 * S;
    let centres: Pt[] = [];
    for (let tries = 0; centres.length < 4; tries++) {
      if (tries > 0 && tries % 500 === 0) {
        centres = [];
        minD *= 0.9; // couldn't fit them: relax the distance a little
      }
      const p: Pt = [W * (0.1 + 0.8 * rand()), H * (0.1 + 0.8 * rand())];
      if (centres.every(([x, y]) => Math.hypot(x - p[0], y - p[1]) > minD)) centres.push(p);
    }
    // Distance-to-nearest-centre distribution (on a coarse grid).
    const gw = 200, gh = Math.max(1, Math.round((200 * H) / W));
    const d: number[] = [];
    for (let j = 0; j < gh; j++)
      for (let i = 0; i < gw; i++) {
        const x = ((i + 0.5) * W) / gw, y = ((j + 0.5) * H) / gh;
        d.push(Math.min(...centres.map(([cx, cy]) => Math.hypot(cx - x, cy - y))));
      }
    d.sort((a, b) => a - b);
    return { centres, d };
  });
  g.drawImage(src.canvas, 0, 0);
  const F = growth(k);
  const R = F <= 0 ? 0 : lay.d[Math.min(lay.d.length - 1, Math.floor(F * lay.d.length))];
  const overlay = makeCanvas(W, H);
  const og = ctx2d(overlay);
  const [r, gg, b] = hexRgb(cover[1]).map((v) => Math.round(v * 0.75));
  og.fillStyle = `rgb(${r},${gg},${b})`;
  og.fillRect(0, 0, W, H);
  if (R > 0) {
    const soft = px(src, 3);
    og.globalCompositeOperation = 'destination-out';
    for (const [cx, cy] of lay.centres) {
      const inner = Math.max(0, R - soft / 2);
      const outer = R + soft / 2;
      const grad = og.createRadialGradient(cx, cy, inner, cx, cy, outer);
      grad.addColorStop(0, 'rgba(0,0,0,1)');
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      og.fillStyle = grad;
      og.beginPath();
      og.arc(cx, cy, outer, 0, Math.PI * 2);
      og.fill();
      og.fillStyle = '#000';
      og.beginPath();
      og.arc(cx, cy, inner, 0, Math.PI * 2);
      og.fill();
    }
  }
  g.drawImage(overlay, 0, 0);
}

/** 16. Vertical blinds: round(11W/S) slats, each opening from its centre to 0.92·(1.5^k − 1)/(1.5^10 − 1). */
export function renderBlinds(src: Source, g: CanvasRenderingContext2D, k: number, cover: [string, string, string]) {
  const { width: W, height: H } = src;
  const count = Math.max(1, Math.round((11 * W) / Math.min(W, H)));
  const sw = W / count;
  const open = 0.92 * growth(k, 1.5);
  const side = (sw * (1 - open)) / 2;
  g.drawImage(src.canvas, 0, 0);
  for (let i = 0; i < count; i++) {
    g.fillStyle = cover[i % 2];
    const x = i * sw;
    // Overlap by half a pixel so no hairline shows between neighbouring slats.
    g.fillRect(x - 0.25, 0, side + 0.5, H);
    g.fillRect(x + sw - side - 0.25, 0, side + 0.5, H);
  }
}
