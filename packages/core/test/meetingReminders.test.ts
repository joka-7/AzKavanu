import { describe, expect, it } from 'vitest';
import { planMeetingReminders, type Meeting } from '../src';

const zone = new Intl.DateTimeFormat().resolvedOptions().timeZone;
const now = new Date(2026, 10, 16, 12); // a Monday
const once: Meeting = { startsAt: '2026-11-17T19:30', timeZone: zone, durationMinutes: 60 };
const plan = (meeting: Meeting, minutesBefore: number, more: object = {}) =>
  planMeetingReminders([{ id: 'g1', name: 'Study evening', meeting, minutesBefore }], now, { windowDays: 14, describe: () => 'Tuesday', ...more });

describe('planMeetingReminders', () => {
  it.each([
    ['at the start', 0, new Date(2026, 10, 17, 19, 30)],
    ['a quarter of an hour before', 15, new Date(2026, 10, 17, 19, 15)],
    ['a day before', 24 * 60, new Date(2026, 10, 16, 19, 30)],
  ])('reminds %s', (_name, minutes, expected) => {
    expect(plan(once, minutes)).toMatchObject([{ fireAt: expected.getTime(), title: 'Study evening', body: 'Tuesday', url: null }]);
  });

  it('reminds of each time a repeating meeting takes place, with an id of its own', () => {
    const found = plan({ ...once, recurrence: { type: 'weekly', daysOfWeek: [2, 4] } }, 10);
    expect(found.map((n) => new Date(n.fireAt).getDate())).toEqual([17, 19, 24, 26]);
    expect(new Set(found.map((n) => n.id)).size).toBe(4);
  });

  it.each([
    ['its time is still voted on', { options: [{ id: 'o1', startsAt: once.startsAt }, { id: 'o2', startsAt: '2026-11-18T19:30' }] }],
    ['the moment has passed', { startsAt: '2026-11-16T12:05' }],
  ])('plans nothing when %s', (_name, change) => {
    expect(plan({ ...once, ...change }, 10)).toEqual([]);
  });

  it.each([
    [true, 0],
    [false, 1],
  ])('with rest days quiet (%s) plans %i reminder(s) on Shabbat', (quietOnRestDays, count) => {
    expect(plan({ ...once, startsAt: '2026-11-21T19:30' }, 10, { quietOnRestDays })).toHaveLength(count);
  });

  it.each([
    ['https://meet.example/abc', 'https://meet.example/abc'],
    ['Beit Midrash', null],
    ['javascript:alert(1)', null],
  ])('a tap opens a call link and nothing else: %s', (where, url) => {
    expect(plan({ ...once, where }, 0)[0]!.url).toBe(url);
  });
});
