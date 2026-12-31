import { describe, expect, it } from 'vitest';
import { dayInZone, hebrewDateText } from '../src/hebrewDate';

describe('hebrewDateText', () => {
  it.each([
    ['he', undefined, 'ב׳ כסלו תשפ״ז'],
    ['he', false, 'ב׳ כסלו'],
    ['en', undefined, '2nd of Kislev, 5787'],
    ['en', false, '2nd of Kislev'],
    ['fr', undefined, '2 Kislev 5787'],
    ['fr', false, '2 Kislev'],
  ] as const)('writes the date in %s (year: %s)', (locale, year, expected) => {
    expect(hebrewDateText('2026-11-12', locale, year === undefined ? {} : { year })).toBe(expected);
  });
});

describe('dayInZone', () => {
  it('gives the day of the time zone, not of UTC', () => {
    const at = Date.UTC(2026, 10, 12, 22, 30);
    expect([dayInZone(at, 'UTC'), dayInZone(at, 'Asia/Jerusalem')]).toEqual(['2026-11-12', '2026-11-13']);
  });
});
