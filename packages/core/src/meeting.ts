import { addDays, toISODate, toLocalDate, type ISODate } from './dates';
import type { Meeting } from './model';

/** The offset of `timeZone` from UTC, in milliseconds, at the moment `at`. */
function zoneOffsetMs(timeZone: string, at: number): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
    second: 'numeric',
  }).formatToParts(new Date(at));
  const get = (type: string): number => Number(parts.find((p) => p.type === type)?.value);
  return Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second')) - Math.floor(at / 1000) * 1000;
}

/** When the meeting starts, in milliseconds since the epoch: its wall-clock time read in its own time zone. */
export function meetingStart(meeting: Pick<Meeting, 'startsAt' | 'timeZone'>): number {
  const [date = '', time = ''] = meeting.startsAt.split('T');
  const [y = 0, mo = 1, d = 1] = date.split('-').map(Number);
  const [h = 0, mi = 0] = time.split(':').map(Number);
  const wall = Date.UTC(y, mo - 1, d, h, mi);
  // The offset depends on the moment itself (daylight saving), so settle it from a first guess.
  const first = wall - zoneOffsetMs(meeting.timeZone, wall);
  return wall - zoneOffsetMs(meeting.timeZone, first);
}

/** How far ahead the next time of a repeating meeting is looked for, in days. */
const LOOKAHEAD_DAYS = 800;

/** Whether a repeating meeting takes place on `date`, with the weekday (0 = Sunday) and day of the month already read off it. */
function meets(recurrence: NonNullable<Meeting['recurrence']>, weekday: number, dayOfMonth: number): boolean {
  switch (recurrence.type) {
    case 'daily':
      return true;
    case 'weekly':
      return recurrence.daysOfWeek.includes(weekday);
    case 'monthly':
      return recurrence.daysOfMonth.includes(dayOfMonth);
  }
}

/** When and how often a meeting takes place. */
type MeetingTimes = Pick<Meeting, 'startsAt' | 'timeZone' | 'recurrence' | 'dayStarts'>;

/** The start of the meeting's occurrence on `date`, a date in the meeting's own time zone, or `null` if it does not take place then. */
function startOnOwnDate(meeting: MeetingTimes, date: ISODate): number | null {
  const [firstDate = '', usualTime = ''] = meeting.startsAt.split('T');
  if (!meeting.recurrence) return date === firstDate ? meetingStart(meeting) : null;
  if (date < firstDate) return null;
  const local = toLocalDate(date);
  if (!meets(meeting.recurrence, local.getDay(), local.getDate())) return null;
  return meetingStart({ startsAt: `${date}T${meeting.dayStarts?.[String(local.getDay())] ?? usualTime}`, timeZone: meeting.timeZone });
}

/**
 * The meeting's starts, in milliseconds since the epoch, that fall on `date` on this device's clock.
 * None while its time is still being voted on, since `startsAt` is then only the earliest candidate.
 */
export function meetingStartsOnDay(meeting: MeetingTimes & Pick<Meeting, 'options' | 'chosen'>, date: ISODate): number[] {
  if (meeting.options && meeting.chosen === undefined) return [];
  // The same moment can be the day before or after in the meeting's own time zone.
  return [addDays(date, -1), date, addDays(date, 1)]
    .map((own) => startOnOwnDate(meeting, own))
    .filter((start): start is number => start !== null && toISODate(new Date(start)) === date);
}

/**
 * The start, in milliseconds since the epoch, of the meeting's next occurrence: one that has not
 * ended by `now`, so a meeting that is on right now still counts. A one-off meeting is its own
 * start, or `null` once it has ended. A repeating one is looked for from its first date, or
 * from just before now when that is later; `null` if none lies within `LOOKAHEAD_DAYS`.
 */
export function nextMeetingStart(
  meeting: Pick<Meeting, 'startsAt' | 'timeZone' | 'durationMinutes' | 'recurrence' | 'dayStarts'>,
  now: number,
): number | null {
  const ends = (start: number): number => start + meeting.durationMinutes * 60_000;
  if (!meeting.recurrence) {
    const start = meetingStart(meeting);
    return ends(start) > now ? start : null;
  }
  const [firstDate = ''] = meeting.startsAt.split('T');
  // Two days back: the date can be a day ahead or behind in the meeting's own time zone.
  const recent = addDays(toISODate(new Date(now - meeting.durationMinutes * 60_000)), -2);
  const from = firstDate > recent ? firstDate : recent;
  for (let i = 0; i < LOOKAHEAD_DAYS; i++) {
    const start = startOnOwnDate(meeting, addDays(from, i));
    if (start !== null && ends(start) > now) return start;
  }
  return null;
}
