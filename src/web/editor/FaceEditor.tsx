import { Camera, FolderOpen, Video } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { Character } from '../../shared/game';
import { Avatar, FACE_GUIDES } from '../components/Avatar';
import type { HeadMask } from './segment';
import { LiveCamera, liveCameraAvailable } from './LiveCamera';
import { decodePhoto } from './photo';
import { needsRemoteCamera, openRemoteCamera } from './remoteCamera';
import { useT } from '../lib/i18n';

/** Finds head + hair in a photo. Null = no head found / not available (a soft rounded edge is used). */
export type Segment = (img: ImageBitmap) => Promise<HeadMask | null>;

/** Runs the model in this browser (the PC app). Loaded on demand, so phones never fetch it. */
export const localSegment: Segment = async (img) => {
  const m = await import('./segment');
  return (await m.segmenterAvailable()) ? m.segmentHead(img) : null;
};

const OUT = 512; // exported face size (square)
const VIEW = 380; // editor canvas resolution (shown smaller on phones)

/** 'ai': head + hair cutout. 'soft': fallback when no face was found (soft rounded edge, no choice shown). */
type Mask = 'ai' | 'soft';
interface Xf { x: number; y: number; scale: number; rot: number } // centre of the image in output px

/**
 * Upload or camera → AI cutout (head + hair) → drag/zoom to fit the guides → 512 px PNG.
 * Used by the console (webcam) and by phones (the phone's own camera via the file picker).
 */
export function FaceEditor({
  character,
  saveFace,
  onSave,
  onCancel,
  mobile = false,
  segment = localSegment,
  initialCamera = false,
  initialPhoto = null,
}: {
  character: Omit<Character, 'id'>;
  /** Stores the PNG and returns its path in the game folder (null on failure). */
  saveFace: (pngDataUrl: string) => Promise<string | null>;
  onSave: (rel: string) => void;
  onCancel: () => void;
  mobile?: boolean;
  /** How to cut out the head (phones ask the PC). */
  segment?: Segment;
  /** Open straight on the camera (phones, when the live camera works). */
  initialCamera?: boolean;
  /** Start with this photo (taken in the HTTPS camera tab before the editor opened). */
  initialPhoto?: Blob | null;
}) {
  const [src, setSrc] = useState<ImageBitmap | null>(null);
  const [aiMask, setAiMask] = useState<HTMLCanvasElement | null>(null);
  const [mask, setMask] = useState<Mask>('soft');
  /** The cutout is running (on phones: a request to the PC); phones show a loading screen. */
  const [cutting, setCutting] = useState(false);
  /** Eyes and chin were lined up automatically. */
  const [aligned, setAligned] = useState(false);
  const [status, setStatus] = useState('');
  const t = useT();
  const [xf, setXf] = useState<Xf>({ x: OUT / 2, y: OUT / 2, scale: 1, rot: 0 });
  const live = mobile && liveCameraAvailable();
  const [camera, setCamera] = useState(initialCamera && live);
  const [preview, setPreview] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const view = useRef<HTMLCanvasElement>(null);
  /** Active pointers (one = drag, two = pinch zoom). */
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef<{ xf: Xf; cx: number; cy: number; dist: number; angle: number } | null>(null);

  const load = async (bmp: ImageBitmap) => {
    setSrc(bmp);
    setAiMask(null);
    setAligned(false);
    // Default fit: image height ≈ 1.3 × the output, centred.
    const scale = (OUT * 1.3) / bmp.height;
    setXf({ x: OUT / 2, y: OUT / 2, scale, rot: 0 });
    setStatus(t.face.finding);
    setCutting(true);
    try {
      const m = await segment(bmp);
      if (m) {
        setAiMask(m.mask);
        setMask('ai');
        const f = m.face;
        const { top, bottom, cx } = m.box;
        const h = bottom - top;
        if (f) {
          // Line up from the face points: eyes level and on the eye line, chin on the chin line.
          const mid = { x: (f.leftEye.x + f.rightEye.x) / 2, y: (f.leftEye.y + f.rightEye.y) / 2 };
          const tilt = Math.atan2(f.rightEye.y - f.leftEye.y, f.rightEye.x - f.leftEye.x);
          const len = Math.hypot(f.chin.x - mid.x, f.chin.y - mid.y);
          const s = (OUT * (FACE_GUIDES.chin - FACE_GUIDES.eyes)) / Math.max(1, len);
          const rot = -tilt;
          // Where the eye midpoint ends up with only rotation + scale around the image centre.
          const dx = (mid.x - bmp.width / 2) * s;
          const dy = (mid.y - bmp.height / 2) * s;
          const rx = dx * Math.cos(rot) - dy * Math.sin(rot);
          const ry = dx * Math.sin(rot) + dy * Math.cos(rot);
          setXf({ scale: s, rot: (rot * 180) / Math.PI, x: OUT / 2 - rx, y: OUT * FACE_GUIDES.eyes - ry });
          setAligned(true);
        } else if (h > 10) {
          // No face points: top of the hair near the top, chin on the chin line.
          const s = (OUT * (FACE_GUIDES.chin - 0.05)) / h;
          setXf({ scale: s, rot: 0, x: OUT / 2 - (cx - bmp.width / 2) * s, y: OUT * FACE_GUIDES.chin - (bottom - bmp.height / 2) * s });
        }
        setStatus('');
      } else {
        setStatus(t.face.notFound);
        setMask('soft');
      }
    } catch (e) {
      console.warn(e);
      setStatus(t.face.cutFailed);
      setMask('soft');
    } finally {
      setCutting(false);
    }
  };

  useEffect(() => {
    if (initialPhoto) void onFile(initialPhoto);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  /** Phones on plain http: the live camera in the HTTPS tab. */
  const remote = mobile && !live && needsRemoteCamera();
  const openRemote = async () => {
    const p = openRemoteCamera();
    if (!p) return setStatus(t.face.noCameraHere);
    const photo = await p;
    if (photo) await onFile(photo);
  };

  const onFile = async (f: Blob | undefined) => {
    if (!f) return;
    try {
      // Decode straight to a modest size: a phone photo is 12+ megapixels, and the cutout,
      // preview and export never need more than this (the output face is 512 px).
      // (decodePhoto also turns a photo that the camera app stored sideways the right way up.)
      await load(await decodePhoto(f, 1280));
    } catch {
      setStatus(t.face.unreadable);
    }
  };

  /** Draw the cut-out face into an OUT×OUT canvas. */
  const compose = (target: HTMLCanvasElement) => {
    target.width = OUT;
    target.height = OUT;
    const g = target.getContext('2d')!;
    g.clearRect(0, 0, OUT, OUT);
    if (!src) return;
    const place = (img: CanvasImageSource) => {
      g.save();
      g.translate(xf.x, xf.y);
      g.rotate((xf.rot * Math.PI) / 180);
      g.scale(xf.scale, xf.scale);
      g.drawImage(img, -src.width / 2, -src.height / 2, src.width, src.height);
      g.restore();
    };
    place(src);
    g.globalCompositeOperation = 'destination-in';
    if (mask === 'ai' && aiMask) {
      place(aiMask);
    } else {
      g.filter = 'blur(6px)';
      g.fillStyle = '#000';
      g.beginPath();
      g.ellipse(OUT / 2, OUT * 0.54, OUT * 0.36, OUT * 0.44, 0, 0, Math.PI * 2);
      g.fill();
      g.filter = 'none';
    }
    g.globalCompositeOperation = 'source-over';
  };

  // Redraw the editor view: dimmed full photo, the cut-out on top, and guides.
  useEffect(() => {
    const c = view.current;
    if (!c) return;
    c.width = VIEW;
    c.height = VIEW;
    const g = c.getContext('2d')!;
    const k = VIEW / OUT;
    g.clearRect(0, 0, VIEW, VIEW);
    if (src) {
      g.save();
      g.scale(k, k);
      g.globalAlpha = 0.25;
      g.translate(xf.x, xf.y);
      g.rotate((xf.rot * Math.PI) / 180);
      g.scale(xf.scale, xf.scale);
      g.drawImage(src, -src.width / 2, -src.height / 2);
      g.restore();
      const cut = document.createElement('canvas');
      compose(cut);
      g.drawImage(cut, 0, 0, VIEW, VIEW);
      setPreview(cut.toDataURL('image/png'));
    }
    // Guides
    g.setLineDash([6, 6]);
    g.lineWidth = 2;
    g.strokeStyle = '#4dd0e1';
    const line = (f: number, label: string) => {
      g.beginPath();
      g.moveTo(0, f * VIEW);
      g.lineTo(VIEW, f * VIEW);
      g.stroke();
      g.fillStyle = '#4dd0e1';
      g.font = 'bold 12px Segoe UI, sans-serif';
      g.fillText(label, 6, f * VIEW - 5);
    };
    line(FACE_GUIDES.eyes, t.face.eyes);
    line(FACE_GUIDES.chin, t.face.chin);
    g.setLineDash([]);
  }, [src, xf, mask, aiMask, t]);

  const save = async () => {
    const c = document.createElement('canvas');
    compose(c);
    setSaving(true);
    setStatus(t.common.saving);
    try {
      const rel = await saveFace(c.toDataURL('image/png'));
      if (rel) onSave(rel);
      else setStatus(t.face.saveFailed);
    } catch (e) {
      setStatus(`${t.face.saveFailed} ${(e as Error)?.message ?? ''}`);
    } finally {
      setSaving(false);
    }
  };

  // Drag with one finger/mouse, pinch with two (positions in output px).
  const toOut = () => OUT / (view.current?.getBoundingClientRect().width || VIEW);
  const startGesture = () => {
    const pts = [...pointers.current.values()];
    const cx = pts.reduce((a, p) => a + p.x, 0) / pts.length;
    const cy = pts.reduce((a, p) => a + p.y, 0) / pts.length;
    const dist = pts.length > 1 ? Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y) : 0;
    const angle = pts.length > 1 ? Math.atan2(pts[1].y - pts[0].y, pts[1].x - pts[0].x) : 0;
    gesture.current = { xf, cx, cy, dist, angle };
  };
  const onPointerDown = (e: React.PointerEvent) => {
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    startGesture();
  };
  const onPointerMove = (e: React.PointerEvent) => {
    if (!pointers.current.has(e.pointerId) || !gesture.current) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const g = gesture.current;
    const pts = [...pointers.current.values()];
    const cx = pts.reduce((a, p) => a + p.x, 0) / pts.length;
    const cy = pts.reduce((a, p) => a + p.y, 0) / pts.length;
    const k = toOut();
    const zoom = pts.length > 1 && g.dist > 0 ? Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y) / g.dist : 1;
    const turn = pts.length > 1 ? ((Math.atan2(pts[1].y - pts[0].y, pts[1].x - pts[0].x) - g.angle) * 180) / Math.PI : 0;
    setXf({ ...g.xf, x: g.xf.x + (cx - g.cx) * k, y: g.xf.y + (cy - g.cy) * k, scale: g.xf.scale * zoom, rot: g.xf.rot + turn });
  };
  const onPointerUp = (e: React.PointerEvent) => {
    pointers.current.delete(e.pointerId);
    if (pointers.current.size) startGesture();
    else gesture.current = null;
  };

  return (
    <div className={`modal-bg ${mobile ? 'mobile' : ''}`} onMouseDown={(e) => !mobile && e.target === e.currentTarget && onCancel()}>
      <div className="modal face-editor">
        <h2>{t.face.title(character.name)}</h2>
        {mobile && cutting && (
          <div className="cut-loading" role="status">
            <div className="cut-spinner" />
            <b>{t.face.cutting}</b>
            <span>{t.face.fewSeconds}</span>
          </div>
        )}
        {camera && live ? (
          <LiveCamera
            onShot={(bmp) => {
              setCamera(false);
              void load(bmp);
            }}
            onCancel={() => setCamera(false)}
          />
        ) : null}
        {camera && !live ? (
          <Webcam
            onShot={(bmp) => {
              setCamera(false);
              void load(bmp);
            }}
            onCancel={() => setCamera(false)}
          />
        ) : (
          <div className="face-body">
            <div className="face-left">
              <div className="face-stage">
                <canvas
                  ref={view}
                  className="face-view"
                  onPointerDown={onPointerDown}
                  onPointerMove={onPointerMove}
                  onPointerUp={onPointerUp}
                  onPointerCancel={onPointerUp}
                  onWheel={(e) => setXf((v) => ({ ...v, scale: v.scale * (e.deltaY < 0 ? 1.06 : 1 / 1.06) }))}
                />
                {!src && <div className="face-empty">{t.face.empty}</div>}
              </div>
              <div className="row">
                <label className="button primary">
                  <FolderOpen /> {t.face.choose}
                  <input type="file" accept="image/*" hidden onChange={(e) => onFile(e.target.files?.[0])} />
                </label>
                {mobile && !live ? (
                  <>
                    {/* No live camera on this page (plain http): the phone's own camera app, via the file picker… */}
                    <label className="button">
                      <Camera /> {t.face.cameraApp}
                      <input type="file" accept="image/*" capture="user" hidden onChange={(e) => onFile(e.target.files?.[0])} />
                    </label>
                    {/* …or the live camera with the face guides, in the HTTPS tab. */}
                    {remote && <button onClick={() => void openRemote()}><Video /> {t.face.liveCamera}</button>}
                  </>
                ) : (
                  <button onClick={() => setCamera(true)}><Camera /> {t.wizard.take}</button>
                )}
              </div>
              {remote && !src && <p className="help">{t.face.liveCameraHelp}</p>}
            </div>
            <div className="face-right">
              {src && (
                <>
                  <p className="help">
                    {aligned ? t.face.aligned(mobile) : mobile ? t.face.dragMobile : t.face.dragDesktop}
                  </p>
                  {preview && !mobile && (
                    <div className="face-preview">
                      <Avatar look={{ ...character, face: preview }} crop="head" />
                      <Avatar look={{ ...character, face: preview }} />
                    </div>
                  )}
                </>
              )}
              {status && <p className="status">{status}</p>}
            </div>
          </div>
        )}
        <div className="row end">
          <button onClick={onCancel}>{t.common.cancel}</button>
          <button className="primary" disabled={!src || camera || saving} onClick={save}>{t.face.use}</button>
        </div>
      </div>
    </div>
  );
}

function Webcam({ onShot, onCancel }: { onShot: (b: ImageBitmap) => void; onCancel: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [err, setErr] = useState('');
  const t = useT();
  const [count, setCount] = useState<number | null>(null);

  useEffect(() => {
    let stream: MediaStream | null = null;
    if (!navigator.mediaDevices?.getUserMedia) {
      setErr(t.face.noCameraHere);
      return;
    }
    navigator.mediaDevices
      .getUserMedia({ video: { width: { ideal: 1280 }, height: { ideal: 960 } } })
      .then((s) => {
        stream = s;
        if (video.current) video.current.srcObject = s;
      })
      .catch(() => setErr(t.face.noCamera));
    return () => stream?.getTracks().forEach((t) => t.stop());
  }, []);

  const shoot = () => {
    // 3-2-1 countdown so the person can pose.
    let n = 3;
    setCount(n);
    const t = setInterval(async () => {
      n -= 1;
      if (n > 0) return setCount(n);
      clearInterval(t);
      setCount(null);
      const v = video.current!;
      const c = document.createElement('canvas');
      c.width = v.videoWidth;
      c.height = v.videoHeight;
      const g = c.getContext('2d')!;
      // Mirror like the preview, so it looks the way people saw themselves.
      g.translate(c.width, 0);
      g.scale(-1, 1);
      g.drawImage(v, 0, 0);
      onShot(await createImageBitmap(c));
    }, 800);
  };

  return (
    <div className="webcam">
      {err ? <p className="status">{err}</p> : <video ref={video} autoPlay playsInline muted />}
      {count !== null && <div className="webcam-count">{count}</div>}
      <div className="row">
        <button onClick={onCancel}>{t.common.back}</button>
        <button className="primary" disabled={!!err || count !== null} onClick={shoot}><Camera /> {t.wizard.take}</button>
      </div>
    </div>
  );
}
