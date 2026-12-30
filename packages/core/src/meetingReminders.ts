import { addDays, toISODate } from './dates';
import { meetingStartsOnDay } from './meeting';
import type { Meeting } from './model';
import type { DesiredNotification } from './reminders';
import { isRestTime } from './restDays';

/** A meeting this person asked to be reminded of. */
export interface MeetingToRemind {
  readonly id: string;
  readonly name: string;
  readonly meeting: Meeting;
  readonly minutesBefore: number;
}

export interface MeetingPlanOptions {
  readonly windowDays: number;
  /** What the notification says under the meeting's name. */
  readonly describe: (start: number, meeting: Meeting) => string;
  /** Leave out reminders that fall on Shabbat and holidays, by the calendar kept in Israel or elsewhere. */
  readonly quietOnRestDays?: boolean;
  readonly israel?: boolean;
}

const MINUTE_MS = 60_000;

/** The reminders of meetings in the coming window, each time a repeating one takes place. None while a time is still voted on. */
export function planMeetingReminders(meetings: Iterable<MeetingToRemind>, now: Date, opts: MeetingPlanOptions): DesiredNotification[] {
  const today = toISODate(now);
  const out: DesiredNotification[] = [];
  for (const { id, name, meeting, minutesBefore } of meetings) {
    // A reminder in the window can belong to a meeting after it.
    const lastDay = opts.windowDays + Math.ceil(minutesBefore / (24 * 60));
    for (let i = 0; i < lastDay; i++) {
      for (const start of meetingStartsOnDay(meeting, addDays(today, i))) {
        const at = new Date(start - minutesBefore * MINUTE_MS);
        if (at <= now) continue;
        const time = `${String(at.getHours()).padStart(2, '0')}:${String(at.getMinutes()).padStart(2, '0')}`;
        if (opts.quietOnRestDays && isRestTime(toISODate(at), time, opts.israel ?? true)) continue;
        out.push({
          id: `meeting:${id}|${start}`,
          fireAt: at.getTime(),
          title: name,
          body: opts.describe(start, meeting),
          url: meeting.where && /^https?:\/\//.test(meeting.where) ? meeting.where : null,
        });
      }
    }
  }
  return out.sort((a, b) => a.fireAt - b.fireAt);
}
