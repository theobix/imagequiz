import { Camera, PartyPopper, Pause } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { Character } from '../../shared/game';
import { CHARACTER_COLORS } from '../../shared/game';
import { BODIES, HEADWEAR, ITEMS } from '../../shared/avatar-parts';
import { Avatar } from '../components/Avatar';
import { FaceEditor, type Segment } from './FaceEditor';
import './editor.css';

export type CharacterLook = Omit<Character, 'id'>;

/**
 * Phones: true while the character stage is stuck at the top of the scrolling page (CSS
 * position: sticky), so it can shrink to a compact size.
 */
export function useStuck<T extends HTMLElement>(enabled: boolean) {
  const ref = useRef<T>(null);
  const [stuck, setStuck] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!enabled || !el) return;
    let scroller: HTMLElement | null = el.parentElement;
    while (scroller && !/(auto|scroll)/.test(getComputedStyle(scroller).overflowY)) scroller = scroller.parentElement;
    if (!scroller) return;
    const sc = scroller;
    // Scroll distance at which it sticks, measured while it sits in its normal place (the pinned
    // look moves it, so it can't be measured from where it is then).
    let at = -1;
    const measure = () => {
      if (el.classList.contains('stuck')) return;
      const top = parseFloat(getComputedStyle(el).top) || 0;
      const natural = el.getBoundingClientRect().top - sc.getBoundingClientRect().top + sc.scrollTop;
      if (natural - sc.scrollTop > top + 1) at = natural - top; // not stuck right now: a true reading
    };
    const check = () => {
      if (at < 0) measure();
      setStuck(at >= 0 && sc.scrollTop > at);
    };
    check();
    const onResize = () => {
      at = -1;
      check();
    };
    sc.addEventListener('scroll', check, { passive: true });
    window.addEventListener('resize', onResize);
    return () => {
      sc.removeEventListener('scroll', check);
      window.removeEventListener('resize', onResize);
    };
  }, [enabled]);
  return [ref, stuck] as const;
}

/**
 * The character editor: live avatar, name, colour, face photo, outfit, headwear and item.
 * Shared by the console (a dialog) and the phones (full screen, `mobile`).
 */
export function CharacterEditor({
  character: c,
  onChange,
  saveFace,
  onFaceDropped,
  footer,
  mobile = false,
  onBackdrop,
  title,
  segment,
}: {
  character: CharacterLook;
  onChange: (patch: Partial<CharacterLook>) => void;
  /** Stores a face PNG and returns its path (see FaceEditor). */
  saveFace: (pngDataUrl: string) => Promise<string | null>;
  /** Called with the old face path when it is replaced or removed (the console deletes the file). */
  onFaceDropped?: (rel: string) => void;
  footer: ReactNode;
  mobile?: boolean;
  onBackdrop?: () => void;
  title?: string;
  /** How faces are cut out (default: in this browser). */
  segment?: Segment;
}) {
  const [celebrate, setCelebrate] = useState(false);
  const [faceOpen, setFaceOpen] = useState(false);
  const [stageRef, stuck] = useStuck<HTMLDivElement>(mobile);

  return (
    <div className={`modal-bg ed ${mobile ? 'mobile' : ''}`} onMouseDown={(e) => onBackdrop && e.target === e.currentTarget && onBackdrop()}>
      <div className="modal char-editor">
        {title && <h2 className="char-editor-title">{title}</h2>}
        <div className={`char-stage ${stuck ? 'stuck' : ''}`} ref={stageRef} style={{ ['--c' as string]: c.color }}>
          <Avatar look={c} pose={celebrate ? 'celebrate' : 'idle'} className="stage-avatar" />
          <button className="ghost" onClick={() => setCelebrate((v) => !v)}>{celebrate ? <><Pause /> Stå stille</> : <><PartyPopper /> Test feiring</>}</button>
        </div>
        <div className="char-form">
          <div className="field">
            <b>Navn</b>
            <input autoFocus={!mobile} value={c.name} maxLength={16} placeholder="Navnet ditt" onChange={(e) => onChange({ name: e.target.value })} />
          </div>
          <ColorPicker c={c} onChange={onChange} />
          <div className="field">
            <b>Ansikt</b>
            <div className="row">
              <button className="primary" onClick={() => setFaceOpen(true)}><Camera /> {c.face ? 'Bytt bilde' : 'Legg til bilde'}</button>
              {c.face && (
                <button
                  onClick={() => {
                    onFaceDropped?.(c.face!);
                    onChange({ face: null });
                  }}
                >
                  Bruk standardansikt
                </button>
              )}
            </div>
          </div>
          <LookPickers c={c} onChange={onChange} />
          <div className="row end char-footer">{footer}</div>
        </div>
      </div>
      {faceOpen && (
        <FaceEditor
          character={c}
          mobile={mobile}
          segment={segment}
          saveFace={saveFace}
          onCancel={() => setFaceOpen(false)}
          onSave={(rel) => {
            if (c.face) onFaceDropped?.(c.face);
            onChange({ face: rel });
            setFaceOpen(false);
          }}
        />
      )}
    </div>
  );
}

type Pick = { c: CharacterLook; onChange: (patch: Partial<CharacterLook>) => void };

export function ColorPicker({ c, onChange }: Pick) {
  return (
    <div className="field">
      <b>Farge</b>
      <div className="swatches">
        {CHARACTER_COLORS.map((col) => (
          <button key={col} className={col === c.color ? 'on' : ''} style={{ background: col }} onClick={() => onChange({ color: col })} aria-label={col} />
        ))}
      </div>
    </div>
  );
}

/** Outfit, headwear and held item. */
export function LookPickers({ c, onChange }: Pick) {
  return (
    <>
    <div className="field">
      <b>Antrekk</b>
      <div className="chips with-avatar">
        {BODIES.map((b) => (
          <button key={b.id} className={b.id === c.body ? 'on' : ''} onClick={() => onChange({ body: b.id })}>
            <Avatar look={{ ...c, body: b.id, headwear: null, item: null }} className="chip-avatar" />
            {b.label}
          </button>
        ))}
      </div>
    </div>
    <div className="field">
      <b>På hodet</b>
      <div className="chips">
        <button className={c.headwear === null ? 'on' : ''} onClick={() => onChange({ headwear: null })}>Ingen</button>
        {HEADWEAR.map((h) => (
          <button key={h.id} className={h.id === c.headwear ? 'on' : ''} onClick={() => onChange({ headwear: h.id })}>{h.label}</button>
        ))}
      </div>
    </div>
    <div className="field">
      <b>I hånden</b>
      <div className="chips">
        <button className={c.item === null ? 'on' : ''} onClick={() => onChange({ item: null })}>Ingenting</button>
        {ITEMS.map((it) => (
          <button key={it.id} className={it.id === c.item ? 'on' : ''} onClick={() => onChange({ item: it.id })}>{it.label}</button>
        ))}
      </div>
    </div>
    </>
  );
}
