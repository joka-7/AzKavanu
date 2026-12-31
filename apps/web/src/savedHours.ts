import { recurrenceOf, rulesOnWeekday, type EventRepeat, type StudyTrack } from '@kavanu/core';
import { isAtStart } from './reminderLead';
import type { WhenValue } from './when';

const WEEK: readonly number[] = [0, 1, 2, 3, 4, 5, 6];

/**
 * The hours (`HH:MM`, the earliest first) a track's saved reminders come at, by the weekdays (0 = Sunday) it is studied on.
 * A reminder tied to the start of the study stands for that start, however long before it comes: that is the event's hour.
 */
function hoursByWeekday(track: StudyTrack): ReadonlyMap<number, readonly string[]> {
  const recurrence = recurrenceOf(track.schedule);
  const days = recurrence.type === 'weekly' ? recurrence.daysOfWeek : WEEK;
  return new Map(
    days.map((day) => {
      const start = track.time?.dayStarts?.[String(day)] ?? track.time?.start;
      const hours = rulesOnWeekday(track.reminders, day).map((rule) => (start !== undefined && isAtStart(rule) ? start : rule.time));
      return [day, [...new Set(hours)].sort()];
    }),
  );
}

/** Every hour that a track's saved reminders give it in a calendar, the earliest first. */
export function savedHours(track: StudyTrack): string[] {
  return [...new Set([...hoursByWeekday(track).values()].flat())].sort();
}

/**
 * How the calendar form starts out for a track that has reminders but no time of its own: at the first hour saved for
 * each day. `weekday` is the day the form opens on, the only one it knows for a track studied a number of times a week.
 */
export function whenFromReminders(track: StudyTrack, weekday: number): Partial<WhenValue> {
  const [earliest] = savedHours(track);
  if (track.time || earliest === undefined) return {};
  const hours = hoursByWeekday(track);
  const { type } = recurrenceOf(track.schedule);
  if (type === 'flexible') return { timeStart: hours.get(weekday)?.[0] ?? earliest };
  if (type === 'monthly') return { timeStart: earliest };
  const firsts = [...hours].flatMap(([day, [first]]) => (first === undefined ? [] : [{ day, first }]));
  const count = (hour: string) => firsts.filter((x) => x.first === hour).length;
  const usual = firsts.reduce((best, { first }) => (count(first) > count(best) ? first : best), firsts[0]?.first ?? earliest);
  const others = firsts.filter((x) => x.first !== usual);
  if (type === 'daily' && firsts.length === WEEK.length && others.length === 0) return { timeStart: usual };
  return {
    when: 'weekly',
    daysOfWeek: firsts.map((x) => x.day),
    timeStart: usual,
    perDay: others.length > 0,
    dayStarts: Object.fromEntries(others.map((x) => [String(x.day), x.first])),
  };
}

/** The saved hours that the calendar form, with its one hour a day, does not hold, each with its weekdays. `taken` are the hours the form has for a weekday. */
export function furtherHours(track: StudyTrack, taken: (weekday: number) => readonly string[]): Map<string, number[]> {
  const further = new Map<string, number[]>();
  for (const [day, hours] of hoursByWeekday(track)) {
    for (const hour of hours) if (!taken(day).includes(hour)) further.set(hour, [...(further.get(hour) ?? []), day]);
  }
  return further;
}

/** A daily repeat kept to some weekdays. One that skips days, or counts by the month, cannot also name weekdays and stays as it is. */
export function onWeekdays(repeat: EventRepeat, days: number[]): EventRepeat {
  return repeat.freq === 'daily' && repeat.interval === undefined && days.length < WEEK.length ? { freq: 'weekly', days, end: repeat.end } : repeat;
}
