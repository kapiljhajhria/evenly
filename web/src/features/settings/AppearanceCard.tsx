import type { ReactNode } from 'react';
import { Card } from '../../components/ui.js';
import type { Appearance, MaterialColor, ThemeChoice, ThemeFamily } from '../../lib/theme.js';
import { APPEARANCES, MATERIAL_COLORS, THEME_CHOICES, currentPlatform, resolveFamily } from '../../lib/theme.js';
import { usePreferences } from '../../stores/preferences.js';

/** Literal colours: each swatch must show its own theme, not the one in use. */
const PREVIEWS: Record<ThemeFamily, { page: string; card: string; solid: string; line: string }> = {
  evenly: { page: '#f8f5ee', card: '#fffdf9', solid: '#2b2723', line: '#e9c46a' },
  ios: { page: '#f2f2f7', card: '#ffffff', solid: '#007aff', line: '#c7c7cc' },
  material: { page: '#e6efe8', card: '#f7fbf8', solid: '#3f6b54', line: '#a9c7e8' },
};

const FAMILY_NAMES: Record<ThemeFamily, string> = { evenly: 'Evenly', ios: 'iOS', material: 'Material' };

const THEME_LABELS: Record<ThemeChoice, { name: string; note: string }> = {
  auto: { name: 'Automatic', note: 'iOS on iPhone and iPad, Material on Android' },
  evenly: { name: 'Evenly', note: 'Paper and ink, the house style' },
  ios: { name: 'iOS', note: 'System fonts and colours, like Settings' },
  material: { name: 'Material', note: 'Tonal colours, rounder corners' },
};

const APPEARANCE_LABELS: Record<Appearance, string> = { system: 'System', light: 'Light', dark: 'Dark' };

const MATERIAL_SWATCHES: Record<MaterialColor, { name: string; color: string }> = {
  sage: { name: 'Sage', color: '#3f6b54' },
  clay: { name: 'Clay', color: '#8a5a3c' },
  teal: { name: 'Teal', color: '#2f6a73' },
};

export function AppearanceCard() {
  const { theme, setTheme, appearance, setAppearance, materialColor, setMaterialColor } = usePreferences();
  const platform = currentPlatform();
  const family = resolveFamily(theme, platform);

  return (
    <Card className="space-y-5">
      <div>
        <p className="font-display text-lg font-semibold">Appearance</p>
        <p className="text-sm text-slate-500">Only changes how Evenly looks on this device. Nothing moves.</p>
      </div>

      <fieldset>
        <legend className="mb-2 text-sm font-medium text-slate-700">Light or dark</legend>
        <div className="grid grid-cols-3 gap-1 rounded-full bg-slate-100 p-1 ring-1 ring-slate-200">
          {APPEARANCES.map((value) => (
            <label
              key={value}
              className="flex min-h-11 cursor-pointer items-center justify-center rounded-full text-sm font-medium text-slate-600 transition has-[:checked]:bg-white has-[:checked]:text-slate-900 has-[:checked]:shadow-[0_1px_3px_rgb(0_0_0/0.12)] has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-brand-600"
            >
              <input
                type="radio"
                name="appearance"
                value={value}
                checked={appearance === value}
                onChange={() => setAppearance(value)}
                className="sr-only"
              />
              {APPEARANCE_LABELS[value]}
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset>
        <legend className="mb-2 text-sm font-medium text-slate-700">Style</legend>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {THEME_CHOICES.map((value) => (
            <Choice
              key={value}
              name="theme"
              checked={theme === value}
              onChange={() => setTheme(value)}
              preview={<Preview family={resolveFamily(value, platform)} />}
            >
              <span className="block font-medium text-slate-900">{THEME_LABELS[value].name}</span>
              <span className="block text-xs text-pretty text-slate-500">
                {value === 'auto' ? `Here: ${FAMILY_NAMES[family]}. ${THEME_LABELS.auto.note}` : THEME_LABELS[value].note}
              </span>
            </Choice>
          ))}
        </div>
      </fieldset>

      {family === 'material' && (
        <fieldset>
          <legend className="mb-2 text-sm font-medium text-slate-700">Material colour</legend>
          <div className="flex flex-wrap gap-2">
            {MATERIAL_COLORS.map((value) => (
              <label
                key={value}
                className="flex min-h-11 cursor-pointer items-center gap-2 rounded-full bg-white py-1 pr-4 pl-1.5 text-sm ring-1 ring-slate-200 transition hover:bg-slate-50 has-[:checked]:bg-brand-50 has-[:checked]:ring-2 has-[:checked]:ring-brand-500 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-brand-600"
              >
                <input
                  type="radio"
                  name="material-color"
                  value={value}
                  checked={materialColor === value}
                  onChange={() => setMaterialColor(value)}
                  className="sr-only"
                />
                <span
                  aria-hidden
                  className="size-8 rounded-full ring-2 ring-white"
                  style={{ background: MATERIAL_SWATCHES[value].color }}
                />
                {MATERIAL_SWATCHES[value].name}
              </label>
            ))}
          </div>
        </fieldset>
      )}
    </Card>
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
  onChange: () => void;
  preview: ReactNode;
  children: ReactNode;
}) {
  return (
    <label
      className={`flex cursor-pointer flex-col gap-2 rounded-xl p-2 text-sm ring-1 transition has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-brand-600 ${
        checked ? 'bg-brand-50 ring-2 ring-brand-500' : 'bg-white ring-slate-200 hover:bg-slate-50'
      }`}
    >
      <input type="radio" name={name} checked={checked} onChange={onChange} className="sr-only" />
      {preview}
      <span className="px-1 pb-1">{children}</span>
    </label>
  );
}

/** A thumbnail of the theme: page, one card with a line of text, one button. */
function Preview({ family }: { family: ThemeFamily }) {
  const c = PREVIEWS[family];
  const round = family === 'material' ? 10 : family === 'ios' ? 7 : 6;
  return (
    <span aria-hidden className="block h-16 overflow-hidden rounded-lg p-2" style={{ background: c.page }}>
      <span className="flex h-full flex-col justify-between p-1.5" style={{ background: c.card, borderRadius: round }}>
        <span className="block h-1.5 w-3/5 rounded-full" style={{ background: c.line }} />
        <span className="block h-3 w-2/5 self-end rounded-full" style={{ background: c.solid }} />
      </span>
    </span>
  );
}
