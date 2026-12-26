import { useEffect, useRef } from 'react';
import confetti from 'canvas-confetti';
import type { Character } from '../../shared/game';
import type { Theme } from '../themes';
import { Avatar } from '../components/Avatar';
import { Snow } from '../components/Snow';

/** About 3 s of fullscreen fireworks for the character who buzzed. */
export function BuzzBurst({ character, theme }: { character: Character; theme: Theme }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const fire = confetti.create(canvasRef.current!, { resize: true });
    const colors = [...theme.confetti, character.color];
    const shots = [
      () => fire({ particleCount: 160, spread: 100, startVelocity: 60, origin: { x: 0.5, y: 0.65 }, colors }),
      () => fire({ particleCount: 90, angle: 60, spread: 70, startVelocity: 70, origin: { x: 0, y: 0.9 }, colors }),
      () => fire({ particleCount: 90, angle: 120, spread: 70, startVelocity: 70, origin: { x: 1, y: 0.9 }, colors }),
      () => fire({ particleCount: 60, spread: 360, startVelocity: 35, origin: { x: 0.2, y: 0.3 }, colors, shapes: ['star'] }),
      () => fire({ particleCount: 60, spread: 360, startVelocity: 35, origin: { x: 0.8, y: 0.3 }, colors, shapes: ['star'] }),
      () => fire({ particleCount: 120, spread: 140, startVelocity: 55, origin: { x: 0.5, y: 0.5 }, colors, shapes: ['star', 'circle'] }),
    ];
    // Keep the fireworks going for the whole 3 seconds.
    const schedule: [number, number][] = [
      [0, 0], [150, 1], [300, 2], [700, 3], [900, 4], [1400, 5],
      [1800, 1], [2000, 2],
    ];
    const timers = schedule.map(([ms, i]) => window.setTimeout(shots[i], ms));
    return () => {
      timers.forEach(clearTimeout);
      fire.reset();
    };
  }, [character.color, theme]);

  return (
    <div className="burst" style={{ ['--c' as string]: character.color }}>
      <div className="burst-bg" />
      <div className="burst-rays" />
      <div className="burst-flash" />
      {theme.snow && <Snow count={90} className="burst-snow" />}
      {theme.lights && (
        <div className="lights">
          {Array.from({ length: 24 }, (_, i) => (
            <span key={i} style={{ animationDelay: `${(i % 3) * 0.15}s` }} />
          ))}
        </div>
      )}
      <div className="burst-avatar">
        <Avatar look={character} pose="celebrate" />
      </div>
      <div className="burst-name">{character.name.toUpperCase()}!</div>
      <canvas ref={canvasRef} className="burst-confetti" />
    </div>
  );
}
