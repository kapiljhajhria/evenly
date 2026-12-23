import { describe, expect, it } from 'vitest';
import { planMove } from './appBack.js';

const on = (...paths: string[]) => paths.map((path) => `https://evenly.test${path}`);
const from = (paths: string[], to: string) => planMove(on(...paths), paths.length - 1, to);

describe('planMove', () => {
  it('goes deeper as usual', () => {
    expect(from(['/'], '/group/a')).toBeNull();
    expect(from(['/', '/group/a'], '/group/a/add')).toBeNull();
    expect(from(['/', '/profile'], '/group/a')).toBeNull();
    expect(from(['/', '/group/a'], '/group/a/tabs/t')).toBeNull();
  });

  it('goes back to a screen that is underneath', () => {
    expect(from(['/', '/group/a'], '/')).toEqual({ back: 1 });
    expect(from(['/', '/group/a', '/group/a/settle'], '/group/a')).toEqual({ back: 1 });
    expect(from(['/', '/group/a', '/group/a/settings', '/profile'], '/')).toEqual({ back: 3 });
    expect(from(['/', '/settings', '/settings/dates'], '/settings')).toEqual({ back: 1 });
  });

  it('takes a group for one screen, whichever part was open', () => {
    expect(from(['/', '/group/a?view=balances', '/group/a/settle'], '/group/a')).toEqual({ back: 1 });
    expect(from(['/', '/group/a/tabs', '/group/a/tabs/t'], '/group/a')).toEqual({ back: 1 });
    expect(from(['/', '/group/a'], '/group/a?view=balances')).toBeNull();
    expect(from(['/', '/group/a/expense/e'], '?edit=1')).toBeNull();
  });

  it('does not mix up two groups', () => {
    expect(from(['/', '/group/a', '/group/a/settings'], '/group/b')).toBeNull();
    expect(from(['/', '/group/a', '/group/ab'], '/group/a')).toEqual({ back: 1 });
  });

  it('clears a history that already went round in circles, so Back at home leaves', () => {
    expect(from(['/', '/group/a', '/', '/group/b'], '/')).toEqual({ back: 3 });
  });

  it('gives way to the page above when opened directly', () => {
    expect(from(['/group/a/expense/e'], '/group/a')).toBe('replace');
    expect(from(['/group/a'], '/')).toBe('replace');
    expect(from(['/group/ab'], '/group/a')).toBeNull();
  });

  it('treats everything as deeper than home, even what was opened before it', () => {
    expect(from(['/group/a', '/settings'], '/')).toBe('replace');
    expect(from(['/group/a', '/'], '/group/a')).toBeNull();
  });

  it('ignores what is ahead, and a history it cannot see', () => {
    expect(planMove(on('/', '/group/a'), 0, '/group/a')).toBeNull();
    expect(planMove([], -1, '/')).toBeNull();
  });
});
