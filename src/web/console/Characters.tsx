import { Plus } from 'lucide-react';
import { useState } from 'react';
import type { Character, GameFile } from '../../shared/game';
import { CHARACTER_COLORS, MAX_CHARACTERS, newCharacter } from '../../shared/game';
import { api } from '../lib/api';
import { Avatar } from '../components/Avatar';
import { CharacterEditor } from '../editor/CharacterEditor';
import type { Update } from './main';
import { useT } from '../lib/i18n';

export function CharactersTab({ game, update }: { game: GameFile; update: Update }) {
  const [editing, setEditing] = useState<string | null>(null);
  const chars = game.characters;
  const current = chars.find((c) => c.id === editing) ?? null;
  const t = useT();

  const setChar = (id: string, patch: Partial<Character>) =>
    update((g) => ({ ...g, characters: g.characters.map((c) => (c.id === id ? { ...c, ...patch } : c)) }));

  const add = () => {
    const c = newCharacter(chars.length, t.players.defaultName(chars.length + 1));
    // Pick a colour nobody uses yet.
    c.color = CHARACTER_COLORS.find((col) => !chars.some((x) => x.color === col)) ?? c.color;
    update((g) => ({ ...g, characters: [...g.characters, c] }));
    setEditing(c.id);
  };

  const remove = (c: Character) => {
    if (!confirm(t.players.confirmRemove(c.name))) return;
    update((g) => ({ ...g, characters: g.characters.filter((x) => x.id !== c.id) }));
    if (c.face) void api().deleteFile(c.face);
    setEditing(null);
  };

  const allow = game.settings.allowPlayerCharacters;
  return (
    <div className="characters">
      <section className="panel players-setting">
        <label className="switch-row">
          <input type="checkbox" checked={allow}
            onChange={(e) => update((g) => ({ ...g, settings: { ...g.settings, allowPlayerCharacters: e.target.checked } }))} />
          <span className="switch-ui" />
          <b>{t.players.allow}</b>
        </label>
        <p className="help">
          {chars.length === 0
            ? allow
              ? t.players.helpNoneAllow
              : t.players.helpNoneNoAllow
            : allow
              ? t.players.helpSomeAllow(MAX_CHARACTERS)
              : t.players.helpSomeNoAllow}
        </p>
      </section>
      <div className="char-grid">
        {chars.map((c) => (
          <button key={c.id} className="char-card" style={{ borderColor: c.color }} onClick={() => setEditing(c.id)}>
            <Avatar look={c} className="char-avatar" />
            <span style={{ background: c.color }}>{c.name}</span>
          </button>
        ))}
        {chars.length < MAX_CHARACTERS && (
          <button className="char-card add" onClick={add}>
            <div><Plus /></div>
            <span>{t.players.add}</span>
            <small>{t.players.count(chars.length, MAX_CHARACTERS)}</small>
          </button>
        )}
      </div>
      {current && (
        <CharacterEditor
          character={current}
          onChange={(patch) => setChar(current.id, patch)}
          saveFace={(dataUrl) => api().saveFace(current.id, dataUrl)}
          onFaceDropped={(rel) => void api().deleteFile(rel)}
          onBackdrop={() => setEditing(null)}
          footer={
            <>
              <button className="danger" onClick={() => remove(current)}>{t.players.remove}</button>
              <span className="spacer" />
              <button className="primary" onClick={() => setEditing(null)}>{t.common.done}</button>
            </>
          }
        />
      )}
    </div>
  );
}
