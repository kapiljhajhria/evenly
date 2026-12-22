import { describe, expect, it } from 'vitest';
import { navKind, sectionOf } from './transitions.js';

const at = (url: string) => {
  const [pathname, search = ''] = url.split('?') as [string, string?];
  return { pathname, search };
};

describe('sectionOf', () => {
  it.each([
    ['/group/g1', 'expenses'],
    ['/group/g1?view=balances', 'balances'],
    ['/group/g1?view=nonsense', 'expenses'],
    ['/group/g1/tabs', 'tabs'],
    ['/group/g1/insights', 'insights'],
    ['/group/g1?view=export', 'export'],
  ])('%s is %s', (url, section) => expect(sectionOf(at(url))).toEqual({ groupId: 'g1', section }));

  it.each(['/', '/group/g1/add', '/group/g1/tabs/t1', '/settings'])('%s is no section', (url) =>
    expect(sectionOf(at(url))).toBeNull(),
  );
});

describe('navKind', () => {
  it.each([
    ['/group/g1', '/group/g1?view=balances', 'section-next'],
    ['/group/g1/insights', '/group/g1/tabs', 'section-prev'],
    ['/group/g1', '/group/g2/tabs', 'fade'],
    ['/', '/group/g1', 'forward'],
    ['/group/g1/tabs', '/group/g1/tabs/t1', 'forward'],
    ['/group/g1/expense/e1', '/group/g1', 'back'],
    ['/group/g1', '/group/g1/add', 'raise'],
    ['/group/g1/settle', '/group/g1', 'lower'],
    ['/new', '/group/g1', 'lower'],
    ['/group/g1/expense/e1', '/group/g1/expense/e1?edit=1', 'fade'],
  ])('%s to %s: %s', (from, to, kind) => expect(navKind(at(from), at(to))).toBe(kind));
});

describe('navKind, in settings', () => {
  const at = (pathname: string) => ({ pathname, search: '' });
  it('goes into a part and back out of it, and only fades between two', () => {
    expect(navKind(at('/settings'), at('/settings/dates'))).toBe('forward');
    expect(navKind(at('/settings/dates'), at('/settings'))).toBe('back');
    expect(navKind(at('/settings/dates'), at('/settings/app'))).toBe('fade');
    expect(navKind(at('/group/g'), at('/group/g/settings'))).toBe('forward');
  });
});
