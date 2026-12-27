import { Plus } from 'lucide-react';
import { useState } from 'react';
import type { Character, GameFile } from '../../shared/game';
import { CHARACTER_COLORS, MAX_CHARACTERS, newCharacter } from '../../shared/game';
import { api } from '../lib/api';
import { Avatar } from '../components/Avatar';
import { CharacterEditor } from '../editor/CharacterEditor';
import type { Update } from './main';

export function CharactersTab({ game, update }: { game: GameFile; update: Update }) {
  const [editing, setEditing] = useState<string | null>(null);
  const chars = game.characters;
  const current = chars.find((c) => c.id === editing) ?? null;

  const setChar = (id: string, patch: Partial<Character>) =>
    update((g) => ({ ...g, characters: g.characters.map((c) => (c.id === id ? { ...c, ...patch } : c)) }));

  const add = () => {
    const c = newCharacter(chars.length);
    // Pick a colour nobody uses yet.
    c.color = CHARACTER_COLORS.find((col) => !chars.some((x) => x.color === col)) ?? c.color;
    update((g) => ({ ...g, characters: [...g.characters, c] }));
    setEditing(c.id);
  };

  const remove = (c: Character) => {
    if (!confirm(`Fjerne ${c.name}?`)) return;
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
          <b>Spillere kan lage sin egen figur på mobilen</b>
        </label>
        <p className="help">
          {chars.length === 0
            ? allow
              ? 'Ingen figurer her ennå: alle som blir med skriver navnet sitt, tar et bilde og kler på figuren sin på mobilen. Disse figurene gjelder bare mens presentasjonen pågår.'
              : 'Slå på dette, eller legg til figurer under, ellers kan ingen bli med.'
            : allow
              ? 'De som blir med kan velge en av figurene under, eller lage sin egen (maks 8 til sammen). Figurer laget på mobilen gjelder bare mens presentasjonen pågår, og lagres ikke.'
              : 'De som blir med velger en av figurene under.'}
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
            <span>Legg til spiller</span>
            <small>{chars.length} av {MAX_CHARACTERS}</small>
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
              <button className="danger" onClick={() => remove(current)}>Fjern spiller</button>
              <span className="spacer" />
              <button className="primary" onClick={() => setEditing(null)}>Ferdig</button>
            </>
          }
        />
      )}
    </div>
  );
}
