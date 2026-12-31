import { MemoryStore, Repository, type ReminderRule, type TrackInput } from '@kavanu/core';
import { describe, expect, it } from 'vitest';
import { furtherHours, onWeekdays, savedHours, whenFromReminders } from '../src/savedHours';

const rule = (time: string, days?: number[], id = time): ReminderRule => ({ id, time, onlyIfNotDone: true, ...(days ? { days } : {}) });
const every = (type: 'daily'): TrackInput['schedule'] => ({ kind: 'freeform', startDate: '2026-11-01', recurrence: { type } });
const weekly = (daysOfWeek: number[]): TrackInput['schedule'] => ({ kind: 'freeform', startDate: '2026-11-01', recurrence: { type: 'weekly', daysOfWeek } });
const TWICE_A_WEEK: TrackInput['schedule'] = { kind: 'freeform', startDate: '2026-11-01', recurrence: { type: 'flexible', times: 2, per: 'week' } };

async function track(reminders: ReminderRule[], schedule = every('daily'), time?: TrackInput['time']) {
  const repo = new Repository(new MemoryStore(), 'dev');
  await repo.load();
  return repo.saveTrack({ title: 'Mishna', color: '#27408b', schedule, link: { provider: 'none' }, reminders, archived: false, ...(time ? { time } : {}) });
}

describe('savedHours', () => {
  it.each([
    { name: 'none without reminders', reminders: [], time: { start: '20:00' }, hours: [] },
    { name: 'each hour once, the earliest first', reminders: [rule('20:00'), rule('07:00'), rule('20:00', undefined, 'again')], time: undefined, hours: ['07:00', '20:00'] },
    { name: 'the hour of the study for a reminder before it', reminders: [rule('19:45', undefined, 'at-start')], time: { start: '20:00' }, hours: ['20:00'] },
  ])('gives $name', async ({ reminders, time, hours }) => {
    expect(savedHours(await track(reminders, every('daily'), time))).toEqual(hours);
  });

  it('leaves out an hour of a day the track is not studied on', async () => {
    expect(savedHours(await track([rule('20:00'), rule('10:00', [6])], weekly([0, 1])))).toEqual(['20:00']);
  });
});

describe('whenFromReminders', () => {
  it.each([
    { name: 'a track with a time of its own keeps it', reminders: [rule('21:30')], schedule: every('daily'), time: { start: '20:00' }, when: {} },
    { name: 'one hour for every day stays daily', reminders: [rule('21:30')], schedule: every('daily'), time: undefined, when: { timeStart: '21:30' } },
    {
      name: 'an hour of its own on Friday',
      reminders: [rule('20:00'), rule('14:00', [5])],
      schedule: every('daily'),
      time: undefined,
      when: { when: 'weekly', daysOfWeek: [0, 1, 2, 3, 4, 5, 6], timeStart: '20:00', perDay: true, dayStarts: { 5: '14:00' } },
    },
    { name: 'only the days that have a reminder', reminders: [rule('14:00', [5])], schedule: every('daily'), time: undefined, when: { when: 'weekly', daysOfWeek: [5], timeStart: '14:00', perDay: false, dayStarts: {} } },
    { name: 'a number of times a week takes the hour of the day it opens on', reminders: [rule('20:00'), rule('14:00', [5])], schedule: TWICE_A_WEEK, time: undefined, when: { timeStart: '20:00' } },
  ])('$name', async ({ reminders, schedule, time, when }) => {
    expect(whenFromReminders(await track(reminders, schedule, time), 1)).toEqual(when);
  });
});

describe('furtherHours', () => {
  it('gives every saved hour the form does not hold, with its weekdays', async () => {
    const saved = await track([rule('07:00'), rule('20:00'), rule('14:00', [5])], weekly([0, 5]));
    expect([...furtherHours(saved, (day) => [day === 5 ? '14:00' : '07:00'])]).toEqual([['20:00', [0]]]);
  });
});

describe('onWeekdays', () => {
  const end = { type: 'never' as const };
  it.each([
    { name: 'a daily repeat becomes weekly on those days', repeat: { freq: 'daily' as const, end }, days: [5], expected: { freq: 'weekly', days: [5], end } },
    { name: 'on all seven days it stays daily', repeat: { freq: 'daily' as const, end }, days: [0, 1, 2, 3, 4, 5, 6], expected: { freq: 'daily', end } },
    { name: 'every second day cannot name weekdays', repeat: { freq: 'daily' as const, interval: 2, end }, days: [5], expected: { freq: 'daily', interval: 2, end } },
    { name: 'a monthly one stays monthly', repeat: { freq: 'monthly' as const, monthDays: [1], end }, days: [5], expected: { freq: 'monthly', monthDays: [1], end } },
  ])('$name', ({ repeat, days, expected }) => {
    expect(onWeekdays(repeat, days)).toEqual(expected);
  });
});
