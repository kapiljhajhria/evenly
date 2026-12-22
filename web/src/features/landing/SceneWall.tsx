import { useEffect, useRef, useState } from 'react';
import type { SceneName } from '../moments/moments.js';
import { Scene, SCENE_COLORS, type Paid } from '../moments/scenes.js';

const SHOWN: { scene: SceneName; label: string }[] = [
  { scene: 'food', label: 'Food' },
  { scene: 'transport', label: 'Cabs' },
  { scene: 'stay', label: 'Stay' },
  { scene: 'payment', label: 'Settling up' },
  { scene: 'travel', label: 'Travel' },
  { scene: 'fuel', label: 'Fuel' },
  { scene: 'tab', label: 'A settled tab' },
  { scene: 'even', label: 'Everyone even' },
];
const PAID: [Paid, Paid] = [
  { background: '#ffffff', name: 'Yash' },
  { background: 'var(--person-1)', name: 'Bilal' },
];

/** The scenes that play when you save something (features/moments), to try here. */
export function SceneWall() {
  return (
    <ul className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
      {SHOWN.map(({ scene, label }, i) => (
        <li key={scene}>
          <Tile scene={scene} label={label} delayMs={(i % 4) * 160} />
        </li>
      ))}
    </ul>
  );
}

function Tile({ scene, label, delayMs }: { scene: SceneName; label: string; delayMs: number }) {
  const tile = useRef<HTMLButtonElement>(null);
  // 0: not played yet. A new number starts the scene from the beginning.
  const [run, setRun] = useState(0);
  const [resting, setResting] = useState(false);

  useEffect(() => {
    const el = tile.current;
    if (!el) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.isIntersecting) return;
        observer.disconnect();
        timer = setTimeout(() => setRun(1), delayMs);
      },
      { threshold: 0.6 },
    );
    observer.observe(el);
    return () => {
      observer.disconnect();
      clearTimeout(timer);
    };
  }, [delayMs]);

  // The blinking and the steam would otherwise go on for as long as the page is open.
  useEffect(() => {
    if (run === 0) return;
    setResting(false);
    const timer = setTimeout(() => setResting(true), 4500);
    return () => clearTimeout(timer);
  }, [run]);

  const replay = () => setRun((n) => n + 1);
  return (
    <button
      ref={tile}
      type="button"
      onClick={replay}
      aria-label={`${label}: play the animation again`}
      className={`block w-full overflow-hidden rounded-2xl text-left text-on-person ${resting ? 'scene-rest' : ''}`}
      style={{ background: SCENE_COLORS[scene] }}
    >
      <span className="block aspect-[200/118] pt-3">{run > 0 && <Scene key={run} name={scene} paid={PAID} />}</span>
      <span className="block px-4 pt-2 pb-3.5 text-lg leading-tight font-bold">{label}</span>
    </button>
  );
}
