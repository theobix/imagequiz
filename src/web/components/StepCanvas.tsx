import { useEffect, useRef, useState } from 'react';
import type { FilterId } from '../../shared/filters';
import { loadSource, renderStep, Source } from '../filters/engine';

/** Decoded sources, shared by every canvas on the page (small LRU). */
const cache = new Map<string, Promise<Source>>();
const MAX_CACHED = 12;

export function getSource(url: string, maxW: number, maxH: number): Promise<Source> {
  const key = `${url}@${maxW}x${maxH}`;
  let p = cache.get(key);
  if (p) {
    cache.delete(key);
    cache.set(key, p); // mark as recently used
    return p;
  }
  p = loadSource(url, maxW, maxH);
  p.catch(() => cache.delete(key));
  cache.set(key, p);
  while (cache.size > MAX_CACHED) {
    const oldest = cache.keys().next().value!;
    // Free the big full-resolution copy; the source still works without it.
    void cache.get(oldest)!.then((s) => {
      s.original?.close();
      s.original = null;
    }, () => {});
    cache.delete(oldest);
  }
  return p;
}

export interface StepProps {
  url: string;
  filter: FilterId;
  seed: number;
  step: number;
  steps: number;
  cover: [string, string, string];
  /** Zoom focus / swirl centre (0–1), automatic when missing. */
  focus?: [number, number] | null;
  /** Zoom: share of the image the first step shows. */
  zoomStart?: number | null;
  /** Max decode size: small for thumbnails, full HD for the projector. */
  maxW?: number;
  maxH?: number;
  className?: string;
  style?: React.CSSProperties;
}

/** A canvas showing one filter step of an image. */
export function StepCanvas({ url, filter, seed, step, steps, cover, focus, zoomStart, maxW = 1920, maxH = 1080, className, style, onClick, onReady }: StepProps & {
  onClick?: (e: React.MouseEvent<HTMLCanvasElement>) => void;
  /** Called each time a step has been drawn (the first call means the photo is showing). */
  onReady?: () => void;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [src, setSrc] = useState<Source | null>(null);
  const [error, setError] = useState(false);
  const readyRef = useRef(onReady);
  readyRef.current = onReady;

  useEffect(() => {
    let alive = true;
    setError(false);
    getSource(url, maxW, maxH).then(
      (s) => alive && setSrc(s),
      () => alive && setError(true),
    );
    return () => {
      alive = false;
    };
  }, [url, maxW, maxH]);

  useEffect(() => {
    if (!src || !ref.current) return;
    renderStep(src, { filter, seed, step, steps, cover, focus, zoomStart }, ref.current);
    readyRef.current?.();
  }, [src, filter, seed, step, steps, cover[0], cover[1], cover[2], focus?.[0], focus?.[1], zoomStart]);

  if (error) return <div className={className} style={{ ...style, display: 'grid', placeItems: 'center', color: '#f88' }}>Mangler bilde</div>;
  return <canvas ref={ref} className={className} style={style} onClick={onClick} />;
}
