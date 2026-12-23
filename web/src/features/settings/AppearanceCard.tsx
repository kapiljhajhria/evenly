import type { ChangeEvent, ReactNode } from 'react';
import { Card, Heading, Segmented } from '../../components/ui.js';
import type { Appearance, DarkStyle, MaterialColor, ThemeChoice, ThemeFamily } from '../../lib/theme.js';
import { APPEARANCES, DARK_STYLES, MATERIAL_COLORS, THEME_CHOICES, currentPlatform, resolveFamily } from '../../lib/theme.js';
import { revealTheme } from '../../lib/transitions.js';
import { currencyDigits, moneyIn } from '@app/shared';
import { guessCurrency } from '../../lib/currencies.js';
import { usePreferences, type SaveAnimation, type TextSize } from '../../stores/preferences.js';
import { celebrate } from '../moments/moments.js';

/** Literal colours: each swatch must show its own theme, not the one in use. */
const PREVIEWS: Record<ThemeFamily, { page: string; head: string; bar: string; button: string; radius: number }> = {
  evenly: { page: '#f2f5f6', head: '#f2f5f6', bar: '#172027', button: '#172027', radius: 5 },
  marigold: { page: '#f6f8f5', head: '#ffb81c', bar: '#15211b', button: '#15211b', radius: 3 },
  monsoon: { page: '#eef4f1', head: '#0f5a52', bar: '#f5e6a8', button: '#0f5a52', radius: 4 },
  ios: { page: '#f2f2f7', head: '#f2f2f7', bar: '#0062cc', button: '#0062cc', radius: 5 },
  material: { page: '#f5fbf5', head: '#cfe9d9', bar: '#1e6b4c', button: '#1e6b4c', radius: 6 },
  contrast: { page: '#ffffff', head: '#ffffff', bar: '#000000', button: '#000000', radius: 0 },
};

const THEME_LABELS: Record<ThemeChoice, string> = {
  auto: 'Automatic',
  evenly: 'Table',
  marigold: 'Marigold',
  monsoon: 'Monsoon',
  ios: 'iPhone',
  material: 'Android',
  contrast: 'High contrast',
};

const APPEARANCE_LABELS: Record<Appearance, string> = { system: 'Like my device', light: 'Light', dark: 'Dark' };

const MATERIAL_SWATCHES: Record<MaterialColor, { name: string; color: string }> = {
  sage: { name: 'Sage', color: '#1e6b4c' },
  moss: { name: 'Moss', color: '#536324' },
  honey: { name: 'Honey', color: '#765512' },
  clay: { name: 'Clay', color: '#854a2e' },
  rose: { name: 'Rose', color: '#86444e' },
  berry: { name: 'Berry', color: '#804564' },
  sky: { name: 'Sky', color: '#29608b' },
  teal: { name: 'Teal', color: '#03696d' },
  stone: { name: 'Stone', color: '#455650' },
};

const DARK_LABELS: Record<DarkStyle, { name: string; hint: string; page: string; bar: string }> = {
  grey: { name: 'Dark grey', hint: 'Softer on the eyes', page: '#1d2024', bar: '#3a4047' },
  black: { name: 'Pitch black', hint: 'For AMOLED screens', page: '#000000', bar: '#26292d' },
};

const TEXT_LABELS: readonly (readonly [TextSize, string])[] = [['normal', 'Normal'], ['large', 'Large'], ['larger', 'Larger']];
const SAVE_LABELS: readonly (readonly [SaveAnimation, string])[] = [['full', 'Full'], ['short', 'Short'], ['off', 'Off']];

/** How the look is set now, in a few words for the settings list. */
export function useLookSummary(): string {
  const { theme, appearance, darkStyle, textSize } = usePreferences();
  const light = { system: 'like your device', light: 'light', dark: DARK_LABELS[darkStyle].name.toLowerCase() }[appearance];
  return `${THEME_LABELS[theme]}, ${light}${textSize === 'normal' ? '' : `, ${textSize} text`}`;
}

/** Repaint from where the tap was; from the keyboard, from the middle. */
const from = (event: ChangeEvent<HTMLInputElement>) => {
  const box = event.target.closest('label')?.getBoundingClientRect();
  return box ? { clientX: box.x + box.width / 2, clientY: box.y + box.height / 2 } : null;
};

export function AppearanceCard() {
  const {
    theme, setTheme, appearance, setAppearance, darkStyle, setDarkStyle, materialColor, setMaterialColor,
    textSize, setTextSize, saveAnimation, setSaveAnimation,
  } = usePreferences();
  const platform = currentPlatform();
  const family = resolveFamily(theme, platform);

  return (
    <>
    <Card className="space-y-4">
      <Heading aside="this device">Theme</Heading>

      <fieldset>
        <legend className="sr-only">Light or dark</legend>
        <div className="flex gap-1 rounded-xl bg-track p-1">
          {APPEARANCES.map((value) => (
            <label
              key={value}
              className="flex min-h-11 flex-auto cursor-pointer items-center justify-center rounded-lg px-2 text-base font-semibold text-slate-700 transition has-[:checked]:bg-white has-[:checked]:text-slate-900 has-[:checked]:ring-1 has-[:checked]:ring-slate-200 has-[:checked]:ring-inset has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-brand-600"
            >
              <input
                type="radio"
                name="appearance"
                value={value}
                checked={appearance === value}
                onChange={(event) => revealTheme(from(event), () => setAppearance(value))}
                className="sr-only"
              />
              {APPEARANCE_LABELS[value]}
            </label>
          ))}
        </div>
      </fieldset>

            {/* High contrast is black already, and says nothing in light mode. */}
      {appearance !== 'light' && family !== 'contrast' && (
        <fieldset className="settle-in">
          <legend className="mb-2 text-sm font-semibold">When it’s dark</legend>
          <div className="grid grid-cols-2 gap-2">
            {DARK_STYLES.map((value) => (
              <label
                key={value}
                className="flex min-h-14 cursor-pointer items-center gap-3 rounded-xl bg-white px-3 py-2 ring-1 ring-slate-300 transition ring-inset hover:ring-slate-400 has-[:checked]:ring-2 has-[:checked]:ring-brand-500 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-brand-600"
              >
                <input
                  type="radio"
                  name="dark-style"
                  value={value}
                  checked={darkStyle === value}
                  onChange={(event) => revealTheme(from(event), () => setDarkStyle(value))}
                  className="sr-only"
                />
                <span
                  aria-hidden
                  className="grid size-9 shrink-0 content-center gap-1 rounded-lg px-1.5 ring-1 ring-slate-300"
                  style={{ background: DARK_LABELS[value].page }}
                >
                  <span className="h-1.5 rounded-full bg-[#edf2f4]" />
                  <span className="h-1.5 w-3/5 rounded-full" style={{ background: DARK_LABELS[value].bar }} />
                </span>
                <span className="min-w-0 text-base leading-tight font-semibold">
                  {DARK_LABELS[value].name}
                  <span className="block text-xs font-normal text-slate-500">{DARK_LABELS[value].hint}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
      )}

      <fieldset>
        <legend className="sr-only">Style</legend>
        <div className="grid grid-cols-3 gap-x-3 gap-y-4 pt-1 sm:grid-cols-4">
          {THEME_CHOICES.map((value) => (
            <Choice
              key={value}
              name="theme"
              checked={theme === value}
              onChange={(event) => revealTheme(from(event), () => setTheme(value))}
              preview={<Preview family={resolveFamily(value, platform)} />}
            >
              {THEME_LABELS[value]}
            </Choice>
          ))}
        </div>
        <p className="mt-3 text-sm text-pretty text-slate-500">
          Automatic is the iPhone theme on iPhone and iPad, Android on Android, and Table elsewhere. Here it is{' '}
          {THEME_LABELS[resolveFamily('auto', platform)]}. Only the look changes; nothing moves.
        </p>
      </fieldset>

      {family === 'material' && (
        <fieldset>
          <legend className="mb-2 text-sm font-semibold">Android theme colour</legend>
          <div className="flex flex-wrap gap-2">
            {MATERIAL_COLORS.map((value) => (
              <label
                key={value}
                className="flex min-h-11 cursor-pointer items-center gap-2 rounded-btn bg-white py-1 pr-4 pl-2 text-base ring-1 ring-slate-300 transition ring-inset hover:ring-slate-400 has-[:checked]:bg-brand-50 has-[:checked]:font-semibold has-[:checked]:ring-2 has-[:checked]:ring-brand-500 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-brand-600"
              >
                <input
                  type="radio"
                  name="material-color"
                  value={value}
                  checked={materialColor === value}
                  onChange={(event) => revealTheme(from(event), () => setMaterialColor(value))}
                  className="sr-only"
                />
                <span aria-hidden className="size-7 rounded-full" style={{ background: MATERIAL_SWATCHES[value].color }} />
                {MATERIAL_SWATCHES[value].name}
              </label>
            ))}
          </div>
                </fieldset>
      )}
    </Card>

    <Card className="space-y-3">
      <div>
        <Heading>Text size</Heading>
        <p className="text-sm text-pretty text-slate-500">On top of the size your phone or browser is set to.</p>
      </div>
      <Segmented label="Text size" value={textSize} options={TEXT_LABELS} onChange={setTextSize} />
    </Card>

    <Card className="space-y-3">
      <div>
        <Heading>Animation after saving</Heading>
        <p className="text-sm text-pretty text-slate-500">
          The little scene when you add an expense or settle up. Pick one to see it. Off, the new entry just lights up in
          the list.
        </p>
      </div>
      <Segmented
        label="Animation after saving"
        value={saveAnimation}
        options={SAVE_LABELS}
        onChange={(value) => {
          setSaveAnimation(value);
          celebrate({ scene: 'food', title: 'Lunch', amount: exampleAmount(), note: 'This is how it plays' });
        }}
      />
    </Card>
    </>
  );
}

function Choice({
  name,
  checked,
  onChange,
  preview,
  children,
}: {
  name: string;
  checked: boolean;
    onChange: (event: ChangeEvent<HTMLInputElement>) => void;
  preview: ReactNode;
  children: ReactNode;
}) {
  return (
    <label className="group/choice block cursor-pointer text-sm font-semibold">
      <input type="radio" name={name} checked={checked} onChange={onChange} className="peer sr-only" />
      <span
        className={`block overflow-hidden rounded-xl transition peer-focus-visible:outline-2 peer-focus-visible:outline-offset-4 peer-focus-visible:outline-brand-600 ${
          checked ? 'shadow-[0_0_0_2px_var(--color-paper),0_0_0_5px_var(--color-slate-900)]' : 'ring-1 ring-slate-300 group-hover/choice:ring-slate-400'
        }`}
      >
        {preview}
      </span>
      <span className="mt-2 block">{children}</span>
    </label>
  );
}

/** The theme in miniature: the group page's bars on its head colour, a button below. */
function Preview({ family }: { family: ThemeFamily }) {
  const c = PREVIEWS[family];
  const piece = (background: string, flex: number) => (
    <span className="h-3" style={{ background, flex, borderRadius: c.radius }} />
  );
  return (
    <span aria-hidden className="block" style={{ background: c.page }}>
      <span className="block space-y-1 px-2.5 pt-2.5 pb-2" style={{ background: c.head }}>
        <span className="flex">{piece(c.bar, 1)}</span>
        <span className="flex gap-1">
          {piece(c.bar, 2)}
          <span className="flex flex-[4.5] overflow-hidden" style={{ borderRadius: c.radius }}>
            <span className="h-3 flex-1 bg-[var(--person-3)]" />
            <span className="h-3 flex-1 bg-[var(--person-1)]" />
            <span className="h-3 flex-1 bg-[var(--person-2)]" />
          </span>
        </span>
      </span>
      <span className="flex px-2.5 pt-1.5 pb-2.5">
        <span className="h-2.5 flex-1" style={{ background: c.button, borderRadius: c.radius }} />
      </span>
    </span>
  );
}

/** 1,200 of the local currency. */
function exampleAmount(): string {
  const currency = guessCurrency();
  return moneyIn(currency)(1200 * 10 ** currencyDigits(currency));
}
