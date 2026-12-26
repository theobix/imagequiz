import { io, Socket } from 'socket.io-client';
import { useEffect, useState } from 'react';
import type { ClientToServer, ServerToClient, SessionState } from '../../shared/protocol';

/** Stable per-browser id, so a phone that reloads gets its character back. */
export function clientId(): string {
  const KEY = 'quiz-client-id';
  try {
    let id = localStorage.getItem(KEY);
    if (!id) {
      id = Math.random().toString(36).slice(2) + Date.now().toString(36);
      localStorage.setItem(KEY, id);
    }
    return id;
  } catch {
    return Math.random().toString(36).slice(2);
  }
}

export const socket: Socket<ServerToClient, ClientToServer> = io({
  transports: ['websocket', 'polling'],
  auth: { clientId: clientId() },
});

// After the PC app restarts with a new version, an open page reconnects but keeps running the old
// code. On each (re)connect, compare our script with the one the server serves now, and reload if
// it changed. Not while a photo is being taken or adjusted, so nothing is lost; the next reconnect
// checks again.
const ownScripts = () =>
  [...document.querySelectorAll<HTMLScriptElement>('script[type=module][src]')].map((s) => new URL(s.src, location.href).pathname);
socket.on('connect', () => {
  fetch(location.pathname, { cache: 'no-store' })
    .then((r) => (r.ok ? r.text() : ''))
    .then((html) => {
      const served = [...html.matchAll(/<script[^>]*type="module"[^>]*src="([^"]+)"/g)].map((m) => new URL(m[1], location.href).pathname);
      const mine = ownScripts();
      const busy = document.querySelector('.face-editor, .live-cam');
      if (served.length && mine.length && served.join() !== mine.join() && !busy) location.reload();
    })
    .catch(() => {});
});

// The server sends the state (and a phone's character) right after connecting, which can arrive
// before React has mounted. Keep the latest copies here so nothing sent early is lost.
let lastState: SessionState | null = null;
let lastMe: { characterId: string | null; canEdit: boolean } = { characterId: null, canEdit: false };
socket.on('state', (s) => {
  // Tolerate a server from a slightly older build (fields it doesn't send yet).
  lastState = { ...s, phoneMade: s.phoneMade ?? [], online: s.online ?? [], taken: s.taken ?? [] };
});
socket.on('me', (m) => {
  lastMe = { characterId: m.characterId ?? null, canEdit: !!m.canEdit };
});

/** This phone's character, as the server last said. */
export function useMe(): { characterId: string | null; canEdit: boolean } {
  const [me, setMe] = useState(lastMe);
  useEffect(() => {
    setMe(lastMe);
    const on = () => setMe(lastMe);
    socket.on('me', on);
    return () => {
      socket.off('me', on);
    };
  }, []);
  return me;
}

/** Live session state pushed by the server, plus connection status. */
export function useSession(): { state: SessionState | null; connected: boolean } {
  const [state, setState] = useState<SessionState | null>(lastState);
  const [connected, setConnected] = useState(socket.connected);
  useEffect(() => {
    setState(lastState);
    setConnected(socket.connected);
    // Registered after the module-level listener, so lastState is already updated.
    const onState = () => setState(lastState);
    const onConnect = () => setConnected(true);
    const onDisconnect = () => setConnected(false);
    socket.on('state', onState);
    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    return () => {
      socket.off('state', onState);
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
    };
  }, []);
  return { state, connected };
}

export function useBuzzed(cb: (e: { characterId: string; test?: boolean }) => void) {
  useEffect(() => {
    socket.on('buzzed', cb);
    return () => {
      socket.off('buzzed', cb);
    };
  }, [cb]);
}

/** Re-render every `ms` while `active` (for countdowns). */
export function useNow(active: boolean, ms = 200): number {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!active) return;
    const t = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(t);
  }, [active, ms]);
  return now;
}
