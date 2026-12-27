/** The app's languages. English is the default. */
export type Lang = 'en' | 'no';
export const LANGS: readonly Lang[] = ['en', 'no'];
export const DEFAULT_LANG: Lang = 'en';
export const isLang = (v: unknown): v is Lang => v === 'en' || v === 'no';
