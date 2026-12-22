import { useEffect, useRef, useState } from 'react';

/**
 * A silent, looping recording of the app. It plays only while it is on
 * screen, and not by itself for anyone who asked for less motion or less
 * data; they get the still, and the button plays it.
 *
 * Video rather than GIF: sharper, and a fraction of the download.
 */
export function Clip({
  name,
  label,
  width,
  height,
  className = '',
  buttonClassName = 'right-4 bottom-4',
}: {
  /** /screens/<name>.mp4, with its first frame in <name>.webp. */
  name: string;
  label: string;
  width: number;
  height: number;
  className?: string;
  buttonClassName?: string;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState(false);
  // What the reader asked for with the button, which scrolling must not undo.
  const wanted = useRef(true);

  useEffect(() => {
    const el = video.current;
    if (!el) return;
    wanted.current = !prefersStill();
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting && wanted.current) play(el);
        else el.pause();
      },
      { threshold: 0.3 },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const toggle = () => {
    const el = video.current;
    if (!el) return;
    wanted.current = el.paused;
    if (el.paused) play(el);
    else el.pause();
  };

  return (
    <>
      <video
        ref={video}
        src={`/screens/${name}.mp4`}
        poster={`/screens/${name}.webp`}
        width={width}
        height={height}
        role="img"
        aria-label={label}
        muted
        loop
        playsInline
        disablePictureInPicture
        preload="none"
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        className={`block h-auto w-full bg-paper ${className}`}
      />
      <button
        type="button"
        onClick={toggle}
        aria-label={`${playing ? 'Pause' : 'Play'}: ${label}`}
        className={`absolute z-10 grid size-11 place-items-center rounded-full bg-[#172027] text-white ring-2 ring-white/70 ${buttonClassName}`}
      >
        <svg viewBox="0 0 24 24" className="size-5" fill="currentColor" aria-hidden>
          {playing ? <path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" /> : <path d="M8 5v14l11-7z" />}
        </svg>
      </button>
    </>
  );
}

/** Refused in low-power mode: the still stays, and the button still works. */
const play = (el: HTMLVideoElement) => void el.play().catch(() => undefined);

const prefersStill = () =>
  matchMedia('(prefers-reduced-motion: reduce)').matches ||
  (navigator as { connection?: { saveData?: boolean } }).connection?.saveData === true;
