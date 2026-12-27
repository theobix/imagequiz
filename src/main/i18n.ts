// Text shown by the main process: window titles, file dialogs, message boxes, and the server's
// replies to phones. The pages have their own dictionaries in src/web/i18n/.
import fs from 'node:fs';
import path from 'node:path';
import { DEFAULT_LANG, isLang, type Lang } from '../shared/lang';

const en = {
  appName: 'Imagequiz',
  presentationTitle: 'Imagequiz – Presentation',
  notSaved: 'not saved',
  fileType: 'Image quiz',
  oldGameFile: 'Old game (game.json)',
  imagesFilter: 'Images',
  saveAs: 'Save as',
  saveGame: 'Save the game',
  couldNotSave: 'Could not save',
  couldNotOpen: 'Could not open',
  unsavedChanges: 'Unsaved changes',
  askSave: (title: string) => `Do you want to save the changes to “${title}”?`,
  askSaveNew: 'The game has not been saved to a file yet. If you choose “Not now”, it stays under “Unsaved changes” on the start screen.',
  askSaveExisting: 'If you choose “Don’t save”, the changes since you last saved are lost.',
  save: 'Save',
  dontSave: 'Don’t save',
  notNow: 'Not now',
  cancel: 'Cancel',
  fileMissing: 'File not found',
  fileMissingDetail: 'It may have been moved or deleted. It is removed from the list.',
  recoverMessage: (file: string) => `There are changes to “${file}” that were never saved.`,
  recoverDetail: 'Do you want to continue where you left off, or open the file as it was last saved?',
  continueWithChanges: 'Continue with the changes',
  openSaved: 'Open saved file',
  discardMessage: 'Discard the unsaved changes?',
  discardDetail: 'This cannot be undone.',
  discard: 'Discard',
  openQuiz: 'Open image quiz',
  addImages: 'Add images',
  addFolders: 'Add folder(s) with images',
  endTitle: 'End the presentation?',
  endDetail: 'All points from this game are lost. Points are not saved.',
  endConfirm: 'End and reset points',
  endKeep: 'Continue the presentation',
  noGameInFile: 'The file does not contain a game (game.json is missing).',
  // Replies to phones
  noOwnCharacters: 'The game does not allow your own characters right now.',
  badCharacter: 'The character has no name or has invalid choices.',
  unknownFace: 'Unknown face photo.',
  nameTaken: 'That name is already taken.',
  onlyOwn: 'You can only change your own character.',
  tooMany: (n: number) => `There are already ${n} characters.`,
  alreadyMade: 'You have already made a character.',
  segmentUnavailable: 'The AI cutout is not available.',
  notConnected: 'Not connected to the game.',
  badImage: 'Invalid image.',
  segmentFailed: 'The AI cutout failed.',
};

export type MainStrings = typeof en;

const no: MainStrings = {
  appName: 'Imagequiz',
  presentationTitle: 'Imagequiz – Presentasjon',
  notSaved: 'ikke lagret',
  fileType: 'Imagequiz',
  oldGameFile: 'Gammelt spill (game.json)',
  imagesFilter: 'Bilder',
  saveAs: 'Lagre som',
  saveGame: 'Lagre spillet',
  couldNotSave: 'Kunne ikke lagre',
  couldNotOpen: 'Kunne ikke åpne',
  unsavedChanges: 'Ulagrede endringer',
  askSave: (title) => `Vil du lagre endringene i «${title}»?`,
  askSaveNew: 'Spillet er ikke lagret til en fil ennå. Velger du «Ikke nå», ligger det under «Ulagrede endringer» på startsiden.',
  askSaveExisting: 'Velger du «Ikke lagre», går endringene siden sist du lagret tapt.',
  save: 'Lagre',
  dontSave: 'Ikke lagre',
  notNow: 'Ikke nå',
  cancel: 'Avbryt',
  fileMissing: 'Fant ikke filen',
  fileMissingDetail: 'Den er kanskje flyttet eller slettet. Den fjernes fra listen.',
  recoverMessage: (file) => `Det finnes endringer i «${file}» som aldri ble lagret.`,
  recoverDetail: 'Vil du fortsette der du slapp, eller åpne filen slik den sist ble lagret?',
  continueWithChanges: 'Fortsett med endringene',
  openSaved: 'Åpne lagret fil',
  discardMessage: 'Forkaste de ulagrede endringene?',
  discardDetail: 'Dette kan ikke angres.',
  discard: 'Forkast',
  openQuiz: 'Åpne bildequiz',
  addImages: 'Legg til bilder',
  addFolders: 'Legg til mappe(r) med bilder',
  endTitle: 'Avslutte presentasjonen?',
  endDetail: 'Alle poeng fra denne runden går tapt. Poeng lagres ikke.',
  endConfirm: 'Avslutt og nullstill poeng',
  endKeep: 'Fortsett presentasjonen',
  noGameInFile: 'Filen inneholder ikke et spill (game.json mangler).',
  noOwnCharacters: 'Spillet tillater ikke egne figurer nå.',
  badCharacter: 'Figuren mangler navn eller har ugyldige valg.',
  unknownFace: 'Ukjent ansiktsbilde.',
  nameTaken: 'Navnet er allerede i bruk.',
  onlyOwn: 'Du kan bare endre din egen figur.',
  tooMany: (n) => `Det er allerede ${n} figurer.`,
  alreadyMade: 'Du har allerede laget en figur.',
  segmentUnavailable: 'AI-utklipp er ikke tilgjengelig.',
  notConnected: 'Ikke koblet til spillet.',
  badImage: 'Ugyldig bilde.',
  segmentFailed: 'AI-utklipp feilet.',
};

let lang: Lang = DEFAULT_LANG;
const listeners = new Set<(l: Lang) => void>();

/** The current language's text. */
export const tm = (): MainStrings => (lang === 'no' ? no : en);
export const currentLang = (): Lang => lang;

let settingsFile: string | null = null;

/** Read the saved language (settings.json in the app's data folder). */
export function loadLang(dir: string): Lang {
  settingsFile = path.join(dir, 'settings.json');
  try {
    const s = JSON.parse(fs.readFileSync(settingsFile, 'utf8')) as { lang?: unknown };
    if (isLang(s.lang)) lang = s.lang;
  } catch {
    // first start: English
  }
  return lang;
}

export function setLang(next: Lang): void {
  if (!isLang(next) || next === lang) return;
  lang = next;
  if (settingsFile) {
    let s: Record<string, unknown> = {};
    try {
      s = JSON.parse(fs.readFileSync(settingsFile, 'utf8'));
    } catch {
      // new file
    }
    fs.writeFileSync(settingsFile, JSON.stringify({ ...s, lang }, null, 2));
  }
  listeners.forEach((fn) => fn(lang));
}

export function onLangChange(fn: (l: Lang) => void): void {
  listeners.add(fn);
}
