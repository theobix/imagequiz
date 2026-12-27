import type { GameFile, GameSettings, ThemeId } from '../../shared/game';
import { ANSWER_MAX, ANSWER_MIN } from '../../shared/game';
import { THEMES } from '../themes';
import type { Update } from './main';
import { useT } from '../lib/i18n';
import { Rich } from '../components/Rich';
import { LangSwitch } from './LangSwitch';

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
          <span>{useT().settings.sec}</span>
        </div>
      )}
      <p className="help">{help}</p>
    </div>
  );
}

export function SettingsTab({ game, update }: { game: GameFile; update: Update }) {
  const s = game.settings;
  const t = useT();
  const set = (patch: Partial<GameSettings>) => update((g) => ({ ...g, settings: { ...g.settings, ...patch } }));

  return (
    <div className="settings">
      <section className="panel">
        <h2>{t.settings.titlePage}</h2>
        <div className="field">
          <b>{t.settings.title}</b>
          <input value={game.title} onChange={(e) => update((g) => ({ ...g, title: e.target.value }))} placeholder={t.common.appName} />
        </div>
        <div className="field">
          <b>{t.settings.subtitle}</b>
          <input value={game.subtitle} onChange={(e) => update((g) => ({ ...g, subtitle: e.target.value }))} placeholder={t.settings.subtitlePlaceholder} />
        </div>
        <div className="field">
          <b>{t.settings.theme}</b>
          <div className="theme-picks">
            {Object.values(THEMES).map((th) => (
              <button key={th.id} className={`theme-pick ${game.theme === th.id ? 'on' : ''}`}
                onClick={() => update((g) => ({ ...g, theme: th.id as ThemeId }))}
                style={{ background: `linear-gradient(135deg, ${th.cardFrom}, ${th.cardTo})`, borderColor: game.theme === th.id ? th.accent : 'transparent' }}>
                <span style={{ color: th.accent }}>{t.themes[th.id as ThemeId].name}</span>
                <i style={{ background: th.cover[0] }} /><i style={{ background: th.cover[1] }} /><i style={{ background: th.cover[2] }} />
                <small>{t.themes[th.id as ThemeId].desc}</small>
              </button>
            ))}
          </div>
        </div>
        <div className="field">
          <b>{t.settings.language}</b>
          <LangSwitch />
          <p className="help">{t.settings.languageHelp}</p>
        </div>
      </section>

      <section className="panel">
        <h2>{t.settings.imagesAndTime}</h2>
        <div className="field">
          <b>{t.settings.steps(s.stepsPerImage)}</b>
          <input type="range" min={3} max={15} value={s.stepsPerImage} onChange={(e) => set({ stepsPerImage: Number(e.target.value) })} />
          <p className="help">{t.settings.stepsHelp}</p>
        </div>
        <div className="field">
          <b>{t.settings.points}</b>
          <div className="segmented">
            <button className={s.scoring === 'early' ? 'on' : ''} onClick={() => set({ scoring: 'early' })}>{t.settings.pointsEarly}</button>
            <button className={s.scoring === 'one' ? 'on' : ''} onClick={() => set({ scoring: 'one' })}>{t.settings.pointsOne}</button>
          </div>
          <p className="help">{s.scoring === 'early' ? t.settings.pointsEarlyHelp(s.stepsPerImage) : t.settings.pointsOneHelp}</p>
        </div>
        <OptionalSeconds
          label={t.settings.imageTime}
          help={t.settings.imageTimeHelp}
          value={s.imageTimerSec} fallback={60} min={10} max={300}
          onChange={(v) => set({ imageTimerSec: v })}
        />
        <div className="field">
          <b>{t.settings.answerTime(s.answerTimerSec)}</b>
          <div className="seconds">
            <input
              type="range" min={ANSWER_MIN} max={ANSWER_MAX + 1}
              value={s.answerTimerSec ?? ANSWER_MAX + 1}
              onChange={(e) => {
                const v = Number(e.target.value);
                set({ answerTimerSec: v > ANSWER_MAX ? null : v });
              }}
            />
            <span className="range-end">{t.settings.manual}</span>
          </div>
          <p className="help"><Rich text={t.settings.answerTimeHelp} /></p>
        </div>
        <OptionalSeconds
          label={t.settings.autoSteps}
          help={t.settings.autoStepsHelp}
          value={s.autoStepSec} fallback={4} min={1} max={30}
          onChange={(v) => set({ autoStepSec: v })}
        />
      </section>
    </div>
  );
}
