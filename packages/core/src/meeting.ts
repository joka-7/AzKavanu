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
