import { describe, expect, it } from 'vitest';
import { parseTabHash, tabHash } from '../src/tabLink';

describe('parseTabHash', () => {
  it.each([
    ['#tracks', { tab: 'tracks' }],
    ['#calendar/2026-01-05', { tab: 'calendar', date: '2026-01-05' }],
    ['', null],
    ['#main', null],
    ['#join=abcdefghijkl', null],
    ['#calendar/2026-02-30', null],
    ['#tracks/2026-01-05', null],
  ])('reads %j as %j', (hash, link) => {
    expect(parseTabHash(hash)).toEqual(link);
  });
});

describe('tabHash', () => {
  it.each([
    ['calendar', undefined, ''],
    ['calendar', '2026-01-05', '#calendar/2026-01-05'],
    ['settings', undefined, '#settings'],
  ] as const)('names %s on %s as %j', (tab, date, hash) => {
    expect(tabHash(tab, date)).toBe(hash);
  });
});
