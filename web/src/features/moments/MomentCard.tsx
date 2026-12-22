import { useEffect, useState } from 'react';
import { PeopleProvider, usePersonStyle } from '../../components/people.js';
import { rupees } from '../../components/ui.js';
import { usePreferences } from '../../stores/preferences.js';
import { AFTER_PAGE_MS, useMoments, type Moment } from './moments.js';
import { Scene, SCENE_COLORS } from './scenes.js';

/** Full is long enough for every scene to finish; short for the line to be read. */
const SHOW_FOR_MS = { full: 3000, short: 1400, off: 0 } as const;
const LEAVE_MS = 220;

/**
 * What you just did, played back: a scene of its own for each kind of expense
 * and event. It floats above the dock and never blocks: the page behind it is
 * already usable, and a tap on it sends it away.
 */
export function Moments() {
  const moment = useMoments((state) => state.moment);
  const dismiss = useMoments((state) => state.dismiss);
  const [stage, setStage] = useState<'waiting' | 'playing' | 'leaving'>('waiting');
  const serial = moment?.serial;

  useEffect(() => {
    if (serial === undefined) return;
    setStage('waiting');
    const timers = [
      setTimeout(() => setStage('playing'), AFTER_PAGE_MS),
      setTimeout(() => setStage('leaving'), AFTER_PAGE_MS + SHOW_FOR_MS[usePreferences.getState().saveAnimation]),
    ];
    return () => timers.forEach(clearTimeout);
  }, [serial]);
  useEffect(() => {
    if (stage !== 'leaving') return;
    const timer = setTimeout(() => {
      dismiss();
      // Back to the start, or the next moment would flash up already leaving.
      setStage('waiting');
    }, LEAVE_MS);
    return () => clearTimeout(timer);
  }, [stage, dismiss]);

  return (
    <div
      role="status"
      className="pointer-events-none fixed inset-x-0 bottom-[calc(6.25rem+env(safe-area-inset-bottom))] z-30 flex justify-center px-4"
    >
      {moment && stage !== 'waiting' && (
        <PeopleProvider members={moment.members ?? []} me={moment.me ?? null}>
          <Card key={moment.serial} moment={moment} leaving={stage === 'leaving'} onClose={() => setStage('leaving')} />
        </PeopleProvider>
      )}
    </div>
  );
}

function Card({ moment, leaving, onClose }: { moment: Moment; leaving: boolean; onClose: () => void }) {
  const personStyle = usePersonStyle();
  const nameOf = (id: string) => moment.members?.find((m) => m.id === id)?.name ?? 'Someone';
  const paid = (id: string) => ({ background: tileColor(personStyle(id, nameOf(id)).background), name: nameOf(id) });
  return (
    <button
      type="button"
      onClick={onClose}
      data-leaving={leaving || undefined}
      className="moment pointer-events-auto block w-full max-w-sm overflow-hidden rounded-2xl text-left text-on-person shadow-[0_18px_50px_-12px_rgb(0_0_0/0.45)] outline-offset-4"
      style={{ background: SCENE_COLORS[moment.scene] }}
    >
      <span className="block h-[168px] pt-3">
        <Scene
          name={moment.scene}
          emoji={moment.emoji}
          paid={moment.between && [paid(moment.between[0]), paid(moment.between[1])]}
        />
      </span>
      <span className="block px-4 pt-3 pb-4">
        <span className="flex items-baseline justify-between gap-3">
          <span className="line-clamp-2 min-w-0 text-xl leading-tight font-bold break-words">{moment.title}</span>
          {moment.amountPaise !== undefined && (
            <span className="tabular shrink-0 text-2xl leading-none font-extrabold">{rupees(moment.amountPaise)}</span>
          )}
        </span>
        {moment.note && <span className="mt-0.5 block text-sm font-medium text-pretty">{moment.note}</span>}
        {moment.shares && moment.shares.length > 1 && (
          <span aria-hidden className="moment-shares mt-3 flex h-4 gap-[3px] overflow-hidden rounded-md">
            {moment.shares.map((share, i) => (
              <span
                key={share.memberId}
                className="min-w-1 rounded-[3px] shadow-[inset_0_0_0_1.5px_#172027]"
                style={
                  {
                    '--i': i,
                    flex: `${share.paise} 0 0`,
                    background: tileColor(personStyle(share.memberId, nameOf(share.memberId)).background),
                  } as React.CSSProperties
                }
              />
            ))}
          </span>
        )}
      </span>
    </button>
  );
}

/** "You" are ink in most themes, which would vanish into the drawing's outlines. */
const tileColor = (background: unknown): string =>
  background === 'var(--color-bar)' || background === undefined ? '#ffffff' : String(background);
