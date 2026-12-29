import { describe, expect, it } from 'vitest';
import { meetingStart, meetingStartsOnDay, nextMeetingStart, toISODate } from '../src';

describe('meetingStart', () => {
  it.each([
    { name: 'a winter evening in Jerusalem (UTC+2)', startsAt: '2026-01-15T19:30', timeZone: 'Asia/Jerusalem', iso: '2026-01-15T17:30:00.000Z' },
    { name: 'a summer evening in Jerusalem (UTC+3)', startsAt: '2026-07-15T19:30', timeZone: 'Asia/Jerusalem', iso: '2026-07-15T16:30:00.000Z' },
    { name: 'New York in winter (UTC-5)', startsAt: '2026-01-15T09:00', timeZone: 'America/New_York', iso: '2026-01-15T14:00:00.000Z' },
    { name: 'noon the day before Israel moves its clocks forward (UTC+2)', startsAt: '2026-03-26T12:00', timeZone: 'Asia/Jerusalem', iso: '2026-03-26T10:00:00.000Z' },
    { name: 'noon the day Israel moves its clocks forward, after the 02:00 change (UTC+3)', startsAt: '2026-03-27T12:00', timeZone: 'Asia/Jerusalem', iso: '2026-03-27T09:00:00.000Z' },
    { name: 'UTC itself', startsAt: '2026-11-20T00:00', timeZone: 'UTC', iso: '2026-11-20T00:00:00.000Z' },
  ])('turns $name into the right moment', ({ startsAt, timeZone, iso }) => {
    expect(new Date(meetingStart({ startsAt, timeZone })).toISOString()).toBe(iso);
  });
});

describe('nextMeetingStart of a meeting that began years ago', () => {
  it.each([
    ['weekly', { type: 'weekly' as const, daysOfWeek: [2] }, '2029-06-05T17:00:00.000Z'],
    ['daily', { type: 'daily' as const }, '2029-06-01T17:00:00.000Z'],
    ['monthly', { type: 'monthly' as const, daysOfMonth: [31], calendar: 'gregorian' as const }, '2029-07-31T17:00:00.000Z'],
  ])('still finds the next one (%s)', (_name, recurrence, next) => {
    const meeting: Parameters<typeof nextMeetingStart>[0] = { startsAt: '2026-12-29T17:00', timeZone: 'UTC', durationMinutes: 60, recurrence };
    expect(new Date(nextMeetingStart(meeting, Date.parse('2029-06-01T12:00:00Z'))!).toISOString()).toBe(next);
  });
});

describe('nextMeetingStart', () => {
  const base = { timeZone: 'UTC', durationMinutes: 60 };
  const at = (iso: string) => Date.parse(iso);
  it.each([
    { name: 'a one-off meeting that has not happened yet', meeting: { ...base, startsAt: '2026-11-20T19:00' }, now: '2026-11-12T10:00:00Z', next: '2026-11-20T19:00:00.000Z' },
    { name: 'a one-off meeting in the past', meeting: { ...base, startsAt: '2026-11-01T19:00' }, now: '2026-11-12T10:00:00Z', next: null },
    {
      name: 'a weekly meeting, after this week\'s has ended',
      meeting: { ...base, startsAt: '2026-11-17T20:00', recurrence: { type: 'weekly' as const, daysOfWeek: [2] } },
      now: '2026-11-17T21:30:00Z',
      next: '2026-11-24T20:00:00.000Z',
    },
    {
      name: 'a weekly meeting that is on right now',
      meeting: { ...base, startsAt: '2026-11-17T20:00', recurrence: { type: 'weekly' as const, daysOfWeek: [2] } },
      now: '2026-11-17T20:30:00Z',
      next: '2026-11-17T20:00:00.000Z',
    },
    {
      name: 'a weekly meeting with a time of its own on Thursday',
      meeting: { ...base, startsAt: '2026-11-17T20:00', recurrence: { type: 'weekly' as const, daysOfWeek: [2, 4] }, dayStarts: { 4: '09:00' } },
      now: '2026-11-18T10:00:00Z',
      next: '2026-11-19T09:00:00.000Z',
    },
    {
      name: 'a monthly meeting on the 31st, which skips a month that lacks it',
      meeting: { ...base, startsAt: '2026-10-31T18:00', recurrence: { type: 'monthly' as const, daysOfMonth: [31], calendar: 'gregorian' as const } },
      now: '2026-11-01T00:00:00Z',
      next: '2026-12-31T18:00:00.000Z',
    },
    {
      name: 'a daily meeting that has not started yet',
      meeting: { ...base, startsAt: '2026-12-01T08:00', recurrence: { type: 'daily' as const } },
      now: '2026-11-12T10:00:00Z',
      next: '2026-12-01T08:00:00.000Z',
    },
  ])('finds the next time of $name', ({ meeting, now, next }) => {
    expect(nextMeetingStart(meeting, at(now))).toBe(next === null ? null : at(next));
  });
});

describe('meetingStartsOnDay', () => {
  // The device's own zone, whatever it is where the tests run, so the expected day is the one written.
  const base = { timeZone: new Intl.DateTimeFormat().resolvedOptions().timeZone };
  const options = [{ id: 'a', startsAt: '2026-11-17T20:00' }, { id: 'b', startsAt: '2026-11-18T20:00' }];
  const weekly = { ...base, startsAt: '2026-11-17T20:00', recurrence: { type: 'weekly' as const, daysOfWeek: [2, 4] }, dayStarts: { 4: '09:00' } };
  it.each([
    { name: 'a one-off meeting on its day', meeting: { ...base, startsAt: '2026-11-17T20:00' }, date: '2026-11-17', starts: ['2026-11-17T20:00'] },
    { name: 'a one-off meeting on another day', meeting: { ...base, startsAt: '2026-11-17T20:00' }, date: '2026-11-18', starts: [] },
    { name: 'a weekly meeting, on a weekday with a time of its own', meeting: weekly, date: '2026-11-19', starts: ['2026-11-19T09:00'] },
    { name: 'a weekly meeting, before its first date', meeting: weekly, date: '2026-11-12', starts: [] },
    { name: 'a meeting whose time is still being voted on', meeting: { ...base, startsAt: '2026-11-17T20:00', options }, date: '2026-11-17', starts: [] },
    { name: 'a meeting whose time was chosen', meeting: { ...base, startsAt: '2026-11-18T20:00', options, chosen: 'b' }, date: '2026-11-18', starts: ['2026-11-18T20:00'] },
  ])('gives the starts of $name', ({ meeting, date, starts }) => {
    expect(meetingStartsOnDay(meeting, date)).toEqual(starts.map((startsAt) => meetingStart({ ...base, startsAt })));
  });

  it.each(['Pacific/Kiritimati', 'Pacific/Pago_Pago'])('puts a meeting made in %s on the day it falls on here', (timeZone) => {
    const meeting = { startsAt: '2026-11-17T12:00', timeZone };
    const start = meetingStart(meeting);
    const here = toISODate(new Date(start));

    const found = ['2026-11-16', '2026-11-17', '2026-11-18'].filter((date) => meetingStartsOnDay(meeting, date).length > 0);

    expect(found).toEqual([here]);
  });
});
