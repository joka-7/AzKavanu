import { describe, expect, it } from 'vitest';
import { trackProgress, type Schedule } from '../src';

const TODAY = '2026-11-12'; // a Thursday
const daily: Schedule = { kind: 'fixedCycle', cycle: 'dafYomi' };
const sundays: Schedule = { kind: 'fixedCycle', cycle: 'dafYomi', recurrence: { type: 'weekly', daysOfWeek: [0] } };

describe('trackProgress', () => {
  it('counts the streak, the last 30 days and the days still to catch up on a daily track', () => {
    const done = ['2026-11-12', '2026-11-11', '2026-11-10', '2026-11-08'];

    const p = trackProgress(daily, done, TODAY, { catchUpDays: 5 });

    expect(p.streak).toBe(3);
    expect(p.doneLast30).toBe(4);
    expect(p.missed).toEqual(['2026-11-07', '2026-11-09']);
  });

  it('counts only the days a weekly track expects, and keeps today open', () => {
    const p = trackProgress(sundays, ['2026-11-08'], TODAY, { catchUpDays: 14 });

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
    const p = trackProgress(sundays, ['2026-11-10'], TODAY, { weeks: 1 });

    expect(p.days.find((d) => d.date === '2026-11-10')?.state).toBe('done');
    expect(p.days.find((d) => d.date === '2026-11-09')?.state).toBe('off');
    expect(p.missed).toEqual(['2026-11-01', '2026-11-08']);
  });
});
