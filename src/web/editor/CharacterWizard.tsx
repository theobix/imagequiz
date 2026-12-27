import { Camera, ChevronLeft, ChevronRight, FolderOpen, PartyPopper, Pause } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Avatar } from '../components/Avatar';
import { ColorPicker, LookPickers, useStuck, type CharacterLook } from './CharacterEditor';
import { FaceEditor, type Segment } from './FaceEditor';
import { needsRemoteCamera, openRemoteCamera } from './remoteCamera';
import { useT } from '../lib/i18n';
import './editor.css';

type Step = 'name' | 'face' | 'look';
const STEPS: Step[] = ['name', 'face', 'look'];

/**
 * Making a character on the phone, one step at a time:
 * 1. name, 2. face photo (or skip), 3. colour, outfit, headwear and item → join.
 */
export function CharacterWizard({
  initial,
  editing,
  takenNames,
  saveFace,
  segment,
  onSubmit,
  onCancel,
}: {
  initial: CharacterLook;
  /** Changing an existing character (the last button says "Lagre" instead of "Bli med"). */
  editing: boolean;
  /** Names of the other characters (lower case), checked before leaving the name step. */
  takenNames: string[];
  saveFace: (pngDataUrl: string) => Promise<string | null>;
  segment?: Segment;
  /** Saves the character. Resolves to an error message, or null when it worked. */
  onSubmit: (look: CharacterLook) => Promise<string | null>;
  /** Leave the wizard (to the character list). None: there is nowhere to go back to. */
  onCancel?: () => void;
}) {
  const [c, setC] = useState<CharacterLook>(initial);
  const [step, setStep] = useState<Step>('name');
  const [faceOpen, setFaceOpen] = useState<false | 'camera' | 'pick'>(false);
  /** A photo from the HTTPS camera tab, for the face editor to start with. */
  const [photo, setPhoto] = useState<Blob | null>(null);
  // Plain http: "Take photo" opens the live camera in the HTTPS tab (from the tap itself, or the
  // browser blocks the tab), then the face editor with the photo.
  const takePhoto = async () => {
    if (needsRemoteCamera()) {
      const p = openRemoteCamera();
      if (p) {
        const b = await p;
        if (b) {
          setPhoto(b);
          setFaceOpen('pick');
        }
        return;
      }
    }
    setPhoto(null);
    setFaceOpen('camera');
  };
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [celebrate, setCelebrate] = useState(false);
  const t = useT();
  const [stageRef, stuck] = useStuck<HTMLDivElement>(step === 'look');
  const scroller = useRef<HTMLDivElement>(null);

  const change = (patch: Partial<CharacterLook>) => setC((x) => ({ ...x, ...patch }));

  const go = (s: Step) => {
    setError('');
    setStep(s);
  };
  useEffect(() => {
    scroller.current?.scrollTo(0, 0);
  }, [step]);

  const nameError = (name: string) => {
    const n = name.trim();
    if (!n) return t.wizard.typeName;
    if (takenNames.includes(n.toLowerCase())) return t.wizard.nameTaken;
    return '';
  };
  const nextFromName = () => {
    const e = nameError(c.name);
    if (e) return setError(e);
    change({ name: c.name.trim() });
    go('face');
  };
  const submit = async () => {
    setBusy(true);
    setError('');
    const e = await onSubmit({ ...c, name: c.name.trim() });
    setBusy(false);
    if (!e) return;
    // A name taken in the meantime is fixed on the first step.
    if (/navn/i.test(e)) setStep('name');
    setError(e);
  };

  const index = STEPS.indexOf(step);
  return (
    <div className="ed mobile wizard" ref={scroller}>
      <header className="wiz-top">
        {index > 0 ? (
          <button className="ghost" onClick={() => go(STEPS[index - 1])}><ChevronLeft /> {t.common.back}</button>
        ) : onCancel ? (
          <button className="ghost" onClick={onCancel}>{t.common.cancel}</button>
        ) : (
          <span className="wiz-spacer" />
        )}
        <div className="wiz-dots" aria-label={t.wizard.stepOf(index + 1, STEPS.length)}>
          {STEPS.map((s, i) => <i key={s} className={i <= index ? 'on' : ''} />)}
        </div>
        <span className="wiz-spacer" />
      </header>

      {step === 'name' && (
        <form className="wiz-center" onSubmit={(e) => { e.preventDefault(); nextFromName(); }}>
          <h1>{editing ? t.wizard.whatName : t.wizard.helloName}</h1>
          <input
            className="wiz-name"
            autoFocus
            value={c.name}
            maxLength={16}
            placeholder={t.character.namePlaceholder}
            enterKeyHint="next"
            autoComplete="off"
            onChange={(e) => {
              change({ name: e.target.value });
              setError('');
            }}
          />
          {error && <p className="wiz-error">{error}</p>}
          <button type="submit" className="primary wiz-next" disabled={!c.name.trim()}>{t.common.next} <ChevronRight /></button>
        </form>
      )}

      {step === 'face' && (
        <div className="wiz-center">
          <h1>{t.wizard.faceTitle}</h1>
          <p className="wiz-sub">{t.wizard.faceSub}</p>
          <div className="wiz-face" style={{ ['--c' as string]: c.color }}>
            <Avatar look={c} crop="head" className="wiz-head" />
          </div>
          <button className="primary wiz-next" onClick={() => void takePhoto()}>
            <Camera /> {c.face ? t.wizard.retake : t.wizard.take}
          </button>
          <button className="wiz-next" onClick={() => { setPhoto(null); setFaceOpen('pick'); }}><FolderOpen /> {t.wizard.pick}</button>
          {c.face ? (
            <>
              <button className="wiz-next" onClick={() => go('look')}>{t.common.next} <ChevronRight /></button>
              <button className="ghost" onClick={() => change({ face: null })}>{t.wizard.useDrawn}</button>
            </>
          ) : (
            <button className="ghost wiz-skip" onClick={() => go('look')}>{t.wizard.skip}</button>
          )}
        </div>
      )}

      {step === 'look' && (
        <div className="wiz-look">
          <h1>{t.wizard.dressUp(c.name)}</h1>
          <div className={`char-stage ${stuck ? 'stuck' : ''}`} ref={stageRef} style={{ ['--c' as string]: c.color }}>
            <Avatar look={c} pose={celebrate ? 'celebrate' : 'idle'} className="stage-avatar wiz-avatar" />
            <button className="ghost" onClick={() => setCelebrate((v) => !v)}>{celebrate ? <><Pause /> {t.character.standStill}</> : <><PartyPopper /> {t.character.testCelebrate}</>}</button>
          </div>
          <ColorPicker c={c} onChange={change} />
          <LookPickers c={c} onChange={change} />
          <div className="char-footer">
            {error && <p className="wiz-error">{error}</p>}
            <button className="primary wiz-next" disabled={busy} onClick={submit}>
              {busy ? t.common.saving : editing ? t.common.save : <>{t.wizard.join} <PartyPopper /></>}
            </button>
          </div>
        </div>
      )}

      {faceOpen && (
        <FaceEditor
          character={c}
          mobile
          initialCamera={faceOpen === 'camera'}
          initialPhoto={photo}
          segment={segment}
          saveFace={saveFace}
          onCancel={() => setFaceOpen(false)}
          onSave={(rel) => {
            change({ face: rel });
            setFaceOpen(false);
            go('look');
          }}
        />
      )}
    </div>
  );
}
