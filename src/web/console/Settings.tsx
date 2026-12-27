import type { GameFile, GameSettings, ThemeId } from '../../shared/game';
import { ANSWER_MAX, ANSWER_MIN } from '../../shared/game';
import { THEMES } from '../themes';
import type { Update } from './main';

/** Number input with an on/off switch (null = off). */
function OptionalSeconds({
  label,
  help,
  value,
  fallback,
  min,
  max,
  onChange,
}: {
  label: string;
  help: string;
  value: number | null;
  fallback: number;
  min: number;
  max: number;
  onChange: (v: number | null) => void;
}) {
  const on = value !== null;
  return (
    <div className="field">
      <label className="switch-row">
        <input type="checkbox" checked={on} onChange={(e) => onChange(e.target.checked ? fallback : null)} />
        <span className="switch-ui" />
        <b>{label}</b>
      </label>
      {on && (
        <div className="seconds">
          <input type="range" min={min} max={max} value={value!} onChange={(e) => onChange(Number(e.target.value))} />
          <input type="number" min={min} max={max} value={value!} onChange={(e) => onChange(Math.max(min, Math.min(max, Number(e.target.value) || min)))} />
          <span>sek</span>
        </div>
      )}
      <p className="help">{help}</p>
    </div>
  );
}

export function SettingsTab({ game, update }: { game: GameFile; update: Update }) {
  const s = game.settings;
  const set = (patch: Partial<GameSettings>) => update((g) => ({ ...g, settings: { ...g.settings, ...patch } }));

  return (
    <div className="settings">
      <section className="panel">
        <h2>Tittelside</h2>
        <div className="field">
          <b>Tittel</b>
          <input value={game.title} onChange={(e) => update((g) => ({ ...g, title: e.target.value }))} placeholder="Bildequiz" />
        </div>
        <div className="field">
          <b>Undertittel</b>
          <input value={game.subtitle} onChange={(e) => update((g) => ({ ...g, subtitle: e.target.value }))} placeholder="f.eks. Familiekveld 2026" />
        </div>
        <div className="field">
          <b>Tema</b>
          <div className="theme-picks">
            {Object.values(THEMES).map((t) => (
              <button key={t.id} className={`theme-pick ${game.theme === t.id ? 'on' : ''}`}
                onClick={() => update((g) => ({ ...g, theme: t.id as ThemeId }))}
                style={{ background: `linear-gradient(135deg, ${t.cardFrom}, ${t.cardTo})`, borderColor: game.theme === t.id ? t.accent : 'transparent' }}>
                <span style={{ color: t.accent }}>{t.label}</span>
                <i style={{ background: t.cover[0] }} /><i style={{ background: t.cover[1] }} /><i style={{ background: t.cover[2] }} />
                <small>{t.snow ? 'Snø, julelys og juletrær' : 'Konfetti og stjerner'}</small>
              </button>
            ))}
          </div>
        </div>
      </section>

      <section className="panel">
        <h2>Poeng</h2>
        <div className="field">
          <div className="score-picks">
            <button className={s.scoring === 'one' ? 'on' : ''} onClick={() => set({ scoring: 'one' })}>
              <b>1 poeng</b>
              <small>Like mye uansett når man gjetter riktig.</small>
            </button>
            <button className={s.scoring === 'early' ? 'on' : ''} onClick={() => set({ scoring: 'early' })}>
              <b>Tidlig gir mer</b>
              <small>
                {s.stepsPerImage} poeng på første steg, ett mindre for hvert steg, og 1 poeng på siste steg før fasiten.
              </small>
            </button>
          </div>
        </div>
      </section>

      <section className="panel">
        <h2>Bilder og tid</h2>
        <div className="field">
          <b>Steg per bilde: {s.stepsPerImage}</b>
          <input type="range" min={3} max={15} value={s.stepsPerImage} onChange={(e) => set({ stepsPerImage: Number(e.target.value) })} />
          <p className="help">Antall forvrengte steg før fasiten vises. Standard er 10.</p>
        </div>
        <OptionalSeconds
          label="Bildetid"
          help="Nedtelling per bilde. Når tiden er ute, hopper bildet til fasit. Pauser mens noen svarer."
          value={s.imageTimerSec} fallback={60} min={10} max={300}
          onChange={(v) => set({ imageTimerSec: v })}
        />
        <div className="field">
          <b>Svartid: {s.answerTimerSec === null ? 'Manuell' : `${s.answerTimerSec} sek`}</b>
          <div className="seconds">
            <input
              type="range" min={ANSWER_MIN} max={ANSWER_MAX + 1}
              value={s.answerTimerSec ?? ANSWER_MAX + 1}
              onChange={(e) => {
                const v = Number(e.target.value);
                set({ answerTimerSec: v > ANSWER_MAX ? null : v });
              }}
            />
            <span className="range-end">Manuell</span>
          </div>
          <p className="help">
            Hvor lenge den som buzzet har på seg til å svare. De andre buzzerne er låst så lenge, og så åpnes de igjen av seg selv.
            Dra helt til høyre for <b>Manuell</b>: buzzerne er låst til du trykker Riktig, Feil eller Fortsett.
          </p>
        </div>
        <OptionalSeconds
          label="Automatiske steg"
          help="Går gjennom filterstegene av seg selv med denne farten, og stopper på fasiten. Av: du blar selv. Neste bilde velger du alltid selv fra PC-en. Pauser når noen buzzer."
          value={s.autoStepSec} fallback={4} min={1} max={30}
          onChange={(v) => set({ autoStepSec: v })}
        />
      </section>
    </div>
  );
}
