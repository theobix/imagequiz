import { BellOff, BellRing, Frown, Hourglass, PartyPopper, Pencil, Plus, UserX } from 'lucide-react';
import { createRoot } from 'react-dom/client';
import { Component, useEffect, useRef, useState, type ReactNode } from 'react';
import type { Character } from '../../shared/game';
import { CHARACTER_COLORS, MAX_CHARACTERS } from '../../shared/game';
import type { CharacterSaveResult, SessionState } from '../../shared/protocol';
import { clientId, socket, useMe, useSession } from '../lib/socket';
import { playing } from '../lib/players';
import { CharacterEditor, type CharacterLook } from '../editor/CharacterEditor';
import { CharacterWizard } from '../editor/CharacterWizard';
import type { HeadMask } from '../editor/segment';
import { Avatar } from '../components/Avatar';
import { Snow } from '../components/Snow';
import { theme as getTheme } from '../themes';
import { getT, useT } from '../lib/i18n';
import './player.css';
import '../lib/icons.css';

function App() {
  const { state, connected } = useSession();
  const me = useMe();
  const theme = getTheme(state?.game?.theme);
  const [denied, setDenied] = useState<string | null>(null);
  const t = useT();

  useEffect(() => {
    document.body.dataset.theme = theme.id;
  }, [theme.id]);

  useEffect(() => {
    const on = ({ characterId }: { characterId: string }) => {
      const name = state?.game?.characters.find((c) => c.id === characterId)?.name;
      setDenied(getT().phone.taken(name));
      setTimeout(() => setDenied(null), 2500);
    };
    socket.on('claim:denied', on);
    return () => {
      socket.off('claim:denied', on);
    };
  }, [state?.game]);

  const game = state?.presenting ? state.game : null;
  const meChar = game?.characters.find((c) => c.id === me.characterId);
  const allowCreate = !!game?.settings.allowPlayerCharacters;
  /** Characters to pick from: the ones made on the PC (not the ones phones made this round). */
  const pcChars = game?.characters.filter((c) => !state!.phoneMade.includes(c.id)) ?? [];
  const canMakeMore = allowCreate && (game?.characters.length ?? 0) < MAX_CHARACTERS;
  /** What this phone can pick: the PC's characters, plus any character whose phone has disconnected (log back in). */
  const pickable = game?.characters.filter((c) => pcChars.includes(c) || (state!.taken.includes(c.id) && !state!.online.includes(c.id))) ?? [];
  /** 'create': the step-by-step wizard; 'edit': the full editor for this phone's own character. */
  const [mode, setMode] = useState<'create' | 'edit' | null>(null);
  useEffect(() => {
    if (!game || !allowCreate) setMode(null);
  }, [game, allowCreate]);
  useEffect(() => {
    if (meChar && mode === 'create') setMode(null);
  }, [meChar, mode]);

  const newLook = (): CharacterLook => {
    const used = new Set(game!.characters.map((c) => c.color));
    return {
      name: '',
      color: CHARACTER_COLORS.find((c) => !used.has(c)) ?? CHARACTER_COLORS[0],
      body: 'hverdag-mann',
      headwear: null,
      item: null,
      face: null,
    };
  };
  const takenNames = (exceptId?: string) =>
    game!.characters.filter((c) => c.id !== exceptId).map((c) => c.name.toLowerCase());

  let screen;
  if (!state || !game) screen = <Waiting />;
  else if (mode === 'edit' && meChar) {
    screen = <EditCharacter key={meChar.id} character={meChar} onDone={() => setMode(null)} />;
  } else if (meChar) {
    screen = (
      <Buzzer
        me={meChar}
        state={state}
        onEdit={me.canEdit && allowCreate ? () => setMode('edit') : undefined}
        canSwitch={pcChars.length > 0}
      />
    );
  } else if (mode === 'create' || (pickable.length === 0 && canMakeMore)) {
    // Nothing to pick from on the PC: go straight to making your own.
    screen = (
      <CharacterWizard
        initial={newLook()}
        editing={false}
        takenNames={takenNames()}
        saveFace={uploadFace}
        segment={segmentOnPc}
        onSubmit={(look) => saveCharacter(undefined, look)}
        onCancel={pickable.length > 0 ? () => setMode(null) : undefined}
      />
    );
  } else if (pickable.length === 0) {
    screen = <NoCharacters />;
  } else {
    screen = <Select state={state} chars={pickable} onCreate={canMakeMore ? () => setMode('create') : undefined} />;
  }

  return (
    <>
      {theme.snow && <Snow count={40} />}
      {!connected && <div className="offline">{t.phone.connecting}</div>}
      {screen}
      {denied && <div className="toast denied">{denied}</div>}
    </>
  );
}

function NoCharacters() {
  const t = useT();
  return (
    <main className="waiting">
      <div className="waiting-icon"><UserX /></div>
      <h1>{t.phone.noFree}</h1>
      <p>{t.phone.noFreeHelp}</p>
    </main>
  );
}

function Waiting() {
  const t = useT();
  return (
    <main className="waiting">
      <div className="waiting-icon"><Hourglass /></div>
      <h1>{t.phone.notStarted}</h1>
      <p>{t.phone.notStartedHelp}</p>
    </main>
  );
}

function Select({ state, chars, onCreate }: { state: SessionState; chars: Character[]; onCreate?: () => void }) {
  const count = chars.length + (onCreate ? 1 : 0);
  const cols = count <= 6 ? 2 : 3;
  const t = useT();
  return (
    <main className="select">
      <h1>{onCreate ? t.phone.pickOrMake : t.phone.pick}</h1>
      <div className="cards" style={{ gridTemplateColumns: `repeat(${cols}, 1fr)` }}>
        {chars.map((c) => {
          // Taken by a phone that is still connected. (Taken by a disconnected phone: you can log back in.)
          const taken = state.taken.includes(c.id) && state.online.includes(c.id);
          const rejoin = state.taken.includes(c.id) && !taken;
          return (
            <button key={c.id} className={`card ${taken ? 'taken' : ''} ${rejoin ? 'rejoin' : ''}`} style={{ borderColor: c.color }} disabled={taken}
              onClick={() => socket.emit('claim', { characterId: c.id })}>
              <Avatar look={c} pose="idle" className="card-avatar" />
              <span style={{ background: c.color }}>{c.name}</span>
              {taken && <em>{t.phone.takenTag}</em>}
              {rejoin && <em className="rejoin-tag">{t.phone.rejoin}</em>}
            </button>
          );
        })}
        {onCreate && (
          <button className="card create" onClick={onCreate}>
            <div className="create-plus"><Plus /></div>
            <span>{t.phone.makeOwn}</span>
          </button>
        )}
      </div>
    </main>
  );
}

/** Upload a face PNG to the PC (only allowed while the game lets phones create characters). */
async function uploadFace(dataUrl: string): Promise<string | null> {
  const r = await fetch('/api/face', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ clientId: clientId(), dataUrl }),
  });
  const body = (await r.json().catch(() => ({}))) as { face?: string; error?: string };
  if (!r.ok || !body.face) throw new Error(body.error ?? getT().phone.uploadFailed);
  return body.face;
}

/**
 * The AI cutout runs on the PC: send a downscaled copy of the photo, get the mask back,
 * and scale it to the full photo. (The phone never downloads the model.)
 */
async function segmentOnPc(img: ImageBitmap): Promise<HeadMask | null> {
  const k = Math.min(1, 1024 / Math.max(img.width, img.height));
  const w = Math.max(1, Math.round(img.width * k));
  const h = Math.max(1, Math.round(img.height * k));
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  c.getContext('2d')!.drawImage(img, 0, 0, w, h);
  const r = await fetch('/api/segment', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ clientId: clientId(), dataUrl: c.toDataURL('image/jpeg', 0.9) }),
  });
  if (!r.ok) return null;
  const { result } = (await r.json()) as { result: { mask: string; box: HeadMask['box']; face?: HeadMask['face'] } | null };
  if (!result) return null;
  const maskImg = new Image();
  maskImg.src = result.mask;
  await maskImg.decode();
  const mask = document.createElement('canvas');
  mask.width = img.width;
  mask.height = img.height;
  const mg = mask.getContext('2d')!;
  mg.imageSmoothingQuality = 'high';
  mg.drawImage(maskImg, 0, 0, img.width, img.height);
  const s = img.width / w;
  const up = (p: { x: number; y: number }) => ({ x: p.x * s, y: p.y * s });
  const f = result.face;
  return {
    mask,
    box: { top: result.box.top * s, bottom: result.box.bottom * s, cx: result.box.cx * s },
    face: f ? { leftEye: up(f.leftEye), rightEye: up(f.rightEye), chin: up(f.chin) } : null,
  };
}

/** Creates (no id) or updates this phone's character. Resolves to an error message, or null. */
function saveCharacter(id: string | undefined, look: CharacterLook): Promise<string | null> {
  return new Promise((resolve) => {
    socket.timeout(8000).emit('character:save', { id, character: look }, (err: Error | null, r: CharacterSaveResult) => {
      if (err) resolve(getT().phone.noAnswer);
      else resolve(r.ok ? null : r.error);
    });
  });
}

/** Change your own character later: the same one-page editor as on the PC. */
function EditCharacter({ character, onDone }: { character: Character; onDone: () => void }) {
  const { id, ...rest } = character;
  const [look, setLook] = useState<CharacterLook>(rest);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const t = useT();
  const save = async () => {
    if (!look.name.trim()) return setError(t.wizard.typeName);
    setBusy(true);
    const e = await saveCharacter(id, { ...look, name: look.name.trim() });
    setBusy(false);
    if (e) setError(e);
    else onDone();
  };
  return (
    <CharacterEditor
      mobile
      title={t.phone.editTitle}
      character={look}
      onChange={(patch) => {
        setLook((l) => ({ ...l, ...patch }));
        setError('');
      }}
      saveFace={uploadFace}
      segment={segmentOnPc}
      footer={
        <>
          {error && <p className="status" style={{ flexBasis: '100%', margin: 0 }}>{error}</p>}
          <button onClick={onDone}>{t.common.cancel}</button>
          <button className="primary" disabled={busy} onClick={save}>{busy ? t.common.saving : t.common.save}</button>
        </>
      }
    />
  );
}

function Buzzer({ me, state, onEdit, canSwitch }: { me: Character; state: SessionState; onEdit?: () => void; canSwitch: boolean }) {
  const game = state.game!;
  const chars = game.characters;
  /** The score strip only shows who is actually playing. */
  const players = playing(state);
  const lockedBy = state.lockedBy;
  const iWon = lockedBy === me.id;
  const buzzed = state.buzzedThisRound;
  const used = buzzed.includes(me.id);
  const slide = state.slide;
  const steps = game.settings.stepsPerImage;
  const open = slide.kind === 'image' && slide.step < steps && !state.fastForward;
  const canBuzz = open && !lockedBy && !used;
  const lockedChar = chars.find((c) => c.id === lockedBy);
  const t = useT();

  // Short "new round" notice whenever the round number goes up during an image.
  const [newRound, setNewRound] = useState(false);
  const lastRound = useRef<number | null>(null);
  const lastImage = useRef<number | null>(null);
  useEffect(() => {
    const img = slide.kind === 'image' ? slide.index : null;
    const sameImage = img !== null && img === lastImage.current;
    if (lastRound.current !== null && state.round > lastRound.current && sameImage) {
      setNewRound(true);
      navigator.vibrate?.([80, 60, 80]);
      const timer = setTimeout(() => setNewRound(false), 2000);
      lastRound.current = state.round;
      return () => clearTimeout(timer);
    }
    lastRound.current = state.round;
    lastImage.current = img;
  }, [state.round, slide]);

  const buzz = (e: React.PointerEvent) => {
    e.preventDefault();
    if (!canBuzz) return;
    navigator.vibrate?.(200);
    socket.emit('buzz');
  };

  const b = t.phone.buzzer;
  let label = b.press;
  let info: string | null = null;
  if (slide.kind === 'title') {
    label = b.ready;
    info = b.readyInfo;
  } else if (slide.kind === 'end') {
    label = b.end;
    info = b.endInfo;
  } else if (!open) {
    label = b.answer;
    info = b.answerInfo;
  } else if (used && !lockedBy) {
    label = b.used;
    info = b.usedInfo;
  }

  return (
    <main className="buzzer-screen">
      <header>
        <Avatar look={me} pose="idle" crop="head" className="me-avatar" />
        <div className="me-name" style={{ textShadow: `0 3px 0 ${me.color}, 0 2px 8px #000a` }}>{me.name}</div>
        {onEdit && <button className="switch" onClick={onEdit}><Pencil /> {t.phone.editLook}</button>}
        {canSwitch && <button className="switch" onClick={() => socket.emit('unclaim')}>{t.phone.switch}</button>}
      </header>

      <div className="scores" style={{ gridTemplateColumns: `repeat(${Math.max(1, Math.min(4, players.length))}, 1fr)` }}>
        {players.map((c) => (
          <div key={c.id} className={`score ${c.id === me.id ? 'mine' : ''} ${buzzed.includes(c.id) ? 'used' : ''}`} style={{ background: c.color }}>
            {buzzed.includes(c.id) && <i className="used-mark"><BellOff /></i>}
            <span>{c.name}</span>
            <b>{state.scores[c.id] ?? 0}</b>
          </div>
        ))}
      </div>

      <div className="round-info">
        {slide.kind === 'image' ? t.phone.imageOf(slide.index + 1, game.images.length) : game.title}
      </div>

      <div className="buzz-wrap">
        <button
          className={`buzz ${lockedBy ? 'locked' : ''} ${!canBuzz && !lockedBy ? 'used' : ''}`}
          onPointerDown={buzz}
          onContextMenu={(e) => e.preventDefault()}
          disabled={!canBuzz}
        >
          {label}
        </button>
      </div>

      {info && !lockedBy && <div className="used-info">{info}</div>}
      {newRound && !lockedBy && open && <div className="toast"><BellRing /> {t.phone.newRound}</div>}

      {lockedChar && (
        <div className={`banner ${iWon ? 'won' : 'lost'}`}>
          {iWon ? (
            <>
              <div className="big"><PartyPopper /> {t.phone.youFirst} <PartyPopper /></div>
              <div>{t.phone.answerNow}</div>
            </>
          ) : (
            <>
              <Avatar look={lockedChar} pose="celebrate" className="banner-avatar" />
              <div className="big">{t.phone.wasFirst(lockedChar.name)}</div>
            </>
          )}
        </div>
      )}
    </main>
  );
}

/** Never leave a phone on an empty screen: show what went wrong and a way to reload. */
class Crashed extends Component<{ children: ReactNode }, { error: string | null }> {
  state = { error: null as string | null };
  static getDerivedStateFromError(e: unknown) {
    return { error: e instanceof Error ? e.message : String(e) };
  }
  render() {
    if (!this.state.error) return this.props.children;
    const t = getT();
    return (
      <main className="waiting">
        <div className="waiting-icon"><Frown /></div>
        <h1>{t.phone.crashed}</h1>
        <p>{t.phone.crashedHelp}</p>
        <button className="crash-reload" onClick={() => location.reload()}>{t.phone.reload}</button>
        <p className="crash-detail">{this.state.error}</p>
      </main>
    );
  }
}

createRoot(document.getElementById('root')!).render(
  <Crashed>
    <App />
  </Crashed>,
);
