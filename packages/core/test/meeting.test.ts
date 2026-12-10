import { describe, expect, it } from 'vitest';
import { meetingStart } from '../src';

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
