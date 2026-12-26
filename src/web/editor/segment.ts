// Automatic head + hair cutout for the face editor, with MediaPipe's
// selfie_multiclass model (offline: wasm in /mediapipe, model in /models).
//
// Classes: 0 background, 1 hair, 2 body skin, 3 face skin, 4 clothes, 5 other (accessories).
// We keep hair + face skin, plus ears (body skin) and glasses/headphones (other) only
// at the height of the head, so the neck, shoulders and clothes are cut away.

import { FaceLandmarker, FilesetResolver, ImageSegmenter } from '@mediapipe/tasks-vision';

type Pt = { x: number; y: number };
/** Eye centres (pupils) and the bottom of the chin, in source pixels. */
export interface FacePoints {
  leftEye: Pt;
  rightEye: Pt;
  chin: Pt;
}

export interface HeadMask {
  /** Alpha mask with the same size as the source image (opaque = keep). */
  mask: HTMLCanvasElement;
  /** Bounding box of the kept area in source pixels. */
  box: { top: number; bottom: number; cx: number };
  /** Where the eyes and chin are, when the face could be found (used to line it up automatically). */
  face?: FacePoints | null;
}

const MODEL = '/models/selfie_multiclass_256x256.tflite';
let segmenter: Promise<ImageSegmenter | null> | null = null;

function getSegmenter(): Promise<ImageSegmenter | null> {
  segmenter ??= (async () => {
    try {
      const ok = await fetch(MODEL, { method: 'HEAD' }).then((r) => r.ok, () => false);
      if (!ok) return null;
      const fileset = await FilesetResolver.forVisionTasks('/mediapipe');
      return await ImageSegmenter.createFromOptions(fileset, {
        baseOptions: { modelAssetPath: MODEL, delegate: 'CPU' },
        runningMode: 'IMAGE',
        outputCategoryMask: false,
        outputConfidenceMasks: true,
      });
    } catch (e) {
      console.warn('Kunne ikke starte AI-utklipp', e);
      return null;
    }
  })();
  return segmenter;
}

export async function segmenterAvailable(): Promise<boolean> {
  return (await getSegmenter()) !== null;
}

const LANDMARKS = '/models/face_landmarker.task';
let landmarker: Promise<FaceLandmarker | null> | null = null;

function getLandmarker(): Promise<FaceLandmarker | null> {
  landmarker ??= (async () => {
    try {
      const ok = await fetch(LANDMARKS, { method: 'HEAD' }).then((r) => r.ok, () => false);
      if (!ok) return null;
      const fileset = await FilesetResolver.forVisionTasks('/mediapipe');
      return await FaceLandmarker.createFromOptions(fileset, {
        baseOptions: { modelAssetPath: LANDMARKS, delegate: 'CPU' },
        runningMode: 'IMAGE',
        numFaces: 1,
      });
    } catch (e) {
      console.warn('Kunne ikke starte ansiktspunkter', e);
      return null;
    }
  })();
  return landmarker;
}

/** Finds the eyes and chin (MediaPipe face mesh: 468/473 = pupils, 152 = chin). */
export async function findFacePoints(img: CanvasImageSource & { width: number; height: number }): Promise<FacePoints | null> {
  const lm = await getLandmarker();
  if (!lm) return null;
  try {
    const res = lm.detect(img as HTMLCanvasElement);
    const pts = res.faceLandmarks?.[0];
    if (!pts || pts.length < 474) return null;
    const at = (i: number) => ({ x: pts[i].x * img.width, y: pts[i].y * img.height });
    const a = at(468);
    const b = at(473);
    // "left" = left in the picture.
    const [leftEye, rightEye] = a.x <= b.x ? [a, b] : [b, a];
    return { leftEye, rightEye, chin: at(152) };
  } catch (e) {
    console.warn('Ansiktspunkter feilet', e);
    return null;
  }
}

export async function segmentHead(img: ImageBitmap): Promise<HeadMask | null> {
  const seg = await getSegmenter();
  if (!seg) return null;
  // Work on a copy of at most 1024 px; the mask is scaled back up afterwards.
  const k = Math.min(1, 1024 / Math.max(img.width, img.height));
  const w = Math.max(1, Math.round(img.width * k));
  const h = Math.max(1, Math.round(img.height * k));
  const small = document.createElement('canvas');
  small.width = w;
  small.height = h;
  small.getContext('2d')!.drawImage(img, 0, 0, w, h);

  const pts = await findFacePoints(small);
  const up = (p: Pt) => ({ x: p.x / k, y: p.y / k });
  const facePts = pts && { leftEye: up(pts.leftEye), rightEye: up(pts.rightEye), chin: up(pts.chin) };
  const res = seg.segment(small);
  try {
    const masks = res.confidenceMasks;
    if (!masks || masks.length < 6) return null;
    const mw = masks[0].width;
    const mh = masks[0].height;
    const [, hair, body, face, , other] = masks.map((m) => m.getAsFloat32Array());
    const n = mw * mh;

    // Head = hair or face, as one connected blob: flood fill from the most confident face pixel.
    let seed = -1;
    let best = 0.5;
    for (let i = 0; i < n; i++) {
      if (face[i] > best) {
        best = face[i];
        seed = i;
      }
    }
    if (seed < 0) return null;
    const head = new Uint8Array(n);
    const isHead = (i: number) => hair[i] + face[i] > 0.5;
    const stack = [seed];
    head[seed] = 1;
    while (stack.length) {
      const i = stack.pop()!;
      const x = i % mw;
      const y = (i / mw) | 0;
      const nb = [x > 0 ? i - 1 : -1, x < mw - 1 ? i + 1 : -1, y > 0 ? i - mw : -1, y < mh - 1 ? i + mw : -1];
      for (const j of nb) {
        if (j >= 0 && !head[j] && isHead(j)) {
          head[j] = 1;
          stack.push(j);
        }
      }
    }

    // Extent of the head; the chin is the lowest face-skin row inside it.
    let top = mh, chin = 0, left = mw, right = 0;
    for (let i = 0; i < n; i++) {
      if (!head[i]) continue;
      const x = i % mw;
      const y = (i / mw) | 0;
      top = Math.min(top, y);
      left = Math.min(left, x);
      right = Math.max(right, x);
      if (face[i] > 0.5) chin = Math.max(chin, y);
    }
    if (chin - top < 8) return null;
    const padX = (right - left) * 0.15;

    // Soft alpha: hair + face near the head; ears/accessories only above the chin.
    const out = document.createElement('canvas');
    out.width = mw;
    out.height = mh;
    const og = out.getContext('2d')!;
    const id = og.createImageData(mw, mh);
    let kTop = mh, kBottom = 0, sumX = 0, cnt = 0;
    for (let y = Math.max(0, top - 4); y <= Math.min(mh - 1, chin + 5); y++) {
      for (let x = Math.max(0, Math.floor(left - padX)); x <= Math.min(mw - 1, Math.ceil(right + padX)); x++) {
        const i = y * mw + x;
        let a = hair[i] + face[i];
        if (y <= chin) a += body[i] + other[i];
        // Fade out just below the chin, so the jaw stays soft but the neck goes.
        if (y > chin - 2) a *= Math.max(0, 1 - (y - (chin - 2)) / 5);
        // Hair/face that isn't part of the flood-filled head (someone else, a hand) is dropped.
        if (!head[i] && hair[i] + face[i] > 0.5) a = 0;
        const v = Math.min(1, Math.max(0, (a - 0.25) / 0.5));
        id.data[i * 4 + 3] = v * 255;
        if (v > 0.5) {
          kTop = Math.min(kTop, y);
          kBottom = Math.max(kBottom, y);
          sumX += x;
          cnt++;
        }
      }
    }
    // Fill holes: anything fully enclosed by the head (eyes behind glasses, glints, teeth)
    // is kept. Flood the "outside" from the edges; whatever it can't reach is inside.
    const solid = (i: number) => id.data[i * 4 + 3] > 127;
    const outside = new Uint8Array(n);
    const queue: number[] = [];
    const seedOut = (i: number) => {
      if (!outside[i] && !solid(i)) {
        outside[i] = 1;
        queue.push(i);
      }
    };
    for (let x = 0; x < mw; x++) {
      seedOut(x);
      seedOut((mh - 1) * mw + x);
    }
    for (let y = 0; y < mh; y++) {
      seedOut(y * mw);
      seedOut(y * mw + mw - 1);
    }
    while (queue.length) {
      const i = queue.pop()!;
      const x = i % mw;
      if (x > 0) seedOut(i - 1);
      if (x < mw - 1) seedOut(i + 1);
      if (i >= mw) seedOut(i - mw);
      if (i < n - mw) seedOut(i + mw);
    }
    for (let i = 0; i < n; i++) if (!outside[i]) id.data[i * 4 + 3] = 255;
    og.putImageData(id, 0, 0);

    // Back to source size.
    const mask = document.createElement('canvas');
    mask.width = img.width;
    mask.height = img.height;
    const mg = mask.getContext('2d')!;
    mg.imageSmoothingQuality = 'high';
    mg.drawImage(out, 0, 0, img.width, img.height);
    const sy = img.height / mh;
    const sx = img.width / mw;
    return { mask, box: { top: kTop * sy, bottom: kBottom * sy, cx: (cnt ? sumX / cnt : mw / 2) * sx }, face: facePts };
  } finally {
    res.close();
  }
}

/** Load both models ahead of time, so the first photo doesn't wait for them. */
export function warmUp(): void {
  void getSegmenter();
  void getLandmarker();
}
