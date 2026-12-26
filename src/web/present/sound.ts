// Buzz sounds made with Web Audio: a bell "ding" and a brass-like fanfare,
// with sleigh bells for the Christmas theme.

let ctx: AudioContext | null = null;
function audio(): AudioContext {
  if (!ctx) ctx = new AudioContext();
  if (ctx.state === 'suspended') void ctx.resume();
  return ctx;
}

function noiseBuffer(ac: AudioContext): AudioBuffer {
  const buf = ac.createBuffer(1, ac.sampleRate * 0.2, ac.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return buf;
}

function sleighBells(ac: AudioContext, out: AudioNode, start: number, duration: number) {
  const buf = noiseBuffer(ac);
  const step = 0.125;
  for (let t = 0; t < duration; t += step) {
    const accent = Math.round(t / step) % 2 === 0 ? 1 : 0.55;
    const src = ac.createBufferSource();
    src.buffer = buf;
    const bp = ac.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 7000 + Math.random() * 2500;
    bp.Q.value = 2.5;
    const g = ac.createGain();
    const s = start + t;
    g.gain.setValueAtTime(0, s);
    g.gain.linearRampToValueAtTime(0.5 * accent, s + 0.005);
    g.gain.exponentialRampToValueAtTime(0.001, s + 0.12);
    src.connect(bp).connect(g).connect(out);
    src.start(s);
    src.stop(s + 0.15);
  }
}

/** Short drum roll / snare hits for the default theme. */
function snare(ac: AudioContext, out: AudioNode, start: number, gain = 0.4) {
  const src = ac.createBufferSource();
  src.buffer = noiseBuffer(ac);
  const hp = ac.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.value = 1500;
  const g = ac.createGain();
  g.gain.setValueAtTime(gain, start);
  g.gain.exponentialRampToValueAtTime(0.001, start + 0.15);
  src.connect(hp).connect(g).connect(out);
  src.start(start);
  src.stop(start + 0.2);
}

function bell(ac: AudioContext, out: AudioNode, freq: number, start: number, gain = 0.3) {
  // Inharmonic partials give a bell-like timbre.
  for (const [ratio, amp, decay] of [
    [1, 1, 1.6],
    [2.76, 0.5, 0.9],
    [5.4, 0.25, 0.5],
    [8.93, 0.12, 0.3],
  ]) {
    const o = ac.createOscillator();
    o.type = 'sine';
    o.frequency.value = freq * ratio;
    const g = ac.createGain();
    g.gain.setValueAtTime(0, start);
    g.gain.linearRampToValueAtTime(gain * amp, start + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, start + decay);
    o.connect(g).connect(out);
    o.start(start);
    o.stop(start + decay + 0.05);
  }
}

function brass(ac: AudioContext, out: AudioNode, freq: number, start: number, len: number, gain = 0.12) {
  for (const detune of [-6, 6]) {
    const o = ac.createOscillator();
    o.type = 'sawtooth';
    o.frequency.value = freq;
    o.detune.value = detune;
    const lp = ac.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(800, start);
    lp.frequency.linearRampToValueAtTime(3500, start + 0.06);
    lp.frequency.linearRampToValueAtTime(1800, start + len);
    const g = ac.createGain();
    g.gain.setValueAtTime(0, start);
    g.gain.linearRampToValueAtTime(gain, start + 0.03);
    g.gain.setValueAtTime(gain, start + len - 0.08);
    g.gain.linearRampToValueAtTime(0, start + len);
    o.connect(lp).connect(g).connect(out);
    o.start(start);
    o.stop(start + len + 0.02);
  }
}

export function playBuzzSound(bells: boolean) {
  const ac = audio();
  const master = ac.createGain();
  master.gain.value = 0.8;
  const comp = ac.createDynamicsCompressor();
  master.connect(comp).connect(ac.destination);
  const t = ac.currentTime + 0.02;

  // Opening ding-ding
  bell(ac, master, 1046.5, t, 0.35);
  bell(ac, master, 1568, t + 0.12, 0.3);

  if (bells) sleighBells(ac, master, t, 2.6);
  else for (let i = 0; i < 6; i++) snare(ac, master, t + 0.15 * i, i === 5 ? 0.6 : 0.3);

  // Fanfare: G4 C5 E5 G5 ... C6 held, with a chord underneath
  const n = { G4: 392, C5: 523.25, E5: 659.25, G5: 783.99, C6: 1046.5, C4: 261.63 };
  const seq: [number, number, number][] = [
    [n.G4, 0.15, 0.13],
    [n.C5, 0.3, 0.13],
    [n.E5, 0.45, 0.13],
    [n.G5, 0.6, 0.25],
    [n.E5, 0.88, 0.12],
    [n.G5, 1.02, 0.12],
  ];
  for (const [f, at, len] of seq) brass(ac, master, f, t + at, len);
  for (const f of [n.C6, n.G5, n.E5, n.C5, n.C4]) brass(ac, master, f, t + 1.16, 1.2, 0.07);
  bell(ac, master, 2093, t + 1.16, 0.25);
  bell(ac, master, 1568, t + 1.5, 0.18);
  bell(ac, master, 2093, t + 1.85, 0.15);
}

/** Soft tick for the last seconds of a timer. */
export function playTick(final = false) {
  const ac = audio();
  const o = ac.createOscillator();
  o.type = 'square';
  o.frequency.value = final ? 440 : 880;
  const g = ac.createGain();
  const t = ac.currentTime;
  g.gain.setValueAtTime(0.08, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + (final ? 0.5 : 0.08));
  o.connect(g).connect(ac.destination);
  o.start(t);
  o.stop(t + 0.6);
}
