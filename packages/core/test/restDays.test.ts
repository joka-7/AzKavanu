import { describe, expect, it } from 'vitest';
import { isRestDay, isRestTime, planReminders, type StudyTrack } from '../src';

describe('isRestDay', () => {
  it.each([
    ['an ordinary Thursday', '2026-12-24', true, false],
    ['Shabbat', '2026-12-26', true, true],
    ['Yom Kippur', '2026-09-21', true, true],
    ['the first day of Pesach', '2027-04-22', true, true],
    ['the second day of Pesach in Israel', '2027-04-23', true, false],
    ['the second day of Pesach elsewhere', '2027-04-23', false, true],
    ['Chanukah', '2026-12-07', true, false],
  ])('%s', (_name, date, israel, expected) => {
    expect(isRestDay(date, israel)).toBe(expected);
  });
});

describe('isRestTime', () => {
  it.each([
    ['Friday afternoon', '2026-12-25', '14:59', false],
    ['Friday from 15:00', '2026-12-25', '15:00', true],
    ['Shabbat morning', '2026-12-26', '08:00', true],
    ['Saturday night', '2026-12-26', '21:00', true],
    ['Sunday morning', '2026-12-27', '08:00', false],
  ])('%s', (_name, date, time, expected) => {
    expect(isRestTime(date, time, true)).toBe(expected);
  });
});

describe('planReminders with quietOnRestDays', () => {
  const track = { id: 't', title: 'Daf', color: '#27408b', schedule: { kind: 'fixedCycle', cycle: 'dafYomi' }, link: { provider: 'none' }, reminders: [{ id: 'r', time: '20:00', onlyIfNotDone: true }], archived: false, deleted: false, hlc: '' } as StudyTrack;
  const dates = (quietOnRestDays: boolean) => planReminders([track], () => ({ israel: true }), new Date(2026, 11, 24, 12), { windowDays: 4, quietOnRestDays }).map((n) => n.date);

  it('leaves out the eve of Shabbat and Shabbat, only when asked to', () => {
    expect(dates(false)).toEqual(['2026-12-24', '2026-12-25', '2026-12-26', '2026-12-27']);
    expect(dates(true)).toEqual(['2026-12-24', '2026-12-27']);
  });
});
