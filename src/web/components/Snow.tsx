import { useMemo } from 'react';
import './snow.css';

/** Falling snowflakes as CSS-animated spans. Doesn't capture pointer events. */
export function Snow({ count = 60, className = '' }: { count?: number; className?: string }) {
  const flakes = useMemo(
    () =>
      Array.from({ length: count }, (_, i) => ({
        key: i,
        left: Math.random() * 100,
        size: 4 + Math.random() * 10,
        duration: 5 + Math.random() * 8,
        delay: -Math.random() * 12,
        drift: (Math.random() - 0.5) * 80,
        opacity: 0.5 + Math.random() * 0.5,
      })),
    [count],
  );
  return (
    <div className={`snow ${className}`}>
      {flakes.map((f) => (
        <span
          key={f.key}
          style={{
            left: `${f.left}%`,
            width: f.size,
            height: f.size,
            opacity: f.opacity,
            animationDuration: `${f.duration}s`,
            animationDelay: `${f.delay}s`,
            ['--drift' as string]: `${f.drift}px`,
          }}
        />
      ))}
    </div>
  );
}
