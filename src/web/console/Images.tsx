import { Check, ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Crosshair, Dices, FolderPlus, ImagePlus, Plus, SlidersHorizontal, Trash2 } from 'lucide-react';
import { useState } from 'react';
import type { GameFile, GameImage } from '../../shared/game';
import { newSeed } from '../../shared/game';
import { ALL_FILTER_IDS, FILTERS, FILTER_GROUPS, FilterId, SEEDED_FILTERS, TUNABLE_FILTERS, filterLabel, randomFilters } from '../../shared/filters';
import { Tuner } from './Tuner';
import { api } from '../lib/api';
import { mediaUrl } from '../components/Avatar';
import { StepCanvas } from '../components/StepCanvas';
import { theme as getTheme } from '../themes';
import type { Update } from './main';

export function ImagesTab({ game, update }: { game: GameFile; update: Update }) {
  const [selected, setSelected] = useState<string | null>(game.images[0]?.id ?? null);
  const [busy, setBusy] = useState(false);
  const [dragId, setDragId] = useState<string | null>(null);
  const [dropOver, setDropOver] = useState(false);
  const cover = getTheme(game.theme).cover;
  const steps = game.settings.stepsPerImage;
  const sel = game.images.find((i) => i.id === selected) ?? null;

  const add = async (fn: () => Promise<GameImage[]>) => {
    setBusy(true);
    try {
      const imgs = await fn();
      if (imgs.length) {
        update((g) => {
          // No effect type twice in a row, continuing from the last image already in the list.
          const filters = randomFilters(imgs.length, g.images[g.images.length - 1]?.filter, g.settings.randomFilters);
          return { ...g, images: [...g.images, ...imgs.map((im, i) => ({ ...im, filter: filters[i] }))] };
        });
        setSelected((s) => s ?? imgs[0].id);
      }
    } finally {
      setBusy(false);
    }
  };

  const setImage = (id: string, patch: Partial<GameImage>) =>
    update((g) => ({ ...g, images: g.images.map((i) => (i.id === id ? { ...i, ...patch } : i)) }));

  const move = (id: string, to: number) =>
    update((g) => {
      const list = g.images.slice();
      const from = list.findIndex((i) => i.id === id);
      if (from < 0 || to < 0 || to >= list.length) return g;
      const [it] = list.splice(from, 1);
      list.splice(to, 0, it);
      return { ...g, images: list };
    });

  const remove = (img: GameImage) => {
    const idx = game.images.findIndex((i) => i.id === img.id);
    update((g) => ({ ...g, images: g.images.filter((i) => i.id !== img.id) }));
    void api().deleteFile(img.file);
    if (selected === img.id) setSelected(game.images[idx + 1]?.id ?? game.images[idx - 1]?.id ?? null);
  };

  const [pickOpen, setPickOpen] = useState(false);
  /** Image open in the tuning window (zoom / swirl). */
  const [tuning, setTuning] = useState<string | null>(null);
  const tuned = game.images.find((i) => i.id === tuning) ?? null;
  const pool = game.settings.randomFilters;
  /** At least one effect stays selected. */
  const setPool = (ids: FilterId[]) => {
    if (!ids.length) return;
    update((g) => ({ ...g, settings: { ...g.settings, randomFilters: ALL_FILTER_IDS.filter((id) => ids.includes(id)) } }));
  };

  const randomizeAll = () => {
    if (!game.images.length) return;
    if (!confirm(`Gi alle ${game.images.length} bildene et nytt tilfeldig filter og ny rekkefølge?\n\nFiltervalg du har gjort for enkeltbilder blir overskrevet.`)) return;
    update((g) => {
      // Random order, and never the same type of effect twice in a row.
      const order = g.images.slice();
      for (let i = order.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [order[i], order[j]] = [order[j], order[i]];
      }
      const filters = randomFilters(order.length, null, g.settings.randomFilters);
      return { ...g, images: order.map((im, i) => ({ ...im, filter: filters[i], seed: newSeed() })) };
    });
  };

  return (
    <div
      className={`images ${dropOver ? 'drop-over' : ''}`}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('Files')) {
          e.preventDefault();
          setDropOver(true);
        }
      }}
      onDragLeave={() => setDropOver(false)}
      onDrop={(e) => {
        setDropOver(false);
        if (!e.dataTransfer.files.length) return;
        e.preventDefault();
        const files = Array.from(e.dataTransfer.files);
        void add(() => api().importDropped(files));
      }}
    >
      <div className="images-list">
        <div className="toolbar">
          <button className="primary" disabled={busy} onClick={() => add(() => api().importFiles())}><Plus /> Legg til bilder</button>
          <button disabled={busy} onClick={() => add(() => api().importFolder())}><FolderPlus /> Legg til mappe</button>
          <span className="spacer" />
          <div className="random-group">
            <button disabled={!game.images.length} onClick={randomizeAll}><Dices /> Tilfeldig alle</button>
            <button className={`random-pick ${pickOpen ? 'on' : ''}`} onClick={() => setPickOpen((v) => !v)}
              title="Velg hvilke filtre som kan bli valgt tilfeldig">
              <SlidersHorizontal /> {pool.length === ALL_FILTER_IDS.length ? 'Alle filtre' : `${pool.length} av ${ALL_FILTER_IDS.length} filtre`} <ChevronDown />
            </button>
          </div>
        </div>
        {pickOpen && (
          <div className="random-panel">
            <div className="random-head">
              <b>Filtre som kan bli valgt tilfeldig</b>
              <span className="spacer" />
              <button className="ghost" onClick={() => setPool(ALL_FILTER_IDS)}>Alle</button>
              <button className="ghost" onClick={() => setPickOpen(false)}>Ferdig</button>
            </div>
            <p className="help">Gjelder «Tilfeldig alle» og nye bilder du legger til. Du kan fortsatt velge et hvilket som helst filter for enkeltbilder.</p>
            {FILTER_GROUPS.map((grp) => (
              <div key={grp.label} className="random-row">
                <span className="random-label">{grp.label}</span>
                <div className="chips">
                  {grp.ids.map((id) => {
                    const on = pool.includes(id);
                    return (
                      <button key={id} className={on ? 'on' : ''} title={on && pool.length === 1 ? 'Minst ett filter må være med' : ''}
                        onClick={() => setPool(on ? pool.filter((x) => x !== id) : [...pool, id])}>
                        {on && <Check />}{filterLabel(id)}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}
        {busy && <p className="muted">Kopierer bilder…</p>}
        {!game.images.length && !busy && (
          <div className="empty">
            <div><ImagePlus /></div>
            <p>Ingen bilder ennå. Legg til bilder eller en hel mappe – eller dra dem inn hit.</p>
          </div>
        )}
        <ol className="image-rows">
          {game.images.map((img, i) => (
            <li
              key={img.id}
              className={`image-row ${img.id === selected ? 'on' : ''} ${dragId === img.id ? 'dragging' : ''}`}
              onClick={() => setSelected(img.id)}
              draggable
              onDragStart={(e) => {
                setDragId(img.id);
                e.dataTransfer.effectAllowed = 'move';
              }}
              onDragEnd={() => setDragId(null)}
              onDragOver={(e) => {
                if (dragId) e.preventDefault();
              }}
              onDrop={(e) => {
                if (!dragId) return;
                e.preventDefault();
                e.stopPropagation();
                move(dragId, i);
                setDragId(null);
              }}
            >
              <span className="num">{i + 1}</span>
              <StepCanvas url={mediaUrl(img.file)!} filter={img.filter} seed={img.seed} focus={img.focus} zoomStart={img.zoomStart} step={Math.floor(steps / 2)} steps={steps}
                cover={cover} maxW={200} maxH={130} className="thumb" />
              <StepCanvas url={mediaUrl(img.file)!} filter={img.filter} seed={img.seed} focus={img.focus} zoomStart={img.zoomStart} step={steps} steps={steps}
                cover={cover} maxW={200} maxH={130} className="thumb" />
              <span className="name" title={img.name}>{img.name}</span>
              <select value={img.filter} onClick={(e) => e.stopPropagation()}
                onChange={(e) => setImage(img.id, { filter: e.target.value as FilterId })}>
                {FILTERS.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}
              </select>
              {SEEDED_FILTERS.includes(img.filter) ? (
                <button title="Ny tilfeldig variant (samme filter)" onClick={(e) => { e.stopPropagation(); setImage(img.id, { seed: newSeed() }); }}><Dices /></button>
              ) : TUNABLE_FILTERS.includes(img.filter) ? (
                <button title="Juster for hånd" onClick={(e) => { e.stopPropagation(); setSelected(img.id); setTuning(img.id); }}><Crosshair /></button>
              ) : (
                <span className="row-gap" />
              )}
              <button title="Flytt opp" disabled={i === 0} onClick={(e) => { e.stopPropagation(); move(img.id, i - 1); }}><ChevronUp /></button>
              <button title="Flytt ned" disabled={i === game.images.length - 1} onClick={(e) => { e.stopPropagation(); move(img.id, i + 1); }}><ChevronDown /></button>
              <button title="Fjern bildet" className="danger" onClick={(e) => { e.stopPropagation(); remove(img); }}><Trash2 /></button>
            </li>
          ))}
        </ol>
      </div>
      {sel && <Preview key={sel.id} img={sel} index={game.images.indexOf(sel)} steps={steps} cover={cover}
        onFilter={(f) => setImage(sel.id, { filter: f })} onReseed={() => setImage(sel.id, { seed: newSeed() })}
        onTune={() => setTuning(sel.id)} />}
      {tuned && TUNABLE_FILTERS.includes(tuned.filter) && (
        <Tuner img={tuned} steps={steps} cover={cover} onChange={(patch) => setImage(tuned.id, patch)} onClose={() => setTuning(null)} />
      )}
    </div>
  );
}

function Preview({
  img,
  index,
  steps,
  cover,
  onFilter,
  onReseed,
  onTune,
}: {
  img: GameImage;
  index: number;
  steps: number;
  cover: [string, string, string];
  onFilter: (f: FilterId) => void;
  onReseed: () => void;
  onTune: () => void;
}) {
  const [step, setStep] = useState(0);
  return (
    <aside className="preview">
      <h3>Bilde {index + 1}: {filterLabel(img.filter)}</h3>
      <div className="preview-stage">
        <StepCanvas url={mediaUrl(img.file)!} filter={img.filter} seed={img.seed} focus={img.focus} zoomStart={img.zoomStart} step={step} steps={steps}
          cover={cover} maxW={960} maxH={720} className="preview-canvas" />
      </div>
      <div className="preview-steps">
        <button onClick={() => setStep((s) => Math.max(0, s - 1))}><ChevronLeft /></button>
        <input type="range" min={0} max={steps} value={step} onChange={(e) => setStep(Number(e.target.value))} />
        <button onClick={() => setStep((s) => Math.min(steps, s + 1))}><ChevronRight /></button>
        <b>{step >= steps ? 'Fasit' : `Steg ${step + 1}/${steps}`}</b>
      </div>
      <div className="filter-grid">
        {FILTERS.map((f) => (
          <button key={f.id} className={f.id === img.filter ? 'on' : ''} onClick={() => { onFilter(f.id); setStep(0); }}>{f.label}</button>
        ))}
      </div>
      <div className="row">
        {SEEDED_FILTERS.includes(img.filter) && (
          <button onClick={() => { onReseed(); setStep(0); }}><Dices /> Ny variant av «{filterLabel(img.filter)}»</button>
        )}
        {TUNABLE_FILTERS.includes(img.filter) && (
          <button className="primary" onClick={onTune}>
            <Crosshair /> Juster «{filterLabel(img.filter)}» for hånd{img.focus || img.zoomStart != null ? ' (justert)' : ''}
          </button>
        )}
      </div>
    </aside>
  );
}
