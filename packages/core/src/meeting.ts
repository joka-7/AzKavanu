import { addDays, toISODate, toLocalDate } from './dates';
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

/**
 * The start, in milliseconds since the epoch, of the meeting's next occurrence: one that has not
 * ended by `now`, so a meeting that is on right now still counts. A one-off meeting is its own
 * start, or `null` once it has ended. A repeating one is looked for from its first date on,
 * `null` if none lies within `LOOKAHEAD_DAYS`.
 */
export function nextMeetingStart(
  meeting: Pick<Meeting, 'startsAt' | 'timeZone' | 'durationMinutes' | 'recurrence' | 'dayStarts'>,
  now: number,
): number | null {
  const ends = (start: number): number => start + meeting.durationMinutes * 60_000;
  const { recurrence } = meeting;
  if (!recurrence) {
    const start = meetingStart(meeting);
    return ends(start) > now ? start : null;
  }
  const [firstDate = '', usualTime = ''] = meeting.startsAt.split('T');
  for (let i = 0; i < LOOKAHEAD_DAYS; i++) {
    const date = addDays(firstDate, i);
    const local = toLocalDate(date);
    if (!meets(recurrence, local.getDay(), local.getDate())) continue;
    const start = meetingStart({ startsAt: `${toISODate(local)}T${meeting.dayStarts?.[String(local.getDay())] ?? usualTime}`, timeZone: meeting.timeZone });
    if (ends(start) > now) return start;
  }
  return null;
}
