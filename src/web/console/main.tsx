import { ArrowLeft, FolderOpen, Images, Play, Plus, Save, Settings, Trash2, Users, X } from 'lucide-react';
import { createRoot } from 'react-dom/client';
import { useEffect, useRef, useState } from 'react';
import type { GameFile, GameSummary, LoadedGame, RecoverableGame } from '../../shared/game';
import { api } from '../lib/api';
import { SettingsTab } from './Settings';
import { CharactersTab } from './Characters';
import { ImagesTab } from './Images';
import { Presenter } from './Presenter';
import './console.css';
import '../lib/icons.css';

export type Update = (fn: (g: GameFile) => GameFile) => void;

/** Back from presenting. (Characters made on phones were temporary and are not in the game.) */
function afterPresenting(l: LoadedGame, game: GameFile): LoadedGame {
  return { ...l, game };
}

function App() {
  const [loaded, setLoaded] = useState<LoadedGame | null>(null);
  const [presenting, setPresenting] = useState(false);

  // The presentation window was closed directly (after its own warning): back to the editor.
  // The game is re-read, since phones may have added characters.
  const loadedRef = useRef(loaded);
  loadedRef.current = loaded;
  useEffect(() => {
    window.api?.onPresentStopped(async () => {
      const game = await api().stopPresenting();
      if (game && loadedRef.current) setLoaded(afterPresenting(loadedRef.current, game));
      setPresenting(false);
    });
  }, []);

  if (!window.api) {
    return <div className="center-msg">Konsollen må åpnes fra Julequiz-appen (npm start).</div>;
  }
  if (!loaded) return <Start onOpen={setLoaded} />;
  if (presenting) {
    return (
      <Presenter
        onStop={async () => {
          // Asks first ("all points will be lost"); null means the host chose to keep going.
          const game = await api().stopPresenting();
          if (!game) return;
          setLoaded(afterPresenting(loaded, game));
          setPresenting(false);
        }}
      />
    );
  }
  return (
    <Editor
      loaded={loaded}
      onClose={async (game) => {
        await api().saveGame(game); // flush the last autosave first
        if (await api().closeGame()) setLoaded(null);
      }}
      onPresent={async (game) => {
        if (await api().startPresenting(game)) {
          setLoaded({ ...loaded, game });
          setPresenting(true);
        }
      }}
    />
  );
}

// ---------------------------------------------------------------- start screen

const fmtDate = (ms: number) => new Date(ms).toLocaleString('nb-NO', { dateStyle: 'medium', timeStyle: 'short' });
const baseName = (file: string) => file.split(/[\\/]/).pop() ?? file;

function Start({ onOpen }: { onOpen: (g: LoadedGame) => void }) {
  const [games, setGames] = useState<GameSummary[] | null>(null);
  const [recover, setRecover] = useState<RecoverableGame[]>([]);
  const [title, setTitle] = useState('');

  const refresh = () => {
    api().listRecent().then(setGames);
    api().listRecoverable().then(setRecover);
  };
  useEffect(refresh, []);

  const create = async () => {
    onOpen(await api().createGame(title.trim() || 'Bildequiz'));
  };
  const open = async (file?: string) => {
    const g = await api().openGame(file);
    if (g) onOpen(g);
    else refresh();
  };

  return (
    <div className="start">
      <div className="start-hero">
        <div className="logo"><Images /></div>
        <h1>Bildequiz</h1>
        <p>Lag et spill med bilder som avsløres steg for steg – mobilene er buzzere.</p>
      </div>
      <div className="start-cols">
        <section className="panel">
          <h2>Nytt spill</h2>
          <form onSubmit={(e) => { e.preventDefault(); void create(); }}>
            <input autoFocus placeholder="Navn på spillet, f.eks. Julequiz 2026" value={title} onChange={(e) => setTitle(e.target.value)} />
            <button className="primary big" type="submit"><Plus /> Lag nytt spill</button>
          </form>
          <p className="muted small">Du velger hvor spillet lagres første gang du trykker «Lagre» (Ctrl+S). Det blir én fil (.imgquiz) med alle bildene.</p>
        </section>
        <section className="panel">
          <h2>Nylige spill</h2>
          {recover.length > 0 && (
            <div className="recover">
              <b>Ulagrede endringer</b>
              <ul className="game-list">
                {recover.map((r) => (
                  <li key={r.dir}>
                    <button onClick={async () => onOpen(await api().recoverGame(r.dir))}>
                      <b>{r.title || "Uten navn"}</b>
                      <span>{r.file ? baseName(r.file) : 'Aldri lagret'} · endret {fmtDate(r.modified)}</span>
                    </button>
                    <button className="ghost" title="Forkast endringene"
                      onClick={async () => { if (await api().discardRecovery(r.dir)) refresh(); }}><Trash2 /></button>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {games === null ? (
            <p className="muted">Laster…</p>
          ) : games.length === 0 ? (
            <p className="muted">Ingen spill ennå. Lag et nytt, eller åpne en .imgquiz-fil.</p>
          ) : (
            <ul className="game-list">
              {games.map((g) => (
                <li key={g.file} className={g.exists ? '' : 'missing'}>
                  <button onClick={() => open(g.file)} title={g.file}>
                    <b>{g.title || "Uten navn"}</b>
                    <span>
                      {g.exists
                        ? `${g.images} bilder · ${g.characters} spillere · lagret ${fmtDate(g.modified)}`
                        : 'Finner ikke filen (flyttet eller slettet?)'}
                    </span>
                    <span className="path">{g.file}</span>
                  </button>
                  <button className="ghost" title="Fjern fra listen (filen slettes ikke)"
                    onClick={async () => { await api().removeRecent(g.file); refresh(); }}><X /></button>
                </li>
              ))}
            </ul>
          )}
          <div className="row">
            <button onClick={() => open()}><FolderOpen /> Åpne fil…</button>
          </div>
        </section>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- editor

type Tab = 'settings' | 'characters' | 'images';

function Editor({
  loaded,
  onClose,
  onPresent,
}: {
  loaded: LoadedGame;
  onClose: (g: GameFile) => void;
  onPresent: (g: GameFile) => void;
}) {
  const [game, setGame] = useState<GameFile>(loaded.game);
  const [tab, setTab] = useState<Tab>(loaded.game.images.length ? 'images' : 'settings');
  const [file, setFile] = useState(loaded.file);
  const [dirty, setDirty] = useState(loaded.dirty);
  const [busy, setBusy] = useState(false);
  const first = useRef(true);

  // Autosave to the working copy (debounced). Writing the .imgquiz file is "Lagre".
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    setDirty(true);
    const t = setTimeout(() => void api().saveGame(game), 400);
    return () => clearTimeout(t);
  }, [game]);

  const saveFile = async (saveAs: boolean) => {
    setBusy(true);
    try {
      const r = await api().saveFile(game, saveAs);
      if (r) {
        setFile(r.file);
        setDirty(false);
      }
    } finally {
      setBusy(false);
    }
  };
  const saveRef = useRef(saveFile);
  saveRef.current = saveFile;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        void saveRef.current(e.shiftKey);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const update: Update = (fn) => setGame((g) => fn(g));
  const problems = [
    !game.images.length && 'Legg til minst ett bilde',
    !game.characters.length && !game.settings.allowPlayerCharacters && 'Legg til minst én spiller, eller la spillerne lage sin egen figur',
  ].filter(Boolean) as string[];

  return (
    <div className="editor">
      <header className="topbar">
        <button className="ghost" onClick={() => onClose(game)} title="Lukk spillet (tilbake til start)"><ArrowLeft /></button>
        <div className="topbar-title" title={file ?? ''}>
          <b>{game.title || 'Uten navn'}</b>
          <span className={dirty ? 'unsaved' : 'muted'}>
            {busy ? 'Lagrer…' : !file ? 'Ikke lagret ennå' : dirty ? `Ulagrede endringer · ${baseName(file)}` : `Lagret · ${baseName(file)}`}
          </span>
        </div>
        <div className="save-btns">
          <button disabled={busy} onClick={() => saveFile(false)} title="Lagre (Ctrl+S)"><Save /> Lagre</button>
          <button disabled={busy} className="ghost" onClick={() => saveFile(true)} title="Lagre som (Ctrl+Shift+S)">Lagre som…</button>
        </div>
        <nav className="tabs">
          <button className={tab === 'settings' ? 'on' : ''} onClick={() => setTab('settings')}><Settings /> Innstillinger</button>
          <button className={tab === 'characters' ? 'on' : ''} onClick={() => setTab('characters')}><Users /> Spillere ({game.characters.length})</button>
          <button className={tab === 'images' ? 'on' : ''} onClick={() => setTab('images')}><Images /> Bilder ({game.images.length})</button>
        </nav>
        <button className="primary" disabled={problems.length > 0} title={problems.join('\n')} onClick={() => onPresent(game)}>
          <Play /> Start presentasjon
        </button>
      </header>
      <main className="tab-body">
        {tab === 'settings' && <SettingsTab game={game} update={update} />}
        {tab === 'characters' && <CharactersTab game={game} update={update} />}
        {tab === 'images' && <ImagesTab game={game} update={update} />}
      </main>
    </div>
  );
}

createRoot(document.getElementById('root')!).render(<App />);
