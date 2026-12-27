// Debug page: renders all 12 filters × steps for one image, to compare with the old PowerPoint.
//   /filters.html?src=/media/<file>&steps=10&seed=1&theme=christmas
import { createRoot } from 'react-dom/client';
import { en } from '../i18n/en';
import { useEffect, useRef, useState } from 'react';
import { FILTERS } from '../../shared/filters';
import { loadSource, renderStep, Source } from '../filters/engine';
import { theme } from '../themes';

const params = new URLSearchParams(location.search);
const SRC = params.get('src') ?? '';
const STEPS = Number(params.get('steps') ?? 10);
const SEED = Number(params.get('seed') ?? 1);
const THEME = theme(params.get('theme') === 'christmas' ? 'christmas' : 'default');
const ONLY = params.get('filter');

function Row({ src, filter }: { src: Source; filter: (typeof FILTERS)[number] }) {
  const ref = useRef<HTMLDivElement>(null);
  const [ms, setMs] = useState(0);
  useEffect(() => {
    const el = ref.current!;
    el.innerHTML = '';
    const t0 = performance.now();
    for (let step = 0; step <= STEPS; step++) {
      const c = document.createElement('canvas');
      renderStep(src, { filter: filter.id, seed: SEED, step, steps: STEPS, cover: THEME.cover }, c);
      c.style.cssText = 'width:140px;height:auto;margin:2px;background:#000';
      el.appendChild(c);
    }
    setMs(Math.round((performance.now() - t0) / (STEPS + 1)));
  }, [src, filter]);
  return (
    <div>
      <div style={{ fontSize: 13, margin: '6px 4px 0' }}>
        {en.filters[filter.id]} ({filter.id}) – {ms} ms/steg
      </div>
      <div ref={ref} style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center' }} />
    </div>
  );
}

function App() {
  const [src, setSrc] = useState<Source | null>(null);
  const [err, setErr] = useState('');
  useEffect(() => {
    if (!SRC) return setErr('Legg til ?src=/media/<fil> i adressen');
    loadSource(SRC, 640, 480).then(setSrc, (e) => setErr(String(e)));
  }, []);
  if (err) return <p>{err}</p>;
  if (!src) return <p>Laster…</p>;
  return (
    <div>
      {FILTERS.filter((f) => !ONLY || f.id === ONLY).map((f) => (
        <Row key={f.id} src={src} filter={f} />
      ))}
    </div>
  );
}

createRoot(document.getElementById('root')!).render(<App />);
