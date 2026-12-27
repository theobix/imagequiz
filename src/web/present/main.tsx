import { ChevronRight, CircleCheck, Crown, LoaderCircle, Pause, Play, Smartphone } from 'lucide-react';
import { createRoot } from 'react-dom/client';
import { useCallback, useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import type { Character } from '../../shared/game';
import type { PublicGame, SessionState } from '../../shared/protocol';
import { socket, useBuzzed, useNow, useSession } from '../lib/socket';
import { playing } from '../lib/players';
import { Avatar, mediaUrl } from '../components/Avatar';
import { Snow } from '../components/Snow';
import { StepCanvas, getSource } from '../components/StepCanvas';
import { renderStep } from '../filters/engine';

const scratch = document.createElement('canvas');

type SlideImage = PublicGame['images'][number];

/**
 * Prepare a step ahead of time: decode the photo (cached, see getSource) and run the effect
 * once, which fills the effect's own caches (noise maps, Turing patterns). Then showing it later
 * is instant.
 */
function warm(im: SlideImage | undefined, step: number, steps: number, cover: Theme['cover']) {
  if (!im || step > steps) return Promise.resolve();
  return getSource(mediaUrl(im.file)!, 1920, 1080)
    .then((s) => renderStep(s, { filter: im.filter, seed: im.seed, focus: im.focus, zoomStart: im.zoomStart, step, steps, cover }, scratch))
    .catch(() => {});
}
import { theme as getTheme, Theme } from '../themes';
import { BuzzBurst } from './BuzzBurst';
import { playBuzzSound, playTick } from './sound';
import { useT } from '../lib/i18n';
import { Rich } from '../components/Rich';
import './present.css';
import '../lib/icons.css';

const BURST_MS = 3000;

function useQr(url: string, dark: string) {
  const [src, setSrc] = useState('');
  useEffect(() => {
    if (url) QRCode.toDataURL(url, { margin: 1, width: 600, color: { dark, light: '#ffffff' } }).then(setSrc);
  }, [url, dark]);
  return src;
}

const shortUrl = (url: string) => url.replace(/^http:\/\//, '').replace(/\/$/, '');

// ---------------------------------------------------------------- decorations

function Lights() {
  return (
    <div className="lights">
      {Array.from({ length: 24 }, (_, i) => (
        <span key={i} style={{ animationDelay: `${(i % 3) * 0.15}s` }} />
      ))}
    </div>
  );
}

function Tree({ side }: { side: 'left' | 'right' }) {
  const ornaments = [
    [100, 95, '#ffd54f'], [80, 140, '#e53935'], [125, 150, '#42a5f5'], [60, 195, '#ffd54f'],
    [105, 200, '#e53935'], [145, 205, '#ffd54f'], [45, 250, '#42a5f5'], [95, 255, '#ffd54f'], [150, 255, '#e53935'],
  ] as const;
  return (
    <svg className={`tree tree-${side}`} viewBox="0 0 200 340">
      <rect x="88" y="270" width="24" height="34" fill="#5d4037" />
      <path d="M100 30 L150 110 L128 110 L170 180 L140 180 L190 270 L10 270 L60 180 L30 180 L72 110 L50 110 Z" fill="#1b5e20" />
      <path d="M100 30 L150 110 L128 110 L170 180 L140 180 L190 270 L100 270 Z" fill="#2e7d32" />
      <path d="M100 8 l6 14 15 1 -12 9 4 15 -13 -8 -13 8 4 -15 -12 -9 15 -1 Z" fill="#ffd54f" />
      {ornaments.map(([x, y, c], i) => <circle key={i} cx={x} cy={y} r="7" fill={c} className="ornament" style={{ animationDelay: `${i * 0.2}s` }} />)}
      <rect x="20" y="290" width="46" height="40" fill="#c62828" /><rect x="39" y="290" width="8" height="40" fill="#ffd54f" />
      <rect x="130" y="300" width="50" height="30" fill="#1565c0" /><rect x="151" y="300" width="8" height="30" fill="#fff" />
    </svg>
  );
}

// ---------------------------------------------------------------- slides

function TitleSlide({ game, state, theme }: { game: PublicGame; state: SessionState; theme: Theme }) {
  const qr = useQr(state.joinUrl, theme.cardTo);
  const t = useT();
  // The first images get ready while everyone is joining.
  const steps = game.settings.stepsPerImage;
  useEffect(() => {
    let alive = true;
    void (async () => {
      for (let i = 0; i < 2 && alive; i++) await warm(game.images[i], 0, steps, theme.cover);
    })();
    return () => {
      alive = false;
    };
  }, [game.images, steps, theme]);
  return (
    <div className="title-slide">
      <div className="sunburst" />
      {theme.trees && <Tree side="left" />}
      {theme.trees && <Tree side="right" />}
      <div className="title-row">
        <div className="title-card">
          <h1>{game.title || t.common.appName}</h1>
          {game.subtitle && <h2>{game.subtitle}</h2>}
        </div>
        <div className="title-qr">
          <div className="qr-title">{t.projector.join} <Smartphone /></div>
          {qr && <img src={qr} alt="" />}
          <div className="qr-url">{shortUrl(state.joinUrl)}</div>
          {state.joinUrl.startsWith('https') && (
            // The PC's own certificate: phones warn the first time.
            <div className="qr-help">
              <Rich text={t.projector.certQ} /><br />
              <Rich text={t.projector.certA} />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function ImageSlide({ game, state, theme }: { game: PublicGame; state: SessionState; theme: Theme }) {
  const slide = state.slide as Extract<SessionState['slide'], { kind: 'image' }>;
  const img = game.images[slide.index];
  const steps = game.settings.stepsPerImage;
  // Prepare the next step and the next two images early (decode + slow effects like Turing),
  // so switching is instant. One at a time, after the current step has had time to draw.
  useEffect(() => {
    let alive = true;
    const t = window.setTimeout(async () => {
      if (slide.step < steps) await warm(game.images[slide.index], slide.step + 1, steps, theme.cover);
      if (alive) await warm(game.images[slide.index + 1], 0, steps, theme.cover);
      if (alive) await warm(game.images[slide.index + 2], 0, steps, theme.cover);
    }, 300);
    return () => {
      alive = false;
      window.clearTimeout(t);
    };
  }, [slide.index, slide.step, game.images, steps, theme]);
  if (!img) return null;
  const final = slide.step >= steps;
  return (
    <ImageSlideView img={img} final={final} slide={slide} steps={steps} total={game.images.length} cover={theme.cover} />
  );
}

function ImageSlideView({ img, final, slide, steps, total, cover }: {
  img: PublicGame['images'][number];
  final: boolean;
  slide: Extract<SessionState['slide'], { kind: 'image' }>;
  steps: number;
  total: number;
  cover: Theme['cover'];
}) {
  const t = useT();
  return (
    <div className="image-slide">
      <PhotoBox key={img.id} img={img} final={final} step={slide.step} steps={steps} cover={cover} />
      <div className="counter">
        {t.projector.counter(slide.index + 1, total)}
      </div>
      <div className="steps">
        {Array.from({ length: steps + 1 }, (_, i) => <i key={i} className={i <= slide.step ? 'on' : ''} />)}
      </div>
      {!final && (
        <button className="final-btn" onClick={() => socket.emit('slide:final')} title={`${t.presenter.skipToAnswer} (F)`}>
          {t.common.answer} <ChevronRight />
        </button>
      )}
      {final && <div className="final-badge">{t.common.answer}</div>}
    </div>
  );
}

/** The photo, with a spinner until its first step has been drawn. */
function PhotoBox({ img, final, step, steps, cover }: { img: SlideImage; final: boolean; step: number; steps: number; cover: Theme['cover'] }) {
  const [ready, setReady] = useState(false);
  return (
    <div className={`photo-box ${final ? 'final' : ''} ${ready ? '' : 'loading'}`}>
      <StepCanvas url={mediaUrl(img.file)!} filter={img.filter} seed={img.seed} focus={img.focus} zoomStart={img.zoomStart} step={step} steps={steps}
        cover={cover} className="photo" onReady={() => setReady(true)} />
      {!ready && <div className="photo-loading"><LoaderCircle /></div>}
    </div>
  );
}

function EndSlide({ game, state }: { game: PublicGame; state: SessionState }) {
  const ranked = [...playing(state)].sort((a, b) => (state.scores[b.id] ?? 0) - (state.scores[a.id] ?? 0));
  const best = state.scores[ranked[0]?.id] ?? 0;
  const t = useT();
  return (
    <div className="end-slide">
      <div className="sunburst" />
      <h1>{t.presenter.results}</h1>
      <div className="podium">
        {ranked.map((c, i) => {
          const s = state.scores[c.id] ?? 0;
          const winner = s === best && best > 0;
          return (
            <div key={c.id} className={`podium-col ${winner ? 'winner' : ''}`} style={{ animationDelay: `${(ranked.length - i) * 0.4}s` }}>
              <Avatar look={c} pose={winner ? 'celebrate' : 'idle'} className="podium-avatar" />
              <div className="podium-bar" style={{ background: c.color, height: `${8 + (best ? (s / best) * 30 : 0)}vh` }}>
                <b>{s}</b>
                <span>{c.name}</span>
              </div>
              {winner && <div className="crown"><Crown /></div>}
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- overlays

function Countdown({ deadline, pausedMs, total, label }: { deadline: number; pausedMs: number; total: number; label: string }) {
  const now = useNow(deadline > 0, 100);
  const left = deadline ? Math.max(0, deadline - now) : pausedMs;
  const sec = Math.ceil(left / 1000);
  const lastTick = useRef(0);
  useEffect(() => {
    if (deadline && sec <= 5 && sec !== lastTick.current) {
      lastTick.current = sec;
      playTick(sec === 0);
    }
  }, [sec, deadline]);
  if (!deadline && !pausedMs) return null;
  const frac = total ? left / (total * 1000) : 0;
  return (
    <div className={`countdown ${sec <= 5 ? 'urgent' : ''} ${deadline ? '' : 'paused'}`} title={label}>
      <svg viewBox="0 0 100 100">
        <circle cx="50" cy="50" r="44" className="track" />
        <circle cx="50" cy="50" r="44" className="bar" style={{ strokeDashoffset: 276.5 * (1 - frac) }} />
      </svg>
      <span>{sec}</span>
    </div>
  );
}

function AnswerBanner({ character, state, game }: { character: Character; state: SessionState; game: PublicGame }) {
  const now = useNow(true, 100);
  const left = Math.max(0, state.lockUntil - now);
  const total = (game.settings.answerTimerSec ?? 1) * 1000;
  const t = useT();
  return (
    <div className="answer-banner" style={{ ['--c' as string]: character.color }}>
      <Avatar look={character} crop="head" className="answer-avatar" />
      <div>
        <div className="answer-name">{t.projector.answering(character.name)}</div>
        {game.settings.answerTimerSec && (
          <div className="answer-bar"><i style={{ width: `${(left / total) * 100}%` }} /></div>
        )}
      </div>
      {game.settings.answerTimerSec && <b className="answer-sec">{Math.ceil(left / 1000)}</b>}
    </div>
  );
}

function Scoreboard({ game, state }: { game: PublicGame; state: SessionState }) {
  const chars = playing(state);
  const n = Math.max(1, chars.length);
  return (
    <div className={`scoreboard ${state.showScores ? '' : 'hidden'}`} style={{ ['--w' as string]: `${Math.min(17, 92 / n)}vw` }}>
      {chars.map((c) => {
        const active = state.lockedBy === c.id;
        const used = state.buzzedThisRound.includes(c.id);
        const score = state.scores[c.id] ?? 0;
        return (
          <div key={c.id} className={`card ${active ? 'active' : ''} ${used && !active ? 'used' : ''}`} style={{ ['--c' as string]: c.color }}>
            <Avatar look={c} pose="idle" crop="head" className="card-avatar" />
            <div className="card-text">
              <div className="card-name">{c.name}</div>
              <div className="card-score" key={score}>{score}</div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

function CornerQr({ url, theme }: { url: string; theme: Theme }) {
  const src = useQr(url, theme.cardTo);
  return (
    <div className="qr">
      {src && <img src={src} alt="" />}
      <div className="qr-url">{shortUrl(url)}</div>
    </div>
  );
}

// ---------------------------------------------------------------- app

function App() {
  const { state } = useSession();
  const t = useT();
  const [burst, setBurst] = useState<{ id: string; key: number } | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const game = state?.game ?? null;
  const theme = getTheme(game?.theme);
  const bellsRef = useRef(theme.bells);
  bellsRef.current = theme.bells;

  const onBuzz = useCallback(({ characterId }: { characterId: string }) => {
    setBurst({ id: characterId, key: Date.now() });
    playBuzzSound(bellsRef.current);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setBurst(null), BURST_MS);
  }, []);
  useBuzzed(onBuzz);

  // Clicker / keyboard control.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const k = e.key;
      if (['ArrowRight', 'PageDown', ' ', 'Enter'].includes(k)) socket.emit('slide:next');
      else if (['ArrowLeft', 'PageUp', 'Backspace'].includes(k)) socket.emit('slide:prev');
      else if (k === 'f' || k === 'F' || k === 'End') socket.emit('slide:final');
      else if (k === 'n' || k === 'N' || k === 'ArrowDown') socket.emit('slide:nextImage');
      else if (k === 'ArrowUp') socket.emit('slide:prevImage');
      else if (k === 'q' || k === 'Q') socket.emit('qr:toggle');
      else if (k === 's' || k === 'S') socket.emit('scores:toggle');
      else if (k === 'Home') socket.emit('slide:title');
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    const r = document.documentElement.style;
    r.setProperty('--bg', theme.bg);
    r.setProperty('--glow', theme.glow);
    r.setProperty('--accent', theme.accent);
    r.setProperty('--card-from', theme.cardFrom);
    r.setProperty('--card-to', theme.cardTo);
    r.setProperty('--card-border', theme.cardBorder);
    document.body.dataset.theme = theme.id;
  }, [theme]);

  if (!state || !game || !state.presenting) {
    return <div className="waiting">{t.projector.waiting}</div>;
  }
  const slide = state.slide;
  const locked = state.lockedBy ? game.characters.find((c) => c.id === state.lockedBy) : undefined;
  const burstChar = burst ? game.characters.find((c) => c.id === burst.id) : undefined;

  return (
    <>
      {theme.snow && <Snow count={60} />}
      {theme.lights && slide.kind === 'title' && <Lights />}
      {slide.kind === 'title' && <TitleSlide game={game} state={state} theme={theme} />}
      {slide.kind === 'image' && <ImageSlide game={game} state={state} theme={theme} />}
      {slide.kind === 'end' && <EndSlide game={game} state={state} />}

      {slide.kind === 'image' && (
        <div className="timers">
          <Countdown deadline={state.imageDeadline} pausedMs={state.imagePausedMs} total={game.settings.imageTimerSec ?? 0} label={t.settings.imageTime} />
          {(state.autoNextAt > 0 || state.autoPaused) && (
            <div className={`auto-chip ${state.autoPaused ? 'paused' : ''}`}>{state.autoPaused ? <><Pause /> Auto</> : <><Play /> Auto</>}</div>
          )}
        </div>
      )}
      {state.fastForward && (
        <div className="correct-badge"><CircleCheck /> {t.projector.correct}{game.settings.scoring === 'early' && state.awarded ? ` +${state.awarded}` : ''}</div>
      )}
      {locked && !burstChar && slide.kind === 'image' && <AnswerBanner character={locked} state={state} game={game} />}
      {state.showQr && slide.kind === 'image' && <CornerQr url={state.joinUrl} theme={theme} />}
      {slide.kind !== 'end' && <Scoreboard game={game} state={state} />}
      {burstChar && <BuzzBurst key={burst!.key} character={burstChar} theme={theme} />}
    </>
  );
}

createRoot(document.getElementById('root')!).render(<App />);
