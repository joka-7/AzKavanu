import type { ReminderLead, ReminderRule } from '@kavanu/core';

/** Id of the reminder that is tied to the session's start time; a weekday's own one adds that day's start. */
export const AT_START = 'at-start';

export const isAtStart = (rule: Pick<ReminderRule, 'id'>): boolean => rule.id.startsWith(AT_START);

/** The usual times before a session, in minutes, offered beside the clock. */
export const REMINDER_LEADS: readonly number[] = [0, 10, 15, 30, 60];

const toMinutes = (time: string): number => {
  const [h = 0, m = 0] = time.split(':').map(Number);
  return h * 60 + m;
};

/** The `HH:MM` that is `lead` minutes before `start`. A reminder belongs to its study day, so it never moves to the day before. */
export function minutesBefore(start: string, lead: number): string {
  const at = Math.max(0, toMinutes(start) - lead);
  return `${String(Math.floor(at / 60)).padStart(2, '0')}:${String(at % 60).padStart(2, '0')}`;
}

/** How many minutes `earlier` is before `start`; 0 when it is not before it. */
export const minutesBetween = (earlier: string, start: string): number => Math.max(0, toMinutes(start) - toMinutes(earlier));

/** A study's reminder belongs to its own day, so it is counted in these only. */
export const SAME_DAY_UNITS = ['minutes', 'hours'] as const;

const UNIT_MINUTES = { minutes: 1, hours: 60, days: 24 * 60, weeks: 7 * 24 * 60, months: 30 * 24 * 60 } as const;

/** A lead as minutes; a month counts as 30 days. */
export const leadMinutes = ({ amount, unit }: ReminderLead): number => amount * UNIT_MINUTES[unit];

/** Minutes as a person would say them: whole hours as hours. */
export const minutesToLead = (minutes: number): ReminderLead => (minutes > 0 && minutes % 60 === 0 ? { amount: minutes / 60, unit: 'hours' } : { amount: minutes, unit: 'minutes' });
