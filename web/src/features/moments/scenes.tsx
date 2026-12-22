import { useId, type CSSProperties, type ReactNode } from 'react';
import { PRESET_CATEGORIES } from '@app/shared';
import type { SceneName } from './moments.js';

/**
 * One drawing per kind of event, 200 by 112, in the app's own flat shapes and
 * people colours. Each part is a <Move>: a group with one named movement from
 * moments.css and the second it starts.
 */
const INK = '#172027';
const WHITE = '#ffffff';
const person = (n: number) => `var(--person-${n})`;

/** The card behind each scene. */
export const SCENE_COLORS: Record<SceneName, string> = {
  food: person(1), snacks: person(2), groceries: person(4), drinks: person(6), stay: person(3), travel: person(0),
  transport: person(2), fuel: person(7), shopping: person(5), activities: person(3), bills: person(8), other: person(0),
    // Pale: the two people on it can be any of the colours.
  payment: '#c4ebe2', even: person(2), group: person(6), joined: person(4), tab: person(8), edited: person(8),
  deleted: person(7), restored: person(4),
};

function Move({ as, at = 0, origin, children, style }: { as: string; at?: number; origin?: string; children?: ReactNode; style?: CSSProperties }) {
  return (
    <g className={`mv mv-${as}`} style={{ '--at': `${at}s`, transformOrigin: origin, ...style } as CSSProperties}>
      {children}
    </g>
  );
}

function Face({ x, y, gap = 13, color = INK, smile = true }: { x: number; y: number; gap?: number; color?: string; smile?: boolean }) {
  return (
    <g>
      <Move as="blink">
        <circle cx={x - gap / 2} cy={y} r="2.4" fill={color} />
        <circle cx={x + gap / 2} cy={y} r="2.4" fill={color} />
      </Move>
      {smile && <path d={`M${x - 3.5} ${y + 5}q3.5 3.6 7 0`} fill="none" stroke={color} strokeWidth="1.8" strokeLinecap="round" />}
    </g>
  );
}

const line = { fill: 'none', stroke: INK, strokeWidth: 3, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;
const Ground = () => <path d="M18 104h164" {...line} />;

function Wheel({ x, y, r = 10 }: { x: number; y: number; r?: number }) {
  return (
    <Move as="roll">
      <circle cx={x} cy={y} r={r} fill={INK} />
      <circle cx={x} cy={y} r={r * 0.42} fill={WHITE} />
      <path d={`M${x} ${y - r * 0.42}V${y + r * 0.42}`} stroke={INK} strokeWidth="1.8" />
    </Move>
  );
}

const Tick = ({ x, y, at }: { x: number; y: number; at: number }) => (
  <Move as="pop" at={at}>
    <circle cx={x} cy={y} r="13" fill="#08664f" />
    <path d={`m${x - 5.5} ${y + 0.5} 4 4 7.5-8.5`} fill="none" stroke={WHITE} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
  </Move>
);

/** The app's two bars, as a pair of characters. */
function Bars({ top, bottom, topAs, bottomAs, at = 0 }: { top: string; bottom: string; topAs: string; bottomAs: string; at?: number }) {
  return (
    <>
      <Move as={topAs} at={at} origin="0% 50%">
        <rect x="46" y="40" width="108" height="27" rx="9" fill={top} />
        <Face x={136} y={51} color={top === INK ? WHITE : INK} />
      </Move>
      <Move as={bottomAs} at={at} origin="0% 50%">
        <rect x="46" y="73" width="108" height="27" rx="9" fill={bottom} />
        <Face x={136} y={84} color={bottom === INK ? WHITE : INK} />
      </Move>
    </>
  );
}

function Bin({ falls }: { falls: boolean }) {
  return (
    <>
      <Move as={falls ? 'fall-in' : 'jump-out'} at={0.35}>
        <rect x="76" y="50" width="48" height="16" rx="6" fill={person(1)} />
        <Face x={100} y={56} gap={11} smile={!falls} />
      </Move>
      <path d="M72 62h56l-5 42H77Z" fill={WHITE} stroke={INK} strokeWidth="3" strokeLinejoin="round" />
      <path d="M91 72v22M109 72v22" {...line} />
      <Move as="lid" at={0.15} origin="100% 100%">
        <path d="M67 58h66M91 58v-7h18v7" {...line} strokeWidth="5" />
      </Move>
      <Ground />
    </>
  );
}

const CONFETTI = [[30, 1], [52, 3], [70, 0], [92, 5], [112, 4], [133, 1], [152, 3], [172, 0], [42, 5], [122, 6], [162, 4], [82, 6]] as const;

const Confetti = ({ at }: { at: number }) =>
  CONFETTI.map(([x, color], i) => (
    <Move key={x} as="confetti" at={at + (i % 5) * 0.09}>
      <rect x={x} y="2" width="9" height="5" rx="1.5" fill={person(color)} stroke={INK} strokeWidth="1" transform={`rotate(${i * 37} ${x} 4)`} />
    </Move>
  ));

const Bag = ({ x, color, at }: { x: number; color: string; at: number }) => (
  <Move as="hop" at={at} origin="50% 100%">
    <path d={`M${x + 12} 58v-8a11 11 0 0 1 22 0v8`} {...line} />
    <path d={`M${x} 56h46l4 48h-54Z`} fill={color} stroke={INK} strokeWidth="3" strokeLinejoin="round" />
    <Face x={x + 23} y={76} />
  </Move>
);

const Glass = ({ x, as, color }: { x: number; as: string; color: string }) => (
  <Move as={as} at={0.55} origin="50% 100%">
    <rect x={x} y="44" width="38" height="58" rx="6" fill={WHITE} />
    <Move as="fill-up" at={0.1} origin="50% 100%">
      <rect x={x} y="58" width="38" height="44" rx="6" fill={color} />
      <path d={`M${x} 60a7 7 0 0 1 12-3 8 8 0 0 1 14 0 7 7 0 0 1 12 3v5h-38Z`} fill={WHITE} />
    </Move>
    <rect x={x} y="44" width="38" height="58" rx="6" fill="none" stroke={INK} strokeWidth="3" />
    <Face x={x + 19} y={80} />
  </Move>
);

function Receipt({ stamped }: { stamped: boolean }) {
  const below = useId();
  return (
    <>
      <clipPath id={below}>
        <rect y="17" width="200" height="95" />
      </clipPath>
      <g clipPath={`url(#${below})`}>
        <Move as="print" at={0.15}>
          <path d="M68 16h64v78l-8-6-8 6-8-6-8 6-8-6-8 6-8-6-8 6Z" fill={WHITE} stroke={INK} strokeWidth="3" strokeLinejoin="round" />
          <path d="M80 34h40M80 44h28" {...line} strokeWidth="2.6" />
          <Face x={100} y={62} />
        </Move>
      </g>
      <rect x="52" y="10" width="96" height="14" rx="7" fill={INK} />
      {stamped && <Tick x={134} y={78} at={1.15} />}
    </>
  );
}

const SCENES: Record<SceneName, (emoji?: string) => ReactNode> = {
  food: () => (
    <>
      {[84, 100, 116].map((x, i) => (
        <Move key={x} as="steam" at={0.7 + i * 0.18}>
          <path d={`M${x} 48q-5-6 0-12t0-12`} {...line} stroke={WHITE} />
        </Move>
      ))}
      <path d="M62 64h76a38 38 0 0 1-76 0Z" fill={WHITE} stroke={INK} strokeWidth="3" strokeLinejoin="round" />
      <path d="M70 64q6-9 13 0 6-9 13 0 6-9 13 0 6-9 13 0" {...line} stroke={person(2)} strokeWidth="5" />
      <Face x={100} y={78} />
      <Move as="lift" at={0.3} origin="100% 100%">
        <path d="M60 62a40 36 0 0 1 80 0Z" fill={person(8)} stroke={INK} strokeWidth="3" strokeLinejoin="round" />
        <circle cx="100" cy="23" r="5" fill={INK} />
      </Move>
      <Ground />
    </>
  ),
  snacks: () => (
    <>
      {[[74, 0.25], [88, 0.5], [100, 0.3], [113, 0.62], [126, 0.42], [94, 0.85], [108, 0.95]].map(([x, at], i) => (
        <Move key={i} as={i % 2 ? 'burst-r' : 'burst-l'} at={at!}>
          <path d={`M${x} 46a6 6 0 1 1 5-9 6 6 0 1 1 7 8 6 6 0 0 1-12 1Z`} fill={WHITE} stroke={INK} strokeWidth="2.4" />
        </Move>
      ))}
      <Move as="wobble" at={0.2} origin="50% 100%">
        <path d="M66 50h68l-8 54H74Z" fill={WHITE} stroke={INK} strokeWidth="3" strokeLinejoin="round" />
        <path d="M80 51l3 52h9l-2-52ZM110 51l-2 52h9l3-52Z" fill={person(1)} />
        <Face x={100} y={74} />
      </Move>
      <Ground />
    </>
  ),
  groceries: () => (
    <>
      <Move as="drop" at={0.15}><path d="M76 60 70 30l12 3Z" fill={person(6)} stroke={INK} strokeWidth="2.6" strokeLinejoin="round" /><path d="m76 31-5-9m5 9 4-10" {...line} stroke="#08664f" /></Move>
      <Move as="drop" at={0.4}><path d="M92 62V30l5-7h10l5 7v32Z" fill={WHITE} stroke={INK} strokeWidth="2.6" strokeLinejoin="round" /><path d="M92 40h20" stroke={person(3)} strokeWidth="6" /></Move>
      <Move as="drop" at={0.65}><circle cx="127" cy="48" r="11" fill={person(1)} stroke={INK} strokeWidth="2.6" /><path d="M127 37q0-6 5-8" {...line} strokeWidth="2.4" /></Move>
      <Move as="squash" at={0.55} origin="50% 100%">
        <path d="M60 56h80l-5 48H65Z" fill={person(7)} stroke={INK} strokeWidth="3" strokeLinejoin="round" />
        <Face x={100} y={76} />
      </Move>
      <Ground />
    </>
  ),
  drinks: () => (
    <>
      <Glass x={54} as="clink-l" color={person(2)} />
      <Glass x={108} as="clink-r" color={person(1)} />
      {[[92, 36, 'burst-l'], [100, 30, 'burst-u'], [108, 36, 'burst-r']].map(([x, y, as]) => (
        <Move key={x} as={as as string} at={0.95}><circle cx={x} cy={y} r="4" fill={WHITE} stroke={INK} strokeWidth="2" /></Move>
      ))}
      <Ground />
    </>
  ),
  stay: () => (
    <>
      <Move as="moon" at={0.1}><path d="M160 22a15 15 0 1 0 12 24 18 18 0 0 1-12-24Z" fill={WHITE} stroke={INK} strokeWidth="2.6" strokeLinejoin="round" /></Move>
      {[[92, 44, 0.7], [104, 34, 1.05], [117, 23, 1.4]].map(([x, y, at]) => (
        <Move key={x} as="steam" at={at!}><path d={`M${x} ${y}h8l-8 9h8`} {...line} stroke={WHITE} /></Move>
      ))}
      <path d="M36 50v54M36 94h128M164 78v26" {...line} strokeWidth="5" />
      <rect x="42" y="66" width="34" height="16" rx="7" fill={WHITE} stroke={INK} strokeWidth="2.6" />
      <circle cx="68" cy="68" r="14" fill={person(6)} stroke={INK} strokeWidth="2.6" />
      <path d="M60 68q3 3 6 0M71 68q3 3 6 0" {...line} strokeWidth="2.2" />
      <Move as="breathe" origin="50% 100%"><path d="M78 92V80q0-10 12-10h58q14 0 14 14v8Z" fill={person(1)} stroke={INK} strokeWidth="2.6" strokeLinejoin="round" /></Move>
    </>
  ),
  travel: () => (
    <>
      <Move as="drift" at={0}><path d="M30 44a9 9 0 0 1 9-9 12 12 0 0 1 22 2 8 8 0 0 1 1 16H38a8 8 0 0 1-8-9Z" fill={WHITE} opacity="0.85" /></Move>
      <Move as="drift" at={0.3}><path d="M138 84a8 8 0 0 1 9-8 11 11 0 0 1 20 2 7 7 0 0 1 0 14h-22a7 7 0 0 1-7-8Z" fill={WHITE} opacity="0.85" /></Move>
      <path className="mv-trail" d="M14 98Q64 96 100 60" fill="none" stroke={WHITE} strokeWidth="3" strokeLinecap="round" pathLength="1" />
      <Move as="fly" at={0.1}>
        <g transform="rotate(-20 112 54)">
          <path d="M66 54h70q18 0 24 9-6 7-24 7H82Z" fill={WHITE} stroke={INK} strokeWidth="3" strokeLinejoin="round" />
          <path d="M66 54 58 36h10l12 18Z" fill={person(1)} stroke={INK} strokeWidth="3" strokeLinejoin="round" />
          <path d="M104 64 88 88h11l24-24Z" fill={person(1)} stroke={INK} strokeWidth="3" strokeLinejoin="round" />
          <Face x={141} y={60} gap={9} smile={false} />
          <path d="M94 60h4M106 60h4M118 60h4" {...line} />
        </g>
      </Move>
    </>
  ),
  transport: () => (
    <>
      <Move as="road"><path d="M-40 104h320" {...line} strokeDasharray="18 14" /></Move>
      <Move as="drive" at={0.05}>
        <Move as="bump" at={0.2}>
          <path d="M44 86V70q0-7 8-8l16-2 12-18h42l16 19 14 3q8 2 8 9v13Z" fill={WHITE} stroke={INK} strokeWidth="3" strokeLinejoin="round" />
          <path d="M78 60 88 48h12v12ZM106 60V48h13l10 12Z" fill={person(3)} stroke={INK} strokeWidth="2.4" strokeLinejoin="round" />
          <path d="M92 42v-8h18v8" fill={person(6)} stroke={INK} strokeWidth="3" strokeLinejoin="round" />
          <path d="M46 72h112" stroke={INK} strokeWidth="5" strokeDasharray="6 6" />
          <Face x={146} y={80} gap={8} smile={false} />
        </Move>
        <Wheel x={70} y={92} />
        <Wheel x={134} y={92} />
      </Move>
    </>
  ),
  fuel: () => (
    <>
      <Move as="squash" at={0.2} origin="50% 100%">
        <rect x="68" y="26" width="50" height="78" rx="8" fill={WHITE} stroke={INK} strokeWidth="3" />
        <rect x="76" y="34" width="34" height="20" rx="4" fill={INK} />
        <Move as="fill-x" at={0.4} origin="0% 50%"><rect x="80" y="40" width="26" height="8" rx="3" fill={person(4)} /></Move>
        <Face x={93} y={70} />
      </Move>
      <Move as="sway" at={0.3} origin="0% 100%"><path d="M118 88h8q8 0 8-8V56q0-8 8-8h2V36l-9-9" {...line} strokeWidth="4" /><path d="M138 26h14v12h-14Z" fill={person(1)} stroke={INK} strokeWidth="2.6" strokeLinejoin="round" /></Move>
      <Move as="drip" at={0.9}><path d="M152 46q6 8 0 12-6-4 0-12Z" fill={person(6)} stroke={INK} strokeWidth="2" /></Move>
      <Ground />
    </>
  ),
  shopping: () => (
    <>
      <Bag x={48} color={person(2)} at={0.1} />
      <Bag x={104} color={person(0)} at={0.35} />
      <Ground />
    </>
  ),
  activities: () => (
    <>
      <path d="m100 58-24 46M100 58l24 46" {...line} strokeWidth="4" />
      <Move as="wheel" at={0} origin="100px 56px" style={{ transformBox: 'view-box' }}>
        <circle cx="100" cy="56" r="38" fill="none" stroke={INK} strokeWidth="3" />
        <path d="M100 18v76M62 56h76M73 29l54 54M127 29 73 83" stroke={INK} strokeWidth="2" />
        {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => {
          const angle = (i * Math.PI) / 4;
          const x = 100 + 38 * Math.cos(angle);
          const y = 56 + 38 * Math.sin(angle);
          return (
            <Move key={i} as="unwheel">
              <rect x={x - 8} y={y - 7} width="16" height="14" rx="5" fill={person(i)} stroke={INK} strokeWidth="2.2" />
            </Move>
          );
        })}
      </Move>
      <circle cx="100" cy="56" r="11" fill={WHITE} stroke={INK} strokeWidth="2.6" />
      <Face x={100} y={54} gap={8} />
      <Ground />
    </>
  ),
  bills: () => <Receipt stamped={false} />,
  tab: () => <Receipt stamped />,
  other: (emoji) => (
    <>
      {emoji && <Move as="drop" at={0.3}><text x="100" y="34" fontSize="30" textAnchor="middle">{emoji}</text></Move>}
      <Bars top={INK} bottom={WHITE} topAs="slide-l" bottomAs="slide-r" />
    </>
  ),
  payment: () => null, // Drawn from who paid whom; see Payment below.
  even: () => (
    <>
      <Bars top={INK} bottom={person(0)} topAs="level" bottomAs="level-late" at={0.1} />
      <Confetti at={0.95} />
    </>
  ),
  group: () => <Table />,
  joined: () => <Table />,
  edited: () => (
    <>
      <rect x="40" y="62" width="120" height="30" rx="10" fill={WHITE} stroke={INK} strokeWidth="3" />
      <path className="mv-trail" d="M54 77h70" pathLength="1" {...line} strokeWidth="5" />
      <Move as="write" at={0.1}>
        <path d="m56 74 5-15 26-34 10 8-26 34Z" fill={person(2)} stroke={INK} strokeWidth="3" strokeLinejoin="round" />
        <path d="m56 74 5-15 10 8Z" fill={WHITE} stroke={INK} strokeWidth="3" strokeLinejoin="round" />
      </Move>
      <Tick x={156} y={62} at={1} />
    </>
  ),
  deleted: () => <Bin falls />,
  restored: () => <Bin falls={false} />,
};

function Table() {
  return (
    <>
      {[[56, 34, 1], [100, 20, 0], [144, 34, 5], [44, 76, 3], [156, 76, 4]].map(([x, y, color], i) => (
        <Move key={i} as="pop" at={0.2 + i * 0.13}>
          <rect x={x! - 14} y={y! - 14} width="28" height="28" rx="9" fill={person(color!)} stroke={INK} strokeWidth="2.6" />
          <Face x={x!} y={y! - 2} gap={10} />
        </Move>
      ))}
      <Move as="pop" at={0.05}>
        <ellipse cx="100" cy="72" rx="42" ry="25" fill={WHITE} stroke={INK} strokeWidth="3" />
        <rect x="84" y="63" width="32" height="6.5" rx="3" fill={INK} />
        <rect x="84" y="74" width="32" height="6.5" rx="3" fill={INK} />
      </Move>
    </>
  );
}

function Payment({ from, to }: { from: Paid; to: Paid }) {
  return (
    <>
      <path d="M48 58Q100 0 152 58" fill="none" stroke={INK} strokeWidth="2.4" strokeLinecap="round" strokeDasharray="1 8" />
      {[[48, from, 'give'], [152, to, 'get']].map(([x, who, as]) => {
        const { background, name } = who as Paid;
        return (
          <Move key={x as number} as={as as string} at={0.2} origin="50% 100%">
            <rect x={(x as number) - 22} y="60" width="44" height="44" rx="13" fill={background} stroke={INK} strokeWidth="3" />
            <text x={x as number} y="97" fontSize="12" fontWeight="700" textAnchor="middle" fill={INK}>{name.slice(0, 2).toUpperCase()}</text>
            <Face x={x as number} y={74} smile={false} />
          </Move>
        );
      })}
      {[0.25, 0.5, 0.75].map((at) => (
        <Move key={at} as="coin" at={at}>
          <circle cx="48" cy="52" r="10" fill={person(2)} stroke={INK} strokeWidth="2.6" />
          <path d="M44.500 48.500h7M44.500 51.500h7M46 48.500q5 0 5 3t-5 3l4 3" fill="none" stroke={INK} strokeWidth="1.4" strokeLinecap="round" />
        </Move>
      ))}
    </>
  );
}

export interface Paid {
  background: string;
  name: string;
}

export function Scene({ name, emoji, paid }: { name: SceneName; emoji?: string; paid?: [Paid, Paid] }) {
  return (
    <svg viewBox="0 0 200 112" className="block h-full w-full overflow-hidden" aria-hidden>
      {name === 'payment' && paid ? <Payment from={paid[0]} to={paid[1]} /> : SCENES[name](emoji)}
    </svg>
  );
}

const PRESETS = new Set(PRESET_CATEGORIES.map((c) => c.id));
/** The scene for an expense's category; your own categories share one, with their icon. */
export const sceneFor = (category: string | null): SceneName =>
  category !== null && PRESETS.has(category) ? (category as SceneName) : 'other';
