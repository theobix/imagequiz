// The pages' language. The PC app owns the setting; the game server sends it to every page in its
// state, so the console, the projector and the phones switch together, live.
//
// Text lives in two typed dictionaries (src/web/i18n/en.ts and no.ts): the Norwegian one must have
// every key the English one has, so a missing translation is a type error.
import { useEffect, useState } from 'react';
import { DEFAULT_LANG, isLang, type Lang } from '../../shared/lang';
import { en, type Strings } from '../i18n/en';
import { no } from '../i18n/no';
import { socket } from './socket';

const KEY = 'imagequiz-lang';

export const dict = (l: Lang): Strings => (l === 'no' ? no : en);


function stored(): Lang {
  try {
    const v = localStorage.getItem(KEY);
    return isLang(v) ? v : DEFAULT_LANG;
  } catch {
    return DEFAULT_LANG;
  }
}

// Until the server's state arrives, use the last language this browser saw (no flash of the
// wrong language on reload).
let lang: Lang = stored();
const listeners = new Set<(l: Lang) => void>();

function apply(next: Lang) {
  if (next === lang) return;
  lang = next;
  try {
    localStorage.setItem(KEY, next);
  } catch {
    // private mode: fine
  }
  setDocument();
  listeners.forEach((fn) => fn(next));
}

/** The page's language attribute and tab title (the Electron windows get theirs from the PC app). */
function setDocument() {
  const t = dict(lang);
  document.documentElement.lang = lang === 'no' ? 'nb' : 'en';
  const page = location.pathname.split('/').pop() ?? '';
  if (page.startsWith('present')) document.title = t.pageTitle.presentation;
  else if (page.startsWith('segment')) document.title = t.pageTitle.segment;
  else if (!page.startsWith('filters')) document.title = t.common.appName;
}

setDocument();
socket.on('state', (s) => {
  if (isLang(s.lang)) apply(s.lang);
});

/** The current text, outside React (event handlers, helpers). */
export const getT = (): Strings => dict(lang);
export const getLang = (): Lang => lang;

/** For a page that knows the language before the server does (the console, right after choosing). */
export function setLocalLang(l: Lang): void {
  apply(l);
}

export function useLang(): Lang {
  const [l, setL] = useState(lang);
  useEffect(() => {
    setL(lang);
    listeners.add(setL);
    return () => {
      listeners.delete(setL);
    };
  }, []);
  return l;
}

/** The current language's dictionary; re-renders when the language changes. */
export function useT(): Strings {
  return dict(useLang());
}

/** Locale for dates and numbers. */
export const locale = (l: Lang): string => (l === 'no' ? 'nb-NO' : 'en-GB');
