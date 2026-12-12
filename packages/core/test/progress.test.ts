import { describe, expect, it } from 'vitest';
import { groupByHebrewMonth, groupByWeek, trackProgress, type Schedule } from '../src';

const TODAY = '2026-11-12'; // a Thursday
const daily: Schedule = { kind: 'fixedCycle', cycle: 'dafYomi' };
const sundays: Schedule = { kind: 'fixedCycle', cycle: 'dafYomi', recurrence: { type: 'weekly', daysOfWeek: [0] } };

describe('trackProgress', () => {
  it('counts the streak, the last 30 days and the days still to catch up on a daily track', () => {
    const done = ['2026-11-12', '2026-11-11', '2026-11-10', '2026-11-08', '2026-11-06'];

    const p = trackProgress(daily, done, TODAY, { catchUpDays: 5 });

    expect(p.streak).toBe(3);
    expect(p.doneLast30).toBe(5);
    expect(p.missed).toEqual(['2026-11-07', '2026-11-09']);
  });

  it('counts only the days a weekly track expects, and keeps today open', () => {
    const p = trackProgress(sundays, ['2026-10-25', '2026-11-08'], TODAY, { catchUpDays: 14 });

    expect(p.streak).toBe(1);
    expect(p.missed).toEqual(['2026-11-01']);
  });

  it('does not break the streak on a day that is still open today', () => {
    expect(trackProgress(daily, ['2026-11-11', '2026-11-10'], TODAY).streak).toBe(2);
  });

  it('lays out the last weeks ending today, marking each day', () => {
    const p = trackProgress(daily, ['2026-11-12', '2026-11-10'], TODAY, { weeks: 2 });

    expect(p.days).toHaveLength(14);
    expect(p.days.at(-1)).toEqual({ date: '2026-11-12', state: 'done' });
    expect(p.days.at(-2)).toEqual({ date: '2026-11-11', state: 'missed' });
    expect(p.days.at(0)?.date).toBe('2026-10-30');
  });

  it('marks days the track does not expect as off, and a day done anyway as done', () => {
    const p = trackProgress(sundays, ['2026-10-25', '2026-11-10'], TODAY, { weeks: 1 });

    expect(p.days.find((d) => d.date === '2026-11-10')?.state).toBe('done');
    expect(p.days.find((d) => d.date === '2026-11-09')?.state).toBe('off');
    expect(p.missed).toEqual(['2026-11-01', '2026-11-08']);
  });

  it('counts nothing as missed before the first day done, so a new track starts clean', () => {
    expect(trackProgress(daily, [], TODAY).missed).toEqual([]);
    const p = trackProgress(daily, ['2026-11-09'], TODAY, { catchUpDays: 14 });
    expect(p.missed).toEqual(['2026-11-10', '2026-11-11']);
    expect(p.days.filter((d) => d.state === 'missed').map((d) => d.date)).toEqual(['2026-11-10', '2026-11-11']);
  });

  it('counts missed days from a sequential track\'s start date, even before anything is done', () => {
    const sequential: Schedule = {
      kind: 'sequential',
      startDate: '2026-11-09',
      curriculum: 'custom',
      unitLabel: 'chapter',
      startUnit: 1,
      unitsPerSession: 1,
      recurrence: { type: 'daily' },
      advance: 'calendar',
    };
    expect(trackProgress(sequential, [], TODAY).missed).toEqual(['2026-11-09', '2026-11-10', '2026-11-11']);
  });

  it('does not call a day missed when the track offers no session that day, as after a finished curriculum', () => {
    const p = trackProgress(daily, ['2026-11-05'], TODAY, { hasSession: (date) => date <= '2026-11-07' });
    expect(p.missed).toEqual(['2026-11-06', '2026-11-07']);
  });

  it('counts the days in a row for a flexible track, and never calls a day missed', () => {
    const flexible: Schedule = { kind: 'fixedCycle', cycle: 'dafYomi', recurrence: { type: 'flexible', times: 3, per: 'week' } };
    const p = trackProgress(flexible, ['2026-11-12', '2026-11-11', '2026-11-09'], TODAY);
    expect(p.streak).toBe(2);
    expect(p.missed).toEqual([]);
  });
});

describe('groupByHebrewMonth', () => {
  it.each([
    ['splits at the first of the Hebrew month', ['2026-11-09', '2026-11-10', '2026-11-11', '2026-11-12'], [['2026-11-09', 2], ['2026-11-11', 2]]],
    ['keeps one month together', ['2026-11-11', '2026-11-12'], [['2026-11-11', 2]]],
    ['returns nothing for no days', [], []],
  ] as const)('%s', (_name, dates, expected) => {
    const blocks = groupByHebrewMonth(dates.map((date) => ({ date, state: 'off' })));

    expect(blocks.map((b) => [b.first, b.days.length])).toEqual(expected);
  });

  it('keeps the days of a block in order with their state', () => {
    const [block] = groupByHebrewMonth([{ date: '2026-11-11', state: 'done' }, { date: '2026-11-12', state: 'missed' }]);

    expect(block?.days).toEqual([{ date: '2026-11-11', state: 'done' }, { date: '2026-11-12', state: 'missed' }]);
  });
});

describe('groupByWeek', () => {
  it.each([
    ['puts dates in their Sunday-to-Saturday week, newest week first', ['2026-11-01', '2026-11-07', '2026-11-08', '2026-11-12'], [['2026-11-08', ['2026-11-08', '2026-11-12']], ['2026-11-01', ['2026-11-01', '2026-11-07']]]],
    ['returns nothing for no dates', [], []],
  ] as const)('%s', (_name, dates, expected) => {
    expect(groupByWeek(dates).map((w) => [w.weekStart, w.dates])).toEqual(expected);
  });
});
