import express from 'express';
import fs from 'fs';
import http from 'http';
import https from 'https';
import net from 'net';
import os from 'os';
import path from 'path';
import { Server, Socket } from 'socket.io';
import type { Character, GameFile } from '../shared/game';
import { MAX_CHARACTERS, pointsFor, sanitizeCharacter, uid } from '../shared/game';
import { BODIES, HEADWEAR, ITEMS } from '../shared/avatar-parts';
import { CharacterSaveResult, ClientToServer, PORT, PublicGame, ServerToClient, SessionState, Slide } from '../shared/protocol';
import { loadTls } from './tls';

const ROOT = path.join(__dirname, '..', '..');
const STATIC_DIR = path.join(ROOT, 'dist-web');
const FAST_FORWARD_MS = 250;
/** Length of the buzz animation on the projector (present/main.tsx). */
const BURST_MS = 3000;

export function getLanIp(): string {
  const candidates: string[] = [];
  for (const [name, addrs] of Object.entries(os.networkInterfaces())) {
    for (const a of addrs ?? []) {
      if (a.family !== 'IPv4' || a.internal) continue;
      // Skip virtual adapters (WSL, Hyper-V, VirtualBox, VMware) where we can tell.
      if (/vEthernet|VirtualBox|VMware|WSL|Loopback/i.test(name)) continue;
      candidates.push(a.address);
    }
  }
  return (
    candidates.find((ip) => ip.startsWith('192.168.')) ??
    candidates.find((ip) => ip.startsWith('10.')) ??
    candidates[0] ??
    'localhost'
  );
}

function isLocal(socket: Socket): boolean {
  const a = socket.handshake.address;
  return a === '127.0.0.1' || a === '::1' || a === '::ffff:127.0.0.1';
}

export interface GameServer {
  joinUrl: string;
  /** Folder whose images/faces are served under /media. */
  setGameDir(dir: string | null): void;
  /**
   * Start presenting. Scores, and characters made on phones, only live for this presentation:
   * they are never written to the game.
   */
  startPresentation(game: GameFile): void;
  stopPresentation(): void;
  /** How phones' face photos get their AI cutout (the PC app runs the model; null = not available). */
  setSegmenter(fn: Segmenter | null): void;
}

/** Image data URL in → { mask PNG data URL (same size), box } or null if no head was found. */
export type Segmenter = (dataUrl: string) => Promise<{ mask: string; box: { top: number; bottom: number; cx: number } } | null>;

/** Requests from this PC itself (console, presentation, hidden cutout window). */
function fromThisPc(addr: string | undefined): boolean {
  return addr === '127.0.0.1' || addr === '::1' || addr === '::ffff:127.0.0.1';
}

/**
 * Starts the game server. Phones use HTTPS (with a self-signed certificate kept in `certDir`),
 * because browsers only give a page the camera on a secure page. One port serves both:
 * encrypted connections go to HTTPS; plain http from this PC is served as-is (localhost already
 * counts as secure), and plain http from a phone is redirected to https.
 */
export async function startServer(certDir: string, port = Number(process.env.GAME_PORT) || PORT): Promise<GameServer> {
  const tls = await loadTls(certDir);
  const app = express();
  let mediaStatic: express.Handler | null = null;
  let gameDir: string | null = null;
  app.use('/media', (req, res, next) => (mediaStatic ? mediaStatic(req, res, next) : res.status(404).end()));
  // Pages are always fetched fresh (a phone that kept an old page would ask for script files a
  // newer build has removed, and show only the background). Hashed assets can be cached forever.
  app.use(
    express.static(STATIC_DIR, {
      setHeaders(res, file) {
        if (file.endsWith('.html')) res.setHeader('Cache-Control', 'no-cache');
        else if (file.includes(`${path.sep}assets${path.sep}`)) res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      },
    }),
  );
  // Socket.IO and the pages live on `main`; the plain-http side hands requests to it (or redirects).
  const main = tls ? https.createServer({ key: tls.key, cert: tls.cert }, app) : http.createServer(app);
  const plain = tls
    ? http.createServer((req, res) => {
        if (fromThisPc(req.socket.remoteAddress)) {
          main.emit('request', req, res);
        } else {
          res.writeHead(301, { Location: `https://${req.headers.host ?? `${getLanIp()}:${port}`}${req.url ?? '/'}` });
          res.end();
        }
      })
    : null;
  plain?.on('upgrade', (req, sock, head) => {
    if (fromThisPc(req.socket.remoteAddress)) main.emit('upgrade', req, sock, head);
    else sock.destroy();
  });
  const io = new Server<ClientToServer, ServerToClient>(main);

  const state: SessionState = {
    presenting: false,
    game: null,
    slide: { kind: 'title' },
    scores: {},
    lockedBy: null,
    lockUntil: 0,
    buzzedThisRound: [],
    phoneMade: [],
    round: 1,
    taken: [],
    online: [],
    imageDeadline: 0,
    imagePausedMs: 0,
    autoNextAt: 0,
    autoPaused: false,
    fastForward: false,
    showQr: false,
    showScores: true,
    joinUrl: `${tls ? 'https' : 'http'}://${getLanIp()}:${port}/`,
  };

  /** characterId -> clientId of the phone holding it */
  const claims = new Map<string, string>();
  /** clientId -> connected sockets */
  const clients = new Map<string, Set<Socket>>();
  /** characterId -> clientId of the phone that created it (this presentation only) */
  const creators = new Map<string, string>();
  /** clientId -> face files that phone uploaded (it may only use its own) */
  const uploads = new Map<string, Set<string>>();
  const MAX_UPLOADS = 30;
  const PART_IDS = { bodies: BODIES.map((b) => b.id), headwear: HEADWEAR.map((h) => h.id), items: ITEMS.map((i) => i.id) };
  const canCreate = () => !!state.presenting && !!state.game?.settings.allowPlayerCharacters && !!gameDir;
  const isConnected = (clientId: string) => (clients.get(clientId)?.size ?? 0) > 0;

  // AI cutout for phones: they send a downscaled photo, the PC runs the model and returns the mask.
  let segmenter: Segmenter | null = null;
  let segmentQueue: Promise<unknown> = Promise.resolve();
  app.post('/api/segment', express.json({ limit: '6mb' }), async (req, res) => {
    const { clientId, dataUrl } = (req.body ?? {}) as { clientId?: unknown; dataUrl?: unknown };
    if (!segmenter) return res.status(503).json({ error: 'AI-utklipp er ikke tilgjengelig.' });
    if (!canCreate()) return res.status(403).json({ error: 'Spillet tillater ikke egne figurer nå.' });
    if (typeof clientId !== 'string' || !isConnected(clientId)) return res.status(403).json({ error: 'Ikke koblet til spillet.' });
    if (typeof dataUrl !== 'string' || !/^data:image\/(jpeg|png|webp);base64,/.test(dataUrl)) return res.status(400).json({ error: 'Ugyldig bilde.' });
    // One at a time: the model runs in a single hidden window.
    const run = segmentQueue.then(() => segmenter!(dataUrl));
    segmentQueue = run.catch(() => {});
    try {
      const result = await run;
      res.json({ result });
    } catch (e) {
      console.warn('segment failed', e);
      res.status(500).json({ error: 'AI-utklipp feilet.' });
    }
  });

  // Face photos from phones (512 px PNG data URL, made by the face editor on the phone).
  app.post('/api/face', express.json({ limit: '3mb' }), (req, res) => {
    const { clientId, dataUrl } = (req.body ?? {}) as { clientId?: unknown; dataUrl?: unknown };
    if (!canCreate()) return res.status(403).json({ error: 'Spillet tillater ikke egne figurer nå.' });
    if (typeof clientId !== 'string' || !isConnected(clientId)) return res.status(403).json({ error: 'Ikke koblet til spillet.' });
    if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/png;base64,')) return res.status(400).json({ error: 'Ugyldig bilde.' });
    const mine = uploads.get(clientId) ?? new Set<string>();
    if (mine.size >= MAX_UPLOADS) return res.status(429).json({ error: 'For mange bilder.' });
    const buf = Buffer.from(dataUrl.slice('data:image/png;base64,'.length), 'base64');
    // Must really be a PNG.
    if (buf.length < 100 || buf.readUInt32BE(0) !== 0x89504e47) return res.status(400).json({ error: 'Ugyldig bilde.' });
    const rel = `faces/p-${uid('f').slice(1)}.png`;
    fs.mkdirSync(path.join(gameDir!, 'faces'), { recursive: true });
    fs.writeFileSync(path.join(gameDir!, rel), buf);
    mine.add(rel);
    uploads.set(clientId, mine);
    res.json({ face: rel });
  });

  const timers: Record<'lock' | 'auto' | 'image' | 'ff', NodeJS.Timeout | null> = {
    lock: null,
    auto: null,
    image: null,
    ff: null,
  };
  const clear = (k: keyof typeof timers) => {
    if (timers[k]) clearTimeout(timers[k]!);
    timers[k] = null;
  };

  // ---------------------------------------------------------------- helpers
  const game = () => state.game;
  const steps = () => state.game?.settings.stepsPerImage ?? 10;
  const imageCount = () => state.game?.images.length ?? 0;
  const isImage = (s: Slide): s is Extract<Slide, { kind: 'image' }> => s.kind === 'image';
  const claimOf = (clientId: string) => [...claims.entries()].find(([, cid]) => cid === clientId)?.[0] ?? null;

  function broadcast() {
    state.taken = [...claims.keys()];
    state.phoneMade = [...creators.keys()];
    state.online = [...claims.entries()].filter(([, cid]) => (clients.get(cid)?.size ?? 0) > 0).map(([c]) => c);
    io.emit('state', state);
  }

  function tellClient(clientId: string) {
    const characterId = claimOf(clientId);
    const canEdit = !!characterId && creators.get(characterId) === clientId;
    clients.get(clientId)?.forEach((s) => s.emit('me', { characterId, canEdit }));
  }

  function newRound() {
    state.buzzedThisRound = [];
    state.round += 1;
  }

  function clearLock() {
    clear('lock');
    state.lockedBy = null;
    state.lockUntil = 0;
  }

  function stopAll() {
    (['lock', 'auto', 'image', 'ff'] as const).forEach(clear);
    state.lockedBy = null;
    state.lockUntil = 0;
    state.imageDeadline = 0;
    state.imagePausedMs = 0;
    state.autoNextAt = 0;
    state.autoPaused = false;
    state.fastForward = false;
  }

  // ------------------------------------------------------------ auto-step
  function scheduleAuto() {
    clear('auto');
    state.autoNextAt = 0;
    const g = game();
    if (!g || !state.presenting || state.autoPaused || state.lockedBy || state.fastForward) return;
    const sec = g.settings.autoStepSec;
    // Steps through the filter steps only: stops on the final image (next image is always the host's click).
    if (!sec || !isImage(state.slide) || state.slide.step >= steps()) return;
    const ms = sec * 1000;
    state.autoNextAt = Date.now() + ms;
    timers.auto = setTimeout(() => {
      timers.auto = null;
      next();
    }, ms);
  }

  // ------------------------------------------------------------ image timer
  function startImageTimer(ms: number) {
    clear('image');
    state.imageDeadline = Date.now() + ms;
    state.imagePausedMs = 0;
    timers.image = setTimeout(() => {
      timers.image = null;
      state.imageDeadline = 0;
      fastForwardToFinal();
    }, ms);
  }

  function stopImageTimer() {
    clear('image');
    state.imageDeadline = 0;
    state.imagePausedMs = 0;
  }

  function pauseTimers() {
    state.autoPaused = !!game()?.settings.autoStepSec;
    clear('auto');
    state.autoNextAt = 0;
    if (state.imageDeadline) {
      state.imagePausedMs = Math.max(0, state.imageDeadline - Date.now());
      state.imageDeadline = 0;
      clear('image');
    }
  }

  function resumeTimers() {
    state.autoPaused = false;
    if (state.imagePausedMs > 0 && isImage(state.slide) && state.slide.step < steps()) {
      startImageTimer(state.imagePausedMs);
    }
    scheduleAuto();
  }

  // ------------------------------------------------------------ navigation
  function setSlide(slide: Slide) {
    const prev = state.slide;
    clear('ff');
    state.fastForward = false;
    clearLock();
    state.autoPaused = false;
    const enteringImage = isImage(slide) && (!isImage(prev) || prev.index !== slide.index);
    state.slide = slide;

    if (isImage(slide)) {
      if (enteringImage) {
        newRound();
        stopImageTimer();
        const t = game()?.settings.imageTimerSec;
        if (t && slide.step < steps()) startImageTimer(t * 1000);
      } else if (slide.step >= steps()) {
        stopImageTimer();
      } else if (state.imagePausedMs > 0) {
        startImageTimer(state.imagePausedMs);
      }
    } else {
      stopImageTimer();
    }
    scheduleAuto();
    broadcast();
  }

  function next() {
    const s = state.slide;
    if (s.kind === 'title') return setSlide(imageCount() ? { kind: 'image', index: 0, step: 0 } : { kind: 'end' });
    if (s.kind === 'end') return;
    if (s.step < steps()) return setSlide({ ...s, step: s.step + 1 });
    if (s.index + 1 < imageCount()) return setSlide({ kind: 'image', index: s.index + 1, step: 0 });
    setSlide({ kind: 'end' });
  }

  function prev() {
    const s = state.slide;
    if (s.kind === 'title') return;
    if (s.kind === 'end') {
      return setSlide(imageCount() ? { kind: 'image', index: imageCount() - 1, step: steps() } : { kind: 'title' });
    }
    if (s.step > 0) return setSlide({ ...s, step: s.step - 1 });
    if (s.index > 0) return setSlide({ kind: 'image', index: s.index - 1, step: steps() });
    setSlide({ kind: 'title' });
  }

  function fastForwardToFinal() {
    const s = state.slide;
    if (!isImage(s) || s.step >= steps()) return;
    clearLock();
    clear('auto');
    state.autoNextAt = 0;
    state.autoPaused = false;
    stopImageTimer();
    state.fastForward = true;
    const tick = () => {
      const cur = state.slide;
      if (!isImage(cur)) return;
      const step = cur.step + 1;
      state.slide = { ...cur, step };
      if (step >= steps()) {
        state.fastForward = false;
        timers.ff = null;
        scheduleAuto();
      } else {
        timers.ff = setTimeout(tick, FAST_FORWARD_MS);
      }
      broadcast();
    };
    timers.ff = setTimeout(tick, FAST_FORWARD_MS);
    broadcast();
  }

  // ------------------------------------------------------------ buzzing
  function participants(): string[] {
    const g = game();
    if (!g) return [];
    const taken = g.characters.map((c) => c.id).filter((id) => claims.has(id));
    return taken.length ? taken : g.characters.map((c) => c.id);
  }

  function buzz(characterId: string) {
    const g = game();
    const s = state.slide;
    if (!g || !state.presenting || !isImage(s) || s.step >= steps() || state.fastForward) return;
    if (state.lockedBy) return; // someone else was first (and isn't done yet)
    if (state.buzzedThisRound.includes(characterId)) return; // one buzz per image
    state.buzzedThisRound.push(characterId);
    state.lockedBy = characterId;
    pauseTimers();
    console.log(`[buzz] ${characterId}`);
    io.emit('buzzed', { characterId });
    clear('lock');
    const sec = g.settings.answerTimerSec;
    if (sec) {
      // The countdown starts after the 3 s buzz animation.
      const lockMs = sec * 1000 + BURST_MS;
      state.lockUntil = Date.now() + lockMs;
      timers.lock = setTimeout(() => {
        timers.lock = null;
        carryOn(); // answer time is over
      }, lockMs);
    } else {
      state.lockUntil = 0; // manual: stays locked until Riktig / Feil / Fortsett
    }
    broadcast();
  }

  /** After a wrong answer / time-out / Fortsett: open the buzzers and resume the timers. */
  function carryOn() {
    clearLock();
    // Everybody has buzzed: give everyone a new chance on this image.
    const all = participants();
    if (all.length && all.every((id) => state.buzzedThisRound.includes(id))) newRound();
    resumeTimers();
    broadcast();
  }

  function setScore(id: string, value: number) {
    state.scores = { ...state.scores, [id]: value };
  }

  /** A phone creates a character, or edits the one it created. */
  function saveCharacter(clientId: string, id: string | undefined, input: unknown): CharacterSaveResult {
    const g = game();
    if (!g || !canCreate()) return { ok: false, error: 'Spillet tillater ikke egne figurer nå.' };
    const clean = sanitizeCharacter(input, PART_IDS);
    if (!clean) return { ok: false, error: 'Figuren mangler navn eller har ugyldige valg.' };
    if (clean.face && !uploads.get(clientId)?.has(clean.face)) {
      // Keeping the face it already had is fine when editing.
      const existing = id ? g.characters.find((c) => c.id === id)?.face : null;
      if (clean.face !== existing) return { ok: false, error: 'Ukjent ansiktsbilde.' };
    }
    if (g.characters.some((c) => c.id !== id && c.name.toLowerCase() === clean.name.toLowerCase())) {
      return { ok: false, error: 'Navnet er allerede i bruk.' };
    }
    let characters: Character[];
    let charId: string;
    if (id) {
      if (creators.get(id) !== clientId || !g.characters.some((c) => c.id === id)) {
        return { ok: false, error: 'Du kan bare endre din egen figur.' };
      }
      charId = id;
      characters = g.characters.map((c) => (c.id === id ? { ...clean, id } : c));
    } else {
      if (g.characters.length >= MAX_CHARACTERS) return { ok: false, error: `Det er allerede ${MAX_CHARACTERS} figurer.` };
      if ([...creators.values()].includes(clientId)) return { ok: false, error: 'Du har allerede laget en figur.' };
      charId = uid('c');
      characters = [...g.characters, { ...clean, id: charId }];
      creators.set(charId, clientId);
    }
    state.game = { ...g, characters };
    // The phone holds its new character.
    for (const [c, cid] of claims) if (cid === clientId) claims.delete(c);
    claims.set(charId, clientId);
    tellClient(clientId);
    broadcast();
    return { ok: true, id: charId };
  }

  // ------------------------------------------------------------ sockets
  io.on('connection', (socket) => {
    const clientId = String((socket.handshake.auth as { clientId?: string })?.clientId || socket.id);
    if (!clients.has(clientId)) clients.set(clientId, new Set());
    clients.get(clientId)!.add(socket);
    socket.emit('state', state);
    tellClient(clientId);
    broadcast();

    socket.on('disconnect', () => {
      clients.get(clientId)?.delete(socket);
      broadcast();
    });

    socket.on('claim', ({ characterId }) => {
      const g = game();
      if (!g || !state.presenting || !g.characters.some((c) => c.id === characterId)) return;
      const holder = claims.get(characterId);
      if (holder && holder !== clientId) {
        // Someone else's phone is still connected: it's taken.
        if ((clients.get(holder)?.size ?? 0) > 0) {
          socket.emit('claim:denied', { characterId });
          return;
        }
        // Its phone is gone (browser closed, QR scanned again in another browser): log back in here.
        claims.delete(characterId);
        if (creators.get(characterId) === holder) creators.set(characterId, clientId);
        tellClient(holder);
      }
      for (const [c, cid] of claims) if (cid === clientId) claims.delete(c);
      claims.set(characterId, clientId);
      tellClient(clientId);
      broadcast();
    });

    socket.on('unclaim', () => {
      for (const [c, cid] of claims) if (cid === clientId) claims.delete(c);
      tellClient(clientId);
      broadcast();
    });

    socket.on('character:save', (e, ack) => {
      const r = saveCharacter(clientId, typeof e?.id === 'string' ? e.id : undefined, e?.character);
      if (typeof ack === 'function') ack(r);
    });

    socket.on('buzz', () => {
      const characterId = claimOf(clientId);
      if (characterId) buzz(characterId);
    });

    // Only the PC itself (console / presentation) may run host actions.
    const host = <T extends unknown[]>(fn: (...args: T) => void) =>
      (...args: T) => {
        if (isLocal(socket)) fn(...args);
      };

    socket.on('slide:next', host(() => next()));
    socket.on('slide:prev', host(() => prev()));
    socket.on('slide:final', host(() => {
      const s = state.slide;
      if (isImage(s)) setSlide({ ...s, step: steps() });
    }));
    socket.on('slide:nextImage', host(() => {
      const s = state.slide;
      if (s.kind === 'title') return next();
      if (isImage(s)) {
        setSlide(s.index + 1 < imageCount() ? { kind: 'image', index: s.index + 1, step: 0 } : { kind: 'end' });
      }
    }));
    socket.on('slide:prevImage', host(() => {
      const s = state.slide;
      if (s.kind === 'end' && imageCount()) return setSlide({ kind: 'image', index: imageCount() - 1, step: 0 });
      if (isImage(s)) setSlide(s.index > 0 ? { kind: 'image', index: s.index - 1, step: 0 } : { kind: 'title' });
    }));
    socket.on('slide:goto', host(({ index }) => {
      if (Number.isInteger(index) && index >= 0 && index < imageCount()) setSlide({ kind: 'image', index, step: 0 });
    }));
    socket.on('slide:title', host(() => setSlide({ kind: 'title' })));

    socket.on('answer:correct', host(() => {
      if (!state.lockedBy) return;
      const g = state.game;
      const step = isImage(state.slide) ? state.slide.step : 0;
      const pts = g ? pointsFor(g.settings, step) : 1;
      state.awarded = pts;
      setScore(state.lockedBy, (state.scores[state.lockedBy] ?? 0) + pts);
      fastForwardToFinal();
    }));
    socket.on('answer:wrong', host(carryOn));
    socket.on('auto:resume', host(carryOn));

    socket.on('score:add', host(({ characterId, delta }) => {
      if (typeof delta !== 'number') return;
      setScore(characterId, (state.scores[characterId] ?? 0) + delta);
      broadcast();
    }));
    socket.on('score:reset', host(({ characterId }) => {
      setScore(characterId, 0);
      broadcast();
    }));
    socket.on('score:resetAll', host(() => {
      state.scores = {};
      broadcast();
    }));
    socket.on('round:reset', host(() => {
      clearLock();
      newRound();
      resumeTimers();
      broadcast();
    }));
    socket.on('round:resetPlayer', host(({ characterId }) => {
      state.buzzedThisRound = state.buzzedThisRound.filter((id) => id !== characterId);
      broadcast();
    }));
    socket.on('claim:release', host(({ characterId }) => {
      const cid = claims.get(characterId);
      claims.delete(characterId);
      if (cid) tellClient(cid);
      broadcast();
    }));
    socket.on('qr:toggle', host(() => {
      state.showQr = !state.showQr;
      broadcast();
    }));
    socket.on('scores:toggle', host(() => {
      state.showScores = !state.showScores;
      broadcast();
    }));
    socket.on('test:buzz', host(({ characterId }) => {
      io.emit('buzzed', { characterId, test: true });
    }));
  });

  const api: GameServer = {
    joinUrl: state.joinUrl,
    setGameDir(dir) {
      mediaStatic = dir ? express.static(dir) : null;
      gameDir = dir;
    },
    startPresentation(g) {
      stopAll();
      const pub: PublicGame = {
        title: g.title,
        subtitle: g.subtitle,
        theme: g.theme,
        settings: g.settings,
        characters: g.characters,
        images: g.images,
      };
      state.game = pub;
      state.scores = {};
      creators.clear();
      uploads.clear();
      state.presenting = true;
      state.slide = { kind: 'title' };
      state.buzzedThisRound = [];
      state.showQr = false; // title slide always shows the big QR; this is the small corner one
      state.showScores = true;
      // Drop claims for characters that no longer exist.
      for (const c of [...claims.keys()]) if (!g.characters.some((ch) => ch.id === c)) claims.delete(c);
      broadcast();
    },
    setSegmenter(fn) {
      segmenter = fn;
    },
    stopPresentation() {
      stopAll();
      // Phone characters were only for this presentation: forget them and their face photos.
      if (gameDir) {
        for (const faces of uploads.values()) {
          for (const rel of faces) fs.promises.unlink(path.join(gameDir, rel)).catch(() => {});
        }
      }
      uploads.clear();
      if (state.game) {
        const made = new Set(creators.keys());
        state.game = { ...state.game, characters: state.game.characters.filter((c) => !made.has(c.id)) };
      }
      creators.clear();
      state.presenting = false;
      state.slide = { kind: 'title' };
      const holders = new Set(claims.values());
      claims.clear();
      holders.forEach(tellClient);
      broadcast();
    },
  };

  // One port: look at the first byte of each connection. 0x16 starts a TLS handshake.
  const front = plain
    ? net.createServer((sock) => {
        sock.once('data', (buf) => {
          sock.pause();
          sock.unshift(buf);
          (buf[0] === 0x16 ? main : plain).emit('connection', sock);
          process.nextTick(() => sock.resume());
        });
        sock.on('error', () => sock.destroy());
      })
    : main;

  return new Promise((resolve) => {
    front.listen(port, '0.0.0.0', () => {
      console.log(`Game server running. Phones join at ${state.joinUrl}`);
      resolve(api);
    });
  });
}
