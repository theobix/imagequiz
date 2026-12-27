import { Camera, ChevronLeft, ChevronRight, FolderOpen, PartyPopper, Pause } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Avatar } from '../components/Avatar';
import { ColorPicker, LookPickers, useStuck, type CharacterLook } from './CharacterEditor';
import { FaceEditor, type Segment } from './FaceEditor';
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
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [celebrate, setCelebrate] = useState(false);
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
    if (!n) return 'Skriv inn et navn.';
    if (takenNames.includes(n.toLowerCase())) return 'Det navnet er allerede tatt.';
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
          <button className="ghost" onClick={() => go(STEPS[index - 1])}><ChevronLeft /> Tilbake</button>
        ) : onCancel ? (
          <button className="ghost" onClick={onCancel}>Avbryt</button>
        ) : (
          <span className="wiz-spacer" />
        )}
        <div className="wiz-dots" aria-label={`Steg ${index + 1} av ${STEPS.length}`}>
          {STEPS.map((s, i) => <i key={s} className={i <= index ? 'on' : ''} />)}
        </div>
        <span className="wiz-spacer" />
      </header>

      {step === 'name' && (
        <form className="wiz-center" onSubmit={(e) => { e.preventDefault(); nextFromName(); }}>
          <h1>{editing ? 'Hva heter du?' : 'Hei! Hva heter du?'}</h1>
          <input
            className="wiz-name"
            autoFocus
            value={c.name}
            maxLength={16}
            placeholder="Navnet ditt"
            enterKeyHint="next"
            autoComplete="off"
            onChange={(e) => {
              change({ name: e.target.value });
              setError('');
            }}
          />
          {error && <p className="wiz-error">{error}</p>}
          <button type="submit" className="primary wiz-next" disabled={!c.name.trim()}>Neste <ChevronRight /></button>
        </form>
      )}

      {step === 'face' && (
        <div className="wiz-center">
          <h1>Ta et bilde av ansiktet ditt</h1>
          <p className="wiz-sub">Ansiktet ditt settes på figuren. Du kan hoppe over og bruke et tegnet ansikt.</p>
          <div className="wiz-face" style={{ ['--c' as string]: c.color }}>
            <Avatar look={c} crop="head" className="wiz-head" />
          </div>
          <button className="primary wiz-next" onClick={() => setFaceOpen('camera')}>
            <Camera /> {c.face ? 'Ta nytt bilde' : 'Ta bilde'}
          </button>
          <button className="wiz-next" onClick={() => setFaceOpen('pick')}><FolderOpen /> Velg et bilde du har</button>
          {c.face ? (
            <>
              <button className="wiz-next" onClick={() => go('look')}>Neste <ChevronRight /></button>
              <button className="ghost" onClick={() => change({ face: null })}>Bruk tegnet ansikt i stedet</button>
            </>
          ) : (
            <button className="ghost wiz-skip" onClick={() => go('look')}>Hopp over</button>
          )}
        </div>
      )}

      {step === 'look' && (
        <div className="wiz-look">
          <h1>Kle på {c.name}</h1>
          <div className={`char-stage ${stuck ? 'stuck' : ''}`} ref={stageRef} style={{ ['--c' as string]: c.color }}>
            <Avatar look={c} pose={celebrate ? 'celebrate' : 'idle'} className="stage-avatar wiz-avatar" />
            <button className="ghost" onClick={() => setCelebrate((v) => !v)}>{celebrate ? <><Pause /> Stå stille</> : <><PartyPopper /> Test feiring</>}</button>
          </div>
          <ColorPicker c={c} onChange={change} />
          <LookPickers c={c} onChange={change} />
          <div className="char-footer">
            {error && <p className="wiz-error">{error}</p>}
            <button className="primary wiz-next" disabled={busy} onClick={submit}>
              {busy ? 'Lagrer…' : editing ? 'Lagre' : <>Bli med! <PartyPopper /></>}
            </button>
          </div>
        </div>
      )}

      {faceOpen && (
        <FaceEditor
          character={c}
          mobile
          initialCamera={faceOpen === 'camera'}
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
