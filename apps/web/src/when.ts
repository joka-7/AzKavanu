import { addDays, toLocalDate, type Meeting, type Recurrence } from '@kavanu/core';
import type { When } from './presets';

/** How often something happens; `none` is a single occurrence, which a meeting can be and a track cannot. */
export type WhenKind = When | 'none';

/** What the "when" part of a form holds, for a track, a meeting or a calendar event alike. */
export interface WhenValue {
  when: WhenKind;
  daysOfWeek: number[];
  daysOfMonth: number[];
  monthCalendar: 'gregorian' | 'hebrew';
  /** How many times a week or month, as typed. */
  times: string;
  /** False: any time of day. */
  timed: boolean;
  /** `HH:MM`. */
  timeStart: string;
  /** Weekly only: some weekdays start at their own time. */
  perDay: boolean;
  /** Weekday (0 = Sunday) to `HH:MM`; a chosen weekday without an entry uses `timeStart`. */
  dayStarts: Record<string, string>;
}

export const int = (s: string, min: number, max = Number.MAX_SAFE_INTEGER): number =>
  Math.min(max, Math.max(min, Math.floor(Number(s)) || min));

export const toggle = (list: readonly number[], v: number): number[] => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

/** The repeat the form describes. A weekly or monthly choice without days falls back to every day. */
export function recurrenceFromWhen(v: WhenValue): Recurrence {
  if (v.when === 'weekly' && v.daysOfWeek.length > 0) return { type: 'weekly', daysOfWeek: [...v.daysOfWeek].sort((a, b) => a - b) };
  if (v.when === 'monthly' && v.daysOfMonth.length > 0) {
    return {
      type: 'monthly',
      daysOfMonth: [...v.daysOfMonth].filter((x) => v.monthCalendar === 'gregorian' || x <= 30).sort((a, b) => a - b),
      calendar: v.monthCalendar,
    };
  }
  if (v.when === 'perWeek') return { type: 'flexible', times: int(v.times, 1, 7), per: 'week' };
  if (v.when === 'perMonth') return { type: 'flexible', times: int(v.times, 1, 31), per: 'month' };
  return { type: 'daily' };
}

/** The form fields that show an existing repeat; `none` when there is no repeat. */
export function whenFromRecurrence(rec: Recurrence | undefined): Pick<WhenValue, 'when' | 'daysOfWeek' | 'daysOfMonth' | 'monthCalendar' | 'times'> {
  const blank = { daysOfWeek: [0, 1, 2, 3, 4], daysOfMonth: [1], monthCalendar: 'gregorian' as const, times: '2' };
  if (!rec) return { ...blank, when: 'none' };
  if (rec.type === 'weekly') return { ...blank, when: 'weekly', daysOfWeek: rec.daysOfWeek };
  if (rec.type === 'monthly') return { ...blank, when: 'monthly', daysOfMonth: rec.daysOfMonth, monthCalendar: rec.calendar };
  if (rec.type === 'flexible') return { ...blank, when: rec.per === 'week' ? 'perWeek' : 'perMonth', times: String(rec.times) };
  return { ...blank, when: 'daily' };
}

/** The weekdays' own start times to store: only for chosen weekdays, and only where they differ from the usual start. */
export function dayStartsToStore(v: WhenValue): Record<string, string> | undefined {
  if (v.when !== 'weekly' || !v.perDay) return undefined;
  const own = Object.entries(v.dayStarts).filter(([day, start]) => v.daysOfWeek.includes(Number(day)) && start !== v.timeStart);
  return own.length > 0 ? Object.fromEntries(own) : undefined;
}

/** The time of day a session starts on `date`: the weekday's own start if it has one, else the usual one; undefined for any time of day. */
export function startOnDay(time: { start: string; dayStarts?: Readonly<Record<string, string>> | undefined } | undefined, date: string): string | undefined {
  if (!time) return undefined;
  const weekday = new Date(`${date}T12:00:00`).getDay();
  return time.dayStarts?.[String(weekday)] ?? time.start;
}

/** The repeat to store on a meeting: only the ones a meeting can have, `undefined` for a single occurrence. */
export function meetingRecurrenceFromWhen(v: WhenValue): Meeting['recurrence'] {
  if (v.when !== 'daily' && v.when !== 'weekly' && v.when !== 'monthly') return undefined;
  const rec = recurrenceFromWhen(v);
  if (rec.type === 'monthly') return { type: 'monthly', daysOfMonth: rec.daysOfMonth, calendar: 'gregorian' };
  return rec.type === 'flexible' ? undefined : rec;
}

/** The form fields for a meeting that exists already. */
export function whenFromMeeting(meeting: Pick<Meeting, 'startsAt' | 'recurrence' | 'dayStarts'>): WhenValue {
  return {
    ...whenFromRecurrence(meeting.recurrence),
    timed: true,
    timeStart: meeting.startsAt.slice(11),
    perDay: meeting.dayStarts !== undefined,
    dayStarts: { ...meeting.dayStarts },
  };
}

/** The date a meeting that starts on or after `date` first takes place: `date` itself unless the repeat skips it. */
export function firstMeetingDate(v: WhenValue, date: string): string {
  const rec = meetingRecurrenceFromWhen(v);
  if (!rec) return date;
  for (let i = 0; i < 400; i++) {
    const day = addDays(date, i);
    const local = toLocalDate(day);
    if (rec.type === 'daily' || (rec.type === 'weekly' && rec.daysOfWeek.includes(local.getDay())) || (rec.type === 'monthly' && rec.daysOfMonth.includes(local.getDate()))) return day;
  }
  return date;
}
