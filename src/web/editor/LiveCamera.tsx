import { useEffect, useRef, useState } from 'react';
import { SwitchCamera, X, Zap, ZapOff } from 'lucide-react';
import { FACE_GUIDES } from '../components/Avatar';

type Facing = 'user' | 'environment';

/** The live camera needs a secure page (https or localhost) and camera access in the browser. */
export function liveCameraAvailable(): boolean {
  return typeof window !== 'undefined' && window.isSecureContext && !!navigator.mediaDevices?.getUserMedia;
}

/**
 * Full-screen phone camera with the face guides (eye line and chin line, as in the face editor),
 * flip front/back, shutter and flash. The rear camera uses its lamp (torch) when the phone allows
 * it; the front camera flashes the screen white instead.
 *
 * The photo is cropped to the guide square with some margin around it, so a face lined up with
 * the guides lands where the face editor expects it.
 */
export function LiveCamera({ onShot, onCancel }: { onShot: (b: ImageBitmap) => void; onCancel: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const [facing, setFacing] = useState<Facing>('user');
  const [flash, setFlash] = useState(false);
  const [torch, setTorch] = useState(false); // the current camera has a lamp
  const [white, setWhite] = useState(false); // screen flash for the front camera
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [canFlip, setCanFlip] = useState(true);

  // (Re)start the camera when switching front/back.
  useEffect(() => {
    let alive = true;
    setErr('');
    setTorch(false);
    navigator.mediaDevices
      .getUserMedia({ audio: false, video: { facingMode: { ideal: facing }, width: { ideal: 1920 }, height: { ideal: 1080 } } })
      .then(async (s) => {
        if (!alive) return s.getTracks().forEach((t) => t.stop());
        stream.current = s;
        const v = video.current;
        if (v) {
          v.srcObject = s;
          await v.play().catch(() => {});
        }
        const track = s.getVideoTracks()[0];
        const caps = (track.getCapabilities?.() ?? {}) as MediaTrackCapabilities & { torch?: boolean };
        setTorch(!!caps.torch);
        const devices = await navigator.mediaDevices.enumerateDevices().catch(() => []);
        setCanFlip(devices.filter((d) => d.kind === 'videoinput').length > 1);
      })
      .catch(() => alive && setErr('Fikk ikke tilgang til kameraet. Sjekk at nettleseren har lov til å bruke kameraet.'));
    return () => {
      alive = false;
      stream.current?.getTracks().forEach((t) => t.stop());
      stream.current = null;
    };
  }, [facing]);

  // The rear lamp stays on while flash is on, so the preview shows what the photo gets.
  useEffect(() => {
    const track = stream.current?.getVideoTracks()[0];
    if (!track || !torch) return;
    track.applyConstraints({ advanced: [{ torch: flash } as MediaTrackConstraintSet] }).catch(() => {});
  }, [flash, torch]);

  const mirrored = facing === 'user';

  const shoot = async () => {
    const v = video.current;
    const b = box.current;
    if (!v || !b || !v.videoWidth) return;
    setBusy(true);
    // Front camera + flash: light the face with a white screen for a moment.
    if (flash && !torch) {
      setWhite(true);
      await new Promise((r) => setTimeout(r, 280));
    }
    // Map the on-screen guide square to video pixels (the video is shown with object-fit: cover).
    const vr = v.getBoundingClientRect();
    const br = b.getBoundingClientRect();
    const s = Math.max(vr.width / v.videoWidth, vr.height / v.videoHeight);
    const offX = (vr.width - v.videoWidth * s) / 2;
    const offY = (vr.height - v.videoHeight * s) / 2;
    let gx = (br.left - vr.left - offX) / s;
    const gy = (br.top - vr.top - offY) / s;
    const gs = br.width / s;
    if (mirrored) gx = v.videoWidth - gx - gs;
    // Keep some room around the guides (hair, ears), within the frame.
    const m = gs * 0.25;
    const x0 = Math.max(0, gx - m);
    const y0 = Math.max(0, gy - m);
    const x1 = Math.min(v.videoWidth, gx + gs + m);
    const y1 = Math.min(v.videoHeight, gy + gs + m);
    const c = document.createElement('canvas');
    c.width = Math.round(x1 - x0);
    c.height = Math.round(y1 - y0);
    const g = c.getContext('2d')!;
    if (mirrored) {
      // Save it the way people saw themselves in the preview.
      g.translate(c.width, 0);
      g.scale(-1, 1);
    }
    g.drawImage(v, x0, y0, x1 - x0, y1 - y0, 0, 0, c.width, c.height);
    setWhite(false);
    const bmp = await createImageBitmap(c);
    stream.current?.getTracks().forEach((t) => t.stop());
    onShot(bmp);
  };

  return (
    <div className={`live-cam ${white ? 'white' : ''}`}>
      <video ref={video} className={mirrored ? 'mirror' : ''} autoPlay playsInline muted />
      <div className="live-guides">
        <div className="live-box" ref={box}>
          <i className="live-line" style={{ top: `${FACE_GUIDES.eyes * 100}%` }}><span>Øyne</span></i>
          <i className="live-line" style={{ top: `${FACE_GUIDES.chin * 100}%` }}><span>Hake</span></i>
        </div>
        <p className="live-tip">{err || 'Øynene på den øverste linjen, haken på den nederste'}</p>
      </div>
      <button className="live-close" onClick={onCancel} aria-label="Lukk"><X /></button>
      <div className="live-bar">
        <button className="live-side" onClick={() => setFacing((f) => (f === 'user' ? 'environment' : 'user'))} disabled={!canFlip || busy}
          aria-label="Bytt kamera"><SwitchCamera /></button>
        <button className="live-shutter" onClick={shoot} disabled={!!err || busy} aria-label="Ta bilde" />
        <button className={`live-side ${flash ? 'on' : ''}`} onClick={() => setFlash((f) => !f)} disabled={busy}
          aria-label={flash ? 'Blits av' : 'Blits på'}>{flash ? <Zap fill="currentColor" /> : <ZapOff />}</button>
      </div>
      {white && <div className="live-white" />}
    </div>
  );
}
