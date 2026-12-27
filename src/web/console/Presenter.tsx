import { ArrowLeft, ArrowRight, BellOff, BellRing, Check, ChevronLeft, ChevronRight, Circle, FastForward, Minus, Pause, Play, Plus, RotateCcw, SkipBack, SkipForward, Smartphone, Square, Timer, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import type { PublicGame, SessionState, Slide } from '../../shared/protocol';
import { pointsFor } from '../../shared/game';
import { socket, useNow, useSession } from '../lib/socket';
import { api } from '../lib/api';
import { Avatar, mediaUrl } from '../components/Avatar';
import { playing } from '../lib/players';
import { StepCanvas } from '../components/StepCanvas';
import { theme as getTheme } from '../themes';
import { getT, useT } from '../lib/i18n';
import { Rich } from '../components/Rich';

function SlideThumb({ slide, game, big }: { slide: Slide | null; game: PublicGame; big?: boolean }) {
  const cover = getTheme(game.theme).cover;
  const t = useT();
  if (!slide) return <div className="slide-thumb empty">—</div>;
  if (slide.kind === 'title') return <div className="slide-thumb text">{t.presenter.titleSlide}<br /><small>{game.title}</small></div>;
  if (slide.kind === 'end') return <div className="slide-thumb text">{t.presenter.results}</div>;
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
  const t = getT();
  if (s.kind === 'title') return t.presenter.titleSlide;
  if (s.kind === 'end') return t.presenter.results;
  const steps = game.settings.stepsPerImage;
  return t.presenter.slideLabel(s.index + 1, game.images.length, s.step >= steps ? t.common.answer : t.presenter.stepLower(s.step + 1, steps), t.filters[game.images[s.index]?.filter ?? 'blur']);
}

export function Presenter({ onStop }: { onStop: () => void }) {
  const { state, connected } = useSession();
  const now = useNow(true, 200);
  const [qr, setQr] = useState('');
  const t = useT();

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

  if (!state || !state.game) return <div className="center-msg">{connected ? t.presenter.starting : t.presenter.connecting}</div>;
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
          <span className="live"><Circle className="live-dot" /> {t.presenter.live}</span>
        </div>
        <span className="spacer" />
        <button onClick={() => api().focusPresentation()}>{t.presenter.showPresentation}</button>
        <button className="danger" onClick={onStop} title={t.presenter.endTitle}><Square /> {t.presenter.end}</button>
      </header>

      <div className="presenter-grid">
        <section className="panel now">
          <h3>{t.presenter.now(slideLabel(s, game))}</h3>
          <SlideThumb slide={s} game={game} big />
          <div className="nav-buttons">
            <button onClick={() => socket.emit('slide:prevImage')} title={t.presenter.prevImage}><SkipBack /></button>
            <button onClick={() => socket.emit('slide:prev')} title={t.presenter.prevStepTitle}><ChevronLeft /> {t.presenter.prev}</button>
            <button className="primary big" onClick={() => socket.emit('slide:next')} title={t.presenter.nextStepTitle}>{t.common.next} <ChevronRight /></button>
            <button className="gold" disabled={s.kind !== 'image' || s.step >= game.settings.stepsPerImage} onClick={() => socket.emit('slide:final')} title="F">
              {t.presenter.skipToAnswer}
            </button>
            <button onClick={() => socket.emit('slide:nextImage')} title={t.presenter.nextImageTitle}><SkipForward /></button>
          </div>
          <div className="timer-row">
            {game.settings.imageTimerSec && s.kind === 'image' && (
              <span className={`pill ${state.imageDeadline ? '' : 'paused'}`}><Timer /> {t.presenter.imageTime(imgLeft, !state.imageDeadline && !!state.imagePausedMs)}</span>
            )}
            {game.settings.autoStepSec && s.kind === 'image' && (
              state.autoPaused
                ? <button className="pill gold" onClick={() => socket.emit('auto:resume')}><Pause /> {t.presenter.autoPaused}</button>
                : <span className="pill"><Play /> {t.presenter.autoNext(autoLeft)}</span>
            )}
            {state.fastForward && <span className="pill green"><FastForward /> {t.presenter.fastForward}</span>}
          </div>
          <div className="jump">
            <label>
              {t.presenter.goTo}
              <select value={s.kind === 'image' ? s.index : ''} onChange={(e) => socket.emit('slide:goto', { index: Number(e.target.value) })}>
                <option value="" disabled>—</option>
                {game.images.map((img, i) => <option key={img.id} value={i}>{i + 1}. {img.name}</option>)}
              </select>
            </label>
            <button onClick={() => socket.emit('slide:title')}>{t.presenter.titleSlide}</button>
          </div>
        </section>

        <section className={`panel buzz-panel ${locked ? 'active' : ''}`} style={locked ? { ['--c' as string]: locked.color } : undefined}>
          {locked ? (
            <>
              <div className="buzz-who">
                <Avatar look={locked} crop="head" className="buzz-avatar" />
                <div>
                  <div className="buzz-name">{t.presenter.buzzed(locked.name)}</div>
                  <div className="muted">
                    {game.settings.answerTimerSec ? t.presenter.secondsLeft(lockLeft) : t.presenter.lockedManual}
                  </div>
                </div>
              </div>
              <div className="answer-buttons">
                <button className="green big" onClick={() => socket.emit('answer:correct')} title="R">
                  <Check /> {t.presenter.correct(pointsFor(game.settings, s.kind === 'image' ? s.step : 0))}
                </button>
                <button className="red big" onClick={() => socket.emit('answer:wrong')} title="W"><X /> {t.presenter.wrong}</button>
              </div>
            </>
          ) : (
            <div className="buzz-idle">
              <b>{s.kind === 'image' && s.step < game.settings.stepsPerImage ? t.presenter.buzzersOpen : t.presenter.buzzersClosed}</b>
              <span className="muted">
                {t.presenter.buzzedCount(state.buzzedThisRound.length, playing(state).length)}
              </span>
            </div>
          )}
          <div className="row">
            <button onClick={() => socket.emit('round:reset')}><BellRing /> {t.presenter.newRound}</button>
          </div>
        </section>

        <section className="panel scores-panel">
          <h3>{t.presenter.scoresAndPhones}</h3>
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
                      {online || taken ? <Smartphone /> : null} {online ? t.presenter.connected : taken ? t.presenter.disconnected : t.presenter.noPhone}
                      {used && <> · <BellOff /> {t.presenter.used}</>}
                    </small>
                  </div>
                  <button onClick={() => socket.emit('score:add', { characterId: c.id, delta: -1 })}><Minus /></button>
                  <span className="score-num">{state.scores[c.id] ?? 0}</span>
                  <button onClick={() => socket.emit('score:add', { characterId: c.id, delta: 1 })}><Plus /></button>
                  <div className="score-more">
                    {used && <button title={t.presenter.newChance} onClick={() => socket.emit('round:resetPlayer', { characterId: c.id })}><RotateCcw /> {t.presenter.newChance}</button>}
                    <button title={t.presenter.testTitle} onClick={() => socket.emit('test:buzz', { characterId: c.id })}>{t.presenter.test}</button>
                  </div>
                </li>
              );
            })}
          </ul>
          <div className="row">
            <button onClick={() => socket.emit('scores:toggle')}>{state.showScores ? t.presenter.hideScores : t.presenter.showScores}</button>
            <button onClick={() => socket.emit('qr:toggle')}>{state.showQr ? t.presenter.hideQr : t.presenter.showQr}</button>
            <button className="danger" onClick={() => confirm(t.presenter.confirmReset) && socket.emit('score:resetAll')}>{t.presenter.resetScores}</button>
          </div>
        </section>

        <section className="panel join-panel">
          {qr && <img src={qr} alt="" />}
          <div>
            <b>{t.presenter.phonesJoin}</b>
            <div className="join-url">{state.joinUrl}</div>
            <small className="muted">{t.presenter.sameWifi}</small>
            {state.joinUrl.startsWith('https') && (
              <p className="help"><Rich text={t.presenter.certHelp} /></p>
            )}
            <p className="help">{t.presenter.keys} <ArrowRight /> {t.presenter.keyNext} · <ArrowLeft /> {t.presenter.keyPrev} · {t.presenter.keyLetters}</p>
          </div>
        </section>
      </div>
    </div>
  );
}

export type { SessionState };
