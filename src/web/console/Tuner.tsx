import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { GameImage } from '../../shared/game';
import { DEFAULT_ZOOM_START } from '../../shared/filters';
import { useT } from '../lib/i18n';
import { mediaUrl } from '../components/Avatar';
import { StepCanvas, getSource } from '../components/StepCanvas';
import { autoFocus } from '../filters/warp';

type Tune = Pick<GameImage, 'focus' | 'zoomStart'>;

/**
 * Hand-tuning for effects with a position: Zoom (where it starts and how close) and
 * Virvel (the swirl's centre). Click or drag on the photo; the first step updates live.
 */
export function Tuner({
  img,
  steps,
  cover,
  onChange,
  onClose,
}: {
  img: GameImage;
  steps: number;
  cover: [string, string, string];
  onChange: (patch: Tune) => void;
  onClose: () => void;
}) {
  const url = mediaUrl(img.file)!;
  const zoom = img.filter === 'zoom';
  const [step, setStep] = useState(0);
  const [auto, setAuto] = useState<[number, number] | null>(null);
  const dragging = useRef(false);

  // Where the automatic choice would be, so the marker shows something before you click.
  useEffect(() => {
    let alive = true;
    if (zoom) getSource(url, 960, 720).then((s) => alive && setAuto(autoFocus(s)), () => {});
    else setAuto([0.5, 0.5]);
    return () => {
      alive = false;
    };
  }, [url, zoom]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const pt = img.focus ?? auto;
  const z0 = img.zoomStart ?? DEFAULT_ZOOM_START;

  const pick = (e: React.PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const x = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
    const y = Math.min(1, Math.max(0, (e.clientY - r.top) / r.height));
    onChange({ focus: [Math.round(x * 1000) / 1000, Math.round(y * 1000) / 1000] });
  };

  const t = useT();
  return (
    <div className="tuner-bg" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="tuner">
        <header className="tuner-head">
          <h2>{t.tuner.title(t.filters[img.filter], img.name)}</h2>
          <span className="spacer" />
          <button onClick={() => onChange({ focus: null, zoomStart: null })} disabled={!img.focus && img.zoomStart == null}>
            {t.tuner.reset}
          </button>
          <button className="primary" onClick={onClose}>{t.common.done}</button>
        </header>
        <div className="tuner-body">
          <section>
            <h3>{zoom ? t.tuner.clickZoom : t.tuner.clickSwirl}</h3>
            <div className="tuner-photo">
              <div
                className="tuner-pick"
                onPointerDown={(e) => {
                  dragging.current = true;
                  e.currentTarget.setPointerCapture(e.pointerId);
                  pick(e);
                }}
                onPointerMove={(e) => dragging.current && pick(e)}
                onPointerUp={() => (dragging.current = false)}
              >
                <img src={url} alt="" draggable={false} />
                {pt && zoom && (
                  // The part of the photo the first step shows.
                  <i className="tuner-box" style={{
                    left: `${pt[0] * (1 - z0) * 100}%`, top: `${pt[1] * (1 - z0) * 100}%`,
                    width: `${z0 * 100}%`, height: `${z0 * 100}%`,
                  }} />
                )}
                {pt && <i className="tuner-dot" style={{ left: `${pt[0] * 100}%`, top: `${pt[1] * 100}%` }} />}
              </div>
            </div>
            <p className="help">
              {img.focus ? t.tuner.byHand : zoom ? t.tuner.autoZoom : t.tuner.autoSwirl}
              {zoom && ` ${t.tuner.zoomTip}`}
            </p>
            {zoom && (
              <div className="field">
                <b>{t.tuner.closeness(Math.round(z0 * 1000) / 10)}</b>
                <input type="range" min={1.5} max={40} step={0.5} value={Math.round(z0 * 1000) / 10}
                  onChange={(e) => onChange({ zoomStart: Number(e.target.value) / 100 })} />
                <p className="help">{t.tuner.closenessHelp}</p>
              </div>
            )}
          </section>
          <section>
            <h3>{step >= steps ? t.common.answer : t.tuner.stepLooks(step + 1)}</h3>
            <div className="tuner-preview">
              <StepCanvas url={url} filter={img.filter} seed={img.seed} focus={img.focus} zoomStart={img.zoomStart}
                step={step} steps={steps} cover={cover} maxW={960} maxH={720} className="tuner-canvas" />
            </div>
            <div className="preview-steps">
              <button onClick={() => setStep((s) => Math.max(0, s - 1))}><ChevronLeft /></button>
              <input type="range" min={0} max={steps} value={step} onChange={(e) => setStep(Number(e.target.value))} />
              <button onClick={() => setStep((s) => Math.min(steps, s + 1))}><ChevronRight /></button>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
