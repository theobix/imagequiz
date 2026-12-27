import { Languages } from 'lucide-react';
import { setLocalLang, useLang, useT } from '../lib/i18n';
import { LANGS, type Lang } from '../../shared/lang';

/** English / Norsk switch: the whole app (this window, the projector and the phones) follows it. */
export function LangSwitch() {
  const t = useT();
  const lang = useLang();
  const choose = (l: Lang) => {
    setLocalLang(l);
    void window.api?.setLang(l);
  };
  return (
    <div className="lang-switch" title={t.lang.title}>
      <Languages />
      <div className="segmented">
        {LANGS.map((l) => (
          <button key={l} className={l === lang ? 'on' : ''} onClick={() => choose(l)}>{t.lang.names[l]}</button>
        ))}
      </div>
    </div>
  );
}
