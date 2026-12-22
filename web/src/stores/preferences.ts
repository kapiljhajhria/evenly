import { create } from 'zustand';
import type { DateFormat } from '@app/shared';
import { DEFAULT_DISPLAY_DATE_FORMAT, DEFAULT_INPUT_DATE_FORMAT, isDateFormat } from '@app/shared';
import { readLocal, writeLocal } from '../lib/storage.js';
import type { Appearance, DarkStyle, MaterialColor, ThemeChoice } from '../lib/theme.js';
import { isAppearance, isDarkStyle, isMaterialColor, isThemeChoice } from '../lib/theme.js';

/** The card that plays after you save something (features/moments). */
export const SAVE_ANIMATIONS = ['full', 'short', 'off'] as const;
export type SaveAnimation = (typeof SAVE_ANIMATIONS)[number];
/** On top of the size the browser itself is set to. */
export const TEXT_SIZES = ['normal', 'large', 'larger'] as const;
export type TextSize = (typeof TEXT_SIZES)[number];

/**
 * Per-device display preferences. Kept in localStorage, not Firestore: they
 * change how THIS phone shows things, never what is stored, and nobody else
 * in the group should see them change. A missing or unrecognised saved value
 * (private mode, an old build's key) falls back to the default.
 */
const DISPLAY_KEY = 'evenly.dateFormat.display';
const INPUT_KEY = 'evenly.dateFormat.input';
const AUTO_LOCATION_KEY = 'evenly.autoLocation';
const THEME_KEY = 'evenly.theme';
const APPEARANCE_KEY = 'evenly.appearance';
const DARK_STYLE_KEY = 'evenly.theme.dark';
const MATERIAL_COLOR_KEY = 'evenly.theme.material';
const LAST_SPLIT_KEY = 'evenly.startWithLastSplit';
const SAVE_ANIMATION_KEY = 'evenly.saveAnimation';
const TEXT_SIZE_KEY = 'evenly.textSize';

const loadOne = <T extends string>(key: string, allowed: readonly T[]): T => {
  const saved = readLocal(key);
  return allowed.find((value) => value === saved) ?? allowed[0]!;
};

const load = (key: string, fallback: DateFormat): DateFormat => {
  const saved = readLocal(key);
  return isDateFormat(saved) ? saved : fallback;
};

interface PreferencesState {
  /** Expense list, history, comments, invites, PDF export. */
  displayDateFormat: DateFormat;
  /** The date field on the add/edit expense form. */
  inputDateFormat: DateFormat;
  setDisplayDateFormat: (format: DateFormat) => void;
  setInputDateFormat: (format: DateFormat) => void;
  /** Attach the current location to new expenses without a tap. On unless turned off. */
  autoLocation: boolean;
  setAutoLocation: (on: boolean) => void;
  /** Start a new expense from your last split in that group. On unless turned off. */
  startWithLastSplit: boolean;
  setStartWithLastSplit: (on: boolean) => void;
  saveAnimation: SaveAnimation;
  setSaveAnimation: (value: SaveAnimation) => void;
  textSize: TextSize;
  setTextSize: (value: TextSize) => void;
  /** Look: Automatic picks the iPhone theme on iPhone / iPad, the Android one on Android. */
  theme: ThemeChoice;
  setTheme: (theme: ThemeChoice) => void;
  appearance: Appearance;
  setAppearance: (appearance: Appearance) => void;
    /** Which dark: only matters while the app is dark. */
  darkStyle: DarkStyle;
  setDarkStyle: (style: DarkStyle) => void;
  /** Only shows with the Android theme. */
  materialColor: MaterialColor;
  setMaterialColor: (color: MaterialColor) => void;
}

const loadTheme = (): ThemeChoice => {
  const saved = readLocal(THEME_KEY);
  return isThemeChoice(saved) ? saved : 'auto';
};
const loadAppearance = (): Appearance => {
  const saved = readLocal(APPEARANCE_KEY);
  return isAppearance(saved) ? saved : 'system';
};
const loadDarkStyle = (): DarkStyle => {
  const saved = readLocal(DARK_STYLE_KEY);
  return isDarkStyle(saved) ? saved : 'grey';
};
const loadMaterialColor = (): MaterialColor => {
  const saved = readLocal(MATERIAL_COLOR_KEY);
  return isMaterialColor(saved) ? saved : 'sage';
};

export const usePreferences = create<PreferencesState>((set) => ({
  displayDateFormat: load(DISPLAY_KEY, DEFAULT_DISPLAY_DATE_FORMAT),
  inputDateFormat: load(INPUT_KEY, DEFAULT_INPUT_DATE_FORMAT),
  setDisplayDateFormat: (format) => {
    writeLocal(DISPLAY_KEY, format);
    set({ displayDateFormat: format });
  },
  setInputDateFormat: (format) => {
    writeLocal(INPUT_KEY, format);
    set({ inputDateFormat: format });
  },
  autoLocation: readLocal(AUTO_LOCATION_KEY) !== 'off',
  setAutoLocation: (on) => {
    writeLocal(AUTO_LOCATION_KEY, on ? 'on' : 'off');
    set({ autoLocation: on });
  },
    startWithLastSplit: readLocal(LAST_SPLIT_KEY) !== 'off',
  setStartWithLastSplit: (on) => {
    writeLocal(LAST_SPLIT_KEY, on ? 'on' : 'off');
    set({ startWithLastSplit: on });
  },
  saveAnimation: loadOne(SAVE_ANIMATION_KEY, SAVE_ANIMATIONS),
  setSaveAnimation: (saveAnimation) => {
    writeLocal(SAVE_ANIMATION_KEY, saveAnimation);
    set({ saveAnimation });
  },
  textSize: loadOne(TEXT_SIZE_KEY, TEXT_SIZES),
  setTextSize: (textSize) => {
    writeLocal(TEXT_SIZE_KEY, textSize);
    set({ textSize });
  },
  theme: loadTheme(),
  setTheme: (theme) => {
    writeLocal(THEME_KEY, theme);
    set({ theme });
  },
  appearance: loadAppearance(),
  setAppearance: (appearance) => {
    writeLocal(APPEARANCE_KEY, appearance);
    set({ appearance });
  },
    darkStyle: loadDarkStyle(),
  setDarkStyle: (style) => {
    writeLocal(DARK_STYLE_KEY, style);
    set({ darkStyle: style });
  },
  materialColor: loadMaterialColor(),
  setMaterialColor: (color) => {
    writeLocal(MATERIAL_COLOR_KEY, color);
    set({ materialColor: color });
  },
}));

// Another tab changed it: follow along rather than show two formats at once.
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (event) => {
    if (event.key === DISPLAY_KEY || event.key === INPUT_KEY) {
      usePreferences.setState({
        displayDateFormat: load(DISPLAY_KEY, DEFAULT_DISPLAY_DATE_FORMAT),
        inputDateFormat: load(INPUT_KEY, DEFAULT_INPUT_DATE_FORMAT),
      });
    }
        if (event.key === TEXT_SIZE_KEY) usePreferences.setState({ textSize: loadOne(TEXT_SIZE_KEY, TEXT_SIZES) });
    if ([THEME_KEY, APPEARANCE_KEY, DARK_STYLE_KEY, MATERIAL_COLOR_KEY].includes(event.key ?? '')) {
      usePreferences.setState({
        theme: loadTheme(),
        appearance: loadAppearance(),
                darkStyle: loadDarkStyle(),
        materialColor: loadMaterialColor(),
      });
    }
  });
}

/** The format for shown dates. Re-renders when the setting changes. */
export const useDisplayDateFormat = (): DateFormat => usePreferences((state) => state.displayDateFormat);
export const useInputDateFormat = (): DateFormat => usePreferences((state) => state.inputDateFormat);
