// Hidden page in the PC app that runs the head + hair cutout for phones, so the phones
// never have to download the model. main.ts calls window.segmentDataUrl() on it.
import { segmentHead, warmUp, type FacePoints } from '../editor/segment';

export interface RemoteMask {
  /** PNG data URL; same size as the image that was sent (alpha = keep). */
  mask: string;
  box: { top: number; bottom: number; cx: number };
  face?: FacePoints | null;
}

declare global {
  interface Window {
    segmentDataUrl(dataUrl: string): Promise<RemoteMask | null>;
  }
}

window.segmentDataUrl = async (dataUrl: string) => {
  const blob = await (await fetch(dataUrl)).blob();
  const bmp = await createImageBitmap(blob);
  try {
    const m = await segmentHead(bmp);
    if (!m) return null;
    return { mask: m.mask.toDataURL('image/png'), box: m.box, face: m.face ?? null };
  } finally {
    bmp.close();
  }
};

warmUp();
