// The live camera on the server's HTTPS address, for phones that joined over plain http (see
// editor/remoteCamera.ts). It takes one photo, hands it to the quiz tab that opened it, and closes.
import { createRoot } from 'react-dom/client';
import { useState } from 'react';
import { LiveCamera, liveCameraAvailable } from '../editor/LiveCamera';
import { PHOTO_MESSAGE } from '../editor/remoteCamera';
import { isLang } from '../../shared/lang';
import { setLocalLang, useT } from '../lib/i18n';
import '../editor/editor.css';
import '../lib/icons.css';

const lang = new URLSearchParams(location.search).get('lang');
if (isLang(lang)) setLocalLang(lang);

/** The quiz tab: same server, plain http. */
const quizOrigin = `http://${location.host}`;

function close() {
  window.close();
}

function App() {
  const t = useT();
  const [msg, setMsg] = useState(() => (!window.opener ? t.camera.noQuizTab : !liveCameraAvailable() ? t.face.noCameraHere : ''));
  if (msg) {
    return (
      <div className="ed camera-msg">
        <p>{msg}</p>
        <button onClick={close}>{t.face.close}</button>
      </div>
    );
  }
  return (
    <div className="ed">
      <LiveCamera
        onShot={(bmp) => {
          const c = document.createElement('canvas');
          c.width = bmp.width;
          c.height = bmp.height;
          c.getContext('2d')!.drawImage(bmp, 0, 0);
          try {
            window.opener.postMessage({ type: PHOTO_MESSAGE, dataUrl: c.toDataURL('image/jpeg', 0.92) }, quizOrigin);
          } catch {
            setMsg(t.camera.noQuizTab);
            return;
          }
          setMsg(t.camera.sent);
          close();
        }}
        onCancel={close}
      />
    </div>
  );
}

createRoot(document.getElementById('root')!).render(<App />);
