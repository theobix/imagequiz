import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import type { PublicGame, SessionState, Slide } from '../../shared/protocol';
import { filterLabel } from '../../shared/filters';
import { socket, useNow, useSession } from '../lib/socket';
import { api } from '../lib/api';
import { Avatar, mediaUrl } from '../components/Avatar';
import { playing } from '../lib/players';
import { StepCanvas } from '../components/StepCanvas';
import { theme as getTheme } from '../themes';

function SlideThumb({ slide, game, big }: { slide: Slide | null; game: PublicGame; big?: boolean }) {
  const cover = getTheme(game.theme).cover;
  if (!slide) return <div className="slide-thumb empty">—</div>;
  if (slide.kind === 'title') return <div className="slide-thumb text">Tittelside<br /><small>{game.title}</small></div>;
  if (slide.kind === 'end') return <div className="slide-thumb text">Resultater</div>;
  const img = game.images[slide.index];
  if (!img) return <div className="slide-thumb empty">—</div>;
  return (
    <div className="slide-thumb">
      <StepCanvas url={mediaUrl(img.file)!} filter={img.filter} seed={img.seed} focus={img.focus} zoomStart={img.zoomStart} step={slide.step} steps={game.settings.stepsPerImage}
        cover={cover} maxW={big ? 960 : 480} maxH={big ? 640 : 320} />
    </div>
  );
}

function slideLabel(s: Slide, game: PublicGame) {
  if (s.kind === 'title') return 'Tittelside';
  if (s.kind === 'end') return 'Resultater';
  const steps = game.settings.stepsPerImage;
  return `Bilde ${s.index + 1}/${game.images.length} · ${s.step >= steps ? 'Fasit' : `steg ${s.step + 1}/${steps}`} · ${filterLabel(game.images[s.index]?.filter ?? 'blur')}`;
}

export function Presenter({ onStop }: { onStop: () => void }) {
  const { state, connected } = useSession();
  const now = useNow(true, 200);
  const [qr, setQr] = useState('');

  useEffect(() => {
    if (state?.joinUrl) QRCode.toDataURL(state.joinUrl, { margin: 1, width: 240 }).then(setQr);
  }, [state?.joinUrl]);

  // Same keys as the presentation window, so either window can drive.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).tagName === 'INPUT') return;
      const k = e.key;
      if (['ArrowRight', 'PageDown', ' '].includes(k)) socket.emit('slide:next');
      else if (['ArrowLeft', 'PageUp'].includes(k)) socket.emit('slide:prev');
      else if (k === 'f' || k === 'F') socket.emit('slide:final');
      else if (k === 'n' || k === 'N') socket.emit('slide:nextImage');
      else if (k === 'r' || k === 'R') socket.emit('answer:correct');
      else if (k === 'w' || k === 'W') socket.emit('answer:wrong');
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  if (!state || !state.game) return <div className="center-msg">{connected ? 'Starter…' : 'Kobler til serveren…'}</div>;
  const game = state.game;
  const s = state.slide;
  const locked = game.characters.find((c) => c.id === state.lockedBy);
  const lockLeft = Math.max(0, Math.ceil((state.lockUntil - now) / 1000));
  const imgLeft = state.imageDeadline ? Math.max(0, Math.ceil((state.imageDeadline - now) / 1000)) : Math.ceil(state.imagePausedMs / 1000);
  const autoLeft = state.autoNextAt ? Math.max(0, Math.ceil((state.autoNextAt - now) / 1000)) : 0;
  const ranked = [...game.characters].sort((a, b) => (state.scores[b.id] ?? 0) - (state.scores[a.id] ?? 0));

  return (
    <div className="presenter">
      <header className="topbar">
        <div className="topbar-title">
          <b>{game.title}</b>
          <span className="live">● Presenterer</span>
        </div>
        <span className="spacer" />
        <button onClick={() => api().focusPresentation()}>Vis presentasjonen</button>
        <button className="danger" onClick={onStop} title="Avslutt presentasjonen (poengene nullstilles)">■ Avslutt</button>
      </header>

      <div className="presenter-grid">
        <section className="panel now">
          <h3>Nå: {slideLabel(s, game)}</h3>
          <SlideThumb slide={s} game={game} big />
          <div className="nav-buttons">
            <button onClick={() => socket.emit('slide:prevImage')} title="Forrige bilde">⏮</button>
            <button onClick={() => socket.emit('slide:prev')} title="Forrige steg (←)">◀ Forrige</button>
            <button className="primary big" onClick={() => socket.emit('slide:next')} title="Neste steg (→ / mellomrom)">Neste ▶</button>
            <button className="gold" disabled={s.kind !== 'image' || s.step >= game.settings.stepsPerImage} onClick={() => socket.emit('slide:final')} title="F">
              Hopp til fasit
            </button>
            <button onClick={() => socket.emit('slide:nextImage')} title="Neste bilde (N)">⏭</button>
          </div>
          <div className="timer-row">
            {game.settings.imageTimerSec && s.kind === 'image' && (
              <span className={`pill ${state.imageDeadline ? '' : 'paused'}`}>⏱ Bildetid {imgLeft}s{!state.imageDeadline && state.imagePausedMs ? ' (pause)' : ''}</span>
            )}
            {game.settings.autoStepSec && s.kind === 'image' && (
              state.autoPaused
                ? <button className="pill gold" onClick={() => socket.emit('auto:resume')}>⏸ Auto på pause – Fortsett</button>
                : <span className="pill">▶ Auto: neste om {autoLeft}s</span>
            )}
            {state.fastForward && <span className="pill green">⏩ Spoler til fasit…</span>}
          </div>
          <div className="jump">
            <label>
              Gå til bilde
              <select value={s.kind === 'image' ? s.index : ''} onChange={(e) => socket.emit('slide:goto', { index: Number(e.target.value) })}>
                <option value="" disabled>—</option>
                {game.images.map((img, i) => <option key={img.id} value={i}>{i + 1}. {img.name}</option>)}
              </select>
            </label>
            <button onClick={() => socket.emit('slide:title')}>Tittelside</button>
          </div>
        </section>

        <section className={`panel buzz-panel ${locked ? 'active' : ''}`} style={locked ? { ['--c' as string]: locked.color } : undefined}>
          {locked ? (
            <>
              <div className="buzz-who">
                <Avatar look={locked} crop="head" className="buzz-avatar" />
                <div>
                  <div className="buzz-name">{locked.name} buzzet!</div>
                  <div className="muted">
                    {game.settings.answerTimerSec ? `${lockLeft}s igjen å svare` : 'Buzzerne er låst til du velger Riktig, Feil eller Fortsett'}
                  </div>
                </div>
              </div>
              <div className="answer-buttons">
                <button className="green big" onClick={() => socket.emit('answer:correct')} title="R">✔ Riktig (+1)</button>
                <button className="red big" onClick={() => socket.emit('answer:wrong')} title="W">✖ Feil</button>
              </div>
            </>
          ) : (
            <div className="buzz-idle">
              <b>Buzzerne er {s.kind === 'image' && s.step < game.settings.stepsPerImage ? 'åpne' : 'stengt'}</b>
              <span className="muted">
                {state.buzzedThisRound.length} av {playing(state).length} har buzzet på dette bildet
              </span>
            </div>
          )}
          <div className="row">
            <button onClick={() => socket.emit('round:reset')}>🔔 Ny runde (alle kan buzze)</button>
          </div>
        </section>

        <section className="panel scores-panel">
          <h3>Poeng og mobiler</h3>
          <ul className="score-list">
            {ranked.map((c) => {
              const taken = state.taken.includes(c.id);
              const online = state.online.includes(c.id);
              const used = state.buzzedThisRound.includes(c.id);
              return (
                <li key={c.id} style={{ ['--c' as string]: c.color }}>
                  <Avatar look={c} crop="head" className="score-avatar" />
                  <div className="score-info">
                    <b>{c.name}</b>
                    <small className={online ? 'ok' : taken ? 'warn' : 'muted'}>
                      {online ? '📱 tilkoblet' : taken ? '📱 frakoblet' : 'ingen mobil'}
                      {used && ' · 🔕 brukt'}
                    </small>
                  </div>
                  <button onClick={() => socket.emit('score:add', { characterId: c.id, delta: -1 })}>−</button>
                  <span className="score-num">{state.scores[c.id] ?? 0}</span>
                  <button onClick={() => socket.emit('score:add', { characterId: c.id, delta: 1 })}>＋</button>
                  <div className="score-more">
                    {used && <button title="Gi ny sjanse" onClick={() => socket.emit('round:resetPlayer', { characterId: c.id })}>↺ Ny sjanse</button>}
                    {taken && <button title="Frigjør karakteren så en annen mobil kan velge den" onClick={() => socket.emit('claim:release', { characterId: c.id })}>Frigjør</button>}
                    <button title="Test buzz-animasjonen" onClick={() => socket.emit('test:buzz', { characterId: c.id })}>Test</button>
                  </div>
                </li>
              );
            })}
          </ul>
          <div className="row">
            <button onClick={() => socket.emit('scores:toggle')}>{state.showScores ? 'Skjul' : 'Vis'} poengtavle</button>
            <button onClick={() => socket.emit('qr:toggle')}>{state.showQr ? 'Skjul' : 'Vis'} QR i hjørnet</button>
            <button className="danger" onClick={() => confirm('Nullstille alle poeng?') && socket.emit('score:resetAll')}>Nullstill poeng</button>
          </div>
        </section>

        <section className="panel join-panel">
          {qr && <img src={qr} alt="" />}
          <div>
            <b>Mobiler blir med på</b>
            <div className="join-url">{state.joinUrl}</div>
            <small className="muted">Samme Wi-Fi som PC-en. Én mobil per spiller.</small>
            {state.joinUrl.startsWith('https') && (
              <p className="help">
                Første gang viser mobilen «Tilkoblingen er ikke privat»: trykk <b>Avansert</b> → <b>Fortsett</b>.
                Det er trygt – adressen er denne PC-en, som har sitt eget sertifikat.
              </p>
            )}
            <p className="help">Taster: → neste · ← forrige · F fasit · N neste bilde · R riktig · W feil</p>
          </div>
        </section>
      </div>
    </div>
  );
}

export type { SessionState };
