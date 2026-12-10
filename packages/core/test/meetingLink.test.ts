import { describe, expect, it } from 'vitest';
import { parseMeetingLink } from '../src';

const valid = '#meeting=1&name=Study%20evening&start=2026-11-20T19:30&tz=Asia%2FJerusalem&dur=90';

describe('parseMeetingLink', () => {
  it.each([
    {
      name: 'a complete link',
      hash: valid,
      draft: { name: 'Study evening', startsAt: '2026-11-20T19:30', timeZone: 'Asia/Jerusalem', durationMinutes: 90 },
    },
    {
      name: 'a Hebrew name',
      hash: `#meeting=1&name=${encodeURIComponent('שיעור ערב')}&start=2026-11-20T19:30&tz=UTC&dur=60`,
      draft: { name: 'שיעור ערב', startsAt: '2026-11-20T19:30', timeZone: 'UTC', durationMinutes: 60 },
    },
    {
      name: 'keys in another order, and keys it does not know',
      hash: '#dur=45&tz=UTC&extra=1&start=2026-01-05T08:00&name=A&meeting=1',
      draft: { name: 'A', startsAt: '2026-01-05T08:00', timeZone: 'UTC', durationMinutes: 45 },
    },
    {
      name: 'the longest name and the longest length',
      hash: `#meeting=1&name=${'x'.repeat(80)}&start=2026-01-05T08:00&tz=UTC&dur=1440`,
      draft: { name: 'x'.repeat(80), startsAt: '2026-01-05T08:00', timeZone: 'UTC', durationMinutes: 1440 },
    },
    {
      name: 'a name with surrounding spaces, which are dropped',
      hash: '#meeting=1&name=%20Evening%20&start=2026-01-05T08:00&tz=UTC&dur=60',
      draft: { name: 'Evening', startsAt: '2026-01-05T08:00', timeZone: 'UTC', durationMinutes: 60 },
    },
    {
      name: 'an emoji joined with U+200D, which is not a control character',
      hash: `#meeting=1&name=${encodeURIComponent('👨‍👩')}&start=2026-01-05T08:00&tz=UTC&dur=60`,
      draft: { name: '👨‍👩', startsAt: '2026-01-05T08:00', timeZone: 'UTC', durationMinutes: 60 },
    },
  ])('reads $name', ({ hash, draft }) => {
    expect(parseMeetingLink(hash)).toEqual(draft);
  });

  it.each([
    { name: 'an empty hash', hash: '' },
    { name: 'an invitation link', hash: '#join=abcdefghij12' },
    { name: 'a "done" link from another app', hash: '#done=track&day=2026-01-05' },
    { name: 'a contract version it does not know', hash: valid.replace('meeting=1', 'meeting=2') },
    { name: 'a missing version', hash: valid.replace('meeting=1&', '') },
    { name: 'a date that rolls into the next month', hash: valid.replace('2026-11-20', '2026-02-31') },
    { name: 'a time past 23:59', hash: valid.replace('19:30', '24:00') },
    { name: 'a start without a time', hash: valid.replace('T19:30', '') },
    { name: 'an unknown time zone', hash: valid.replace('Asia%2FJerusalem', 'Mars%2FOlympus') },
    { name: 'a missing time zone', hash: valid.replace('&tz=Asia%2FJerusalem', '') },
    { name: 'a length of 0', hash: valid.replace('dur=90', 'dur=0') },
    { name: 'a length of 1441', hash: valid.replace('dur=90', 'dur=1441') },
    { name: 'a fractional length', hash: valid.replace('dur=90', 'dur=1.5') },
    { name: 'a length that is not a number', hash: valid.replace('dur=90', 'dur=abc') },
    { name: 'an empty name', hash: valid.replace('name=Study%20evening', 'name=') },
    { name: 'a name of only spaces', hash: valid.replace('name=Study%20evening', 'name=%20%20') },
    { name: 'a name of 81 characters', hash: valid.replace('Study%20evening', 'x'.repeat(81)) },
    { name: 'a name with a line break', hash: valid.replace('Study%20evening', 'a%0Ab') },
    { name: 'a name with a tab', hash: valid.replace('Study%20evening', 'a%09b') },
    { name: 'a name that reverses the text direction (U+202E)', hash: valid.replace('Study%20evening', 'a%E2%80%AEb') },
    { name: 'a link of absurd length', hash: `${valid}&pad=${'x'.repeat(5000)}` },
  ])('refuses $name', ({ hash }) => {
    expect(parseMeetingLink(hash)).toBeNull();
  });
});
