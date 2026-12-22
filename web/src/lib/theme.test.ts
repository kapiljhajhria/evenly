import { describe, expect, it } from 'vitest';
import { isAppearance, isDarkStyle, isMaterialColor, isThemeChoice, resolveFamily } from './theme.js';

describe('resolveFamily', () => {
  it.each([
    ['ios', 'ios'],
    ['android', 'material'],
    ['desktop', 'evenly'],
  ] as const)('Automatic on %s looks %s', (platform, family) => {
    expect(resolveFamily('auto', platform)).toBe(family);
  });

  it('an explicit choice wins over the device', () => {
    expect(resolveFamily('evenly', 'ios')).toBe('evenly');
    expect(resolveFamily('ios', 'android')).toBe('ios');
    expect(resolveFamily('material', 'desktop')).toBe('material');
    expect(resolveFamily('contrast', 'android')).toBe('contrast');
  });
});

describe('saved values', () => {
  it('accepts only known values, so an old or tampered key falls back', () => {
    expect(isThemeChoice('ios')).toBe(true);
    expect(isThemeChoice('monsoon')).toBe(true);
    expect(isThemeChoice('neon')).toBe(false);
    expect(isAppearance('dark')).toBe(true);
    expect(isAppearance(null)).toBe(false);
        expect(isDarkStyle('black')).toBe(true);
    expect(isDarkStyle('amoled')).toBe(false);
    expect(isMaterialColor('teal')).toBe(true);
    expect(isMaterialColor('honey')).toBe(true);
    expect(isMaterialColor('')).toBe(false);
  });
});
