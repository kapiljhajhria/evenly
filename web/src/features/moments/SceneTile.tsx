import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { SceneName } from './moments.js';
import { Scene, SCENE_COLORS, type Paid } from './scenes.js';

/** A scene that plays when it scrolls into view, and again on a tap. */
export function SceneTile({
  scene,
  label,
  emoji,
  paid,
  delayMs = 0,
  compact = false,
  children,
}: {
  scene: SceneName;
  label: string;
  /** For a category of your own. */
  emoji?: string;
  paid?: [Paid, Paid];
  delayMs?: number;
  compact?: boolean;
  /** Under the label. */
  children?: ReactNode;
}) {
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
      <span className="block aspect-[200/118] pt-3">{run > 0 && <Scene key={run} name={scene} emoji={emoji} paid={paid} />}</span>
      <span className={`block leading-tight ${compact ? 'px-2.5 pt-1.5 pb-2.5 text-sm font-semibold' : 'px-4 pt-2 pb-3.5 text-lg font-bold'}`}>
        <span className="block truncate">{label}</span>
        {children}
      </span>
    </button>
  );
}
