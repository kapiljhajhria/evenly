import { detectPlatform, type Platform } from './platform.js';
import { writeLocal } from './storage.js';

/**
 * How the app looks on this device. Only paint changes: every theme is a set
 * of colour, font and radius tokens (see themes.css) that the same components
 * read, so nothing moves and nothing behaves differently between them.
 */
export type ThemeChoice = 'auto' | 'evenly' | 'marigold' | 'monsoon' | 'ios' | 'material' | 'contrast';
export type ThemeFamily = Exclude<ThemeChoice, 'auto'>;
export type Appearance = 'system' | 'light' | 'dark';
/** What dark means: a dark grey page, or true black, which switches OLED pixels off. */
export type DarkStyle = 'grey' | 'black';
export type MaterialColor = 'sage' | 'moss' | 'honey' | 'clay' | 'rose' | 'berry' | 'sky' | 'teal' | 'stone';

export const THEME_CHOICES: readonly ThemeChoice[] = [
  'auto', 'evenly', 'marigold', 'monsoon', 'ios', 'material', 'contrast',
];
export const APPEARANCES: readonly Appearance[] = ['system', 'light', 'dark'];
export const DARK_STYLES: readonly DarkStyle[] = ['grey', 'black'];
export const MATERIAL_COLORS: readonly MaterialColor[] = [
  'sage', 'moss', 'honey', 'clay', 'rose', 'berry', 'sky', 'teal', 'stone',
];

export const isThemeChoice = (value: unknown): value is ThemeChoice =>
  THEME_CHOICES.includes(value as ThemeChoice);
export const isAppearance = (value: unknown): value is Appearance => APPEARANCES.includes(value as Appearance);
export const isDarkStyle = (value: unknown): value is DarkStyle => DARK_STYLES.includes(value as DarkStyle);
export const isMaterialColor = (value: unknown): value is MaterialColor =>
  MATERIAL_COLORS.includes(value as MaterialColor);

/** Automatic: look native where there is a native look to match. */
export function resolveFamily(choice: ThemeChoice, platform: Platform): ThemeFamily {
  if (choice !== 'auto') return choice;
  if (platform === 'ios') return 'ios';
  if (platform === 'android') return 'material';
  return 'evenly';
}

/** iPadOS asks for desktop sites and says "Macintosh"; touch gives it away. */
export function currentPlatform(): Platform {
  const platform = detectPlatform();
  if (platform === 'desktop' && /Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1) return 'ios';
  return platform;
}

/**
 * Read by the inline script in index.html before first paint, so a dark or
 * iOS launch does not flash the default paper first. Keep the keys in step.
 */
export const APPLIED_FAMILY_KEY = 'evenly.theme.applied';

const darkQuery = (): MediaQueryList | null =>
  typeof window !== 'undefined' && window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;

export function applyTheme(choice: ThemeChoice, appearance: Appearance, darkStyle: DarkStyle, color: MaterialColor): void {
  const root = document.documentElement;
  const family = resolveFamily(choice, currentPlatform());
  const dark = appearance === 'dark' || (appearance === 'system' && (darkQuery()?.matches ?? false));
  root.dataset.theme = family;
  root.dataset.mode = dark ? 'dark' : 'light';
    root.dataset.dark = darkStyle;
  root.dataset.seed = color;
  writeLocal(APPLIED_FAMILY_KEY, family);
  syncThemeColor();
}

/** The browser / status bar tint follows the top of the page, whatever the theme. */
function syncThemeColor(): void {
  const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  const head = getComputedStyle(document.documentElement).getPropertyValue('--t-head').trim();
  if (!meta || !head) return;
  meta.content = toHex(head) ?? meta.content;
}

/** oklch() is not understood everywhere theme-color is; a pixel is. */
function toHex(color: string): string | null {
  const ctx = document.createElement('canvas').getContext('2d');
  if (!ctx) return null;
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, 1, 1);
  const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data;
  return `#${[r, g, b].map((n) => (n ?? 0).toString(16).padStart(2, '0')).join('')}`;
}

/** Re-apply when the system switches between light and dark (sunset, Control Centre). */
export function onSystemAppearanceChange(listener: () => void): void {
  darkQuery()?.addEventListener('change', listener);
}
