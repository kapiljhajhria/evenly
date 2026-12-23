import type { SceneName } from '../moments/moments.js';
import type { Paid } from '../moments/scenes.js';
import { SceneTile } from '../moments/SceneTile.js';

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
          <SceneTile scene={scene} label={label} paid={PAID} delayMs={(i % 4) * 160} />
        </li>
      ))}
    </ul>
  );
}
