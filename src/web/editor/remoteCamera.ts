/**
 * The live camera for phones that joined over plain http. Browsers only allow the camera on a
 * secure page, so it opens the same server's HTTPS address (camera.html) in a new tab. That tab
 * takes the photo, sends it back here with postMessage and closes itself.
 */
import { getLang } from '../lib/i18n';
import { liveCameraAvailable } from './LiveCamera';

export const PHOTO_MESSAGE = 'imagequiz-photo';

/** True on a phone page where the camera only works through the HTTPS page. */
export function needsRemoteCamera(): boolean {
  return location.protocol === 'http:' && !liveCameraAvailable();
}

/**
 * Open the camera tab (call it straight from a tap, or the browser blocks the new tab).
 * Null if the tab couldn't open; otherwise resolves with the photo, or null if it was closed.
 */
export function openRemoteCamera(): Promise<Blob | null> | null {
  const secure = `https://${location.host}`;
  const win = window.open(`${secure}/camera.html?lang=${getLang()}`, 'imagequiz-camera');
  if (!win) return null;
  return new Promise((resolve) => {
    let done = false;
    const finish = (b: Blob | null) => {
      if (done) return;
      done = true;
      window.removeEventListener('message', onMessage);
      clearInterval(poll);
      resolve(b);
    };
    const onMessage = (e: MessageEvent) => {
      if (e.origin !== secure || e.data?.type !== PHOTO_MESSAGE || typeof e.data.dataUrl !== 'string') return;
      if (!/^data:image\/(jpeg|png);base64,/.test(e.data.dataUrl)) return;
      void fetch(e.data.dataUrl).then((r) => r.blob()).then(finish, () => finish(null));
    };
    window.addEventListener('message', onMessage);
    // Closed without a photo (cancelled, or the certificate warning wasn't accepted).
    const poll = window.setInterval(() => {
      if (win.closed) setTimeout(() => finish(null), 500); // a photo may still be on its way
    }, 700);
  });
}
