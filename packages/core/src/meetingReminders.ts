import { addDays, toISODate, toLocalDate } from './dates';
import { meetingStartsOnDay } from './meeting';
import type { Meeting } from './model';
import { leadDays, momentBefore, type ReminderLead } from './reminderLead';
import type { DesiredNotification } from './reminders';
import { isRestTime } from './restDays';

/** A meeting this person asked to be reminded of. */
export interface MeetingToRemind {
  readonly id: string;
  readonly name: string;
  readonly meeting: Meeting;
  readonly lead: ReminderLead;
}

export interface MeetingPlanOptions {
  readonly windowDays: number;
  /** What the notification says under the meeting's name. */
  readonly describe: (start: number, meeting: Meeting) => string;
  /** Leave out reminders that fall on Shabbat and holidays, by the calendar kept in Israel or elsewhere. */
  readonly quietOnRestDays?: boolean;
  readonly israel?: boolean;
}

/** The reminders of meetings in the coming window, each time a repeating one takes place. None while a time is still voted on. */
export function planMeetingReminders(meetings: Iterable<MeetingToRemind>, now: Date, opts: MeetingPlanOptions): DesiredNotification[] {
  const today = toISODate(now);
  const end = toLocalDate(addDays(today, opts.windowDays)).getTime();
  const out: DesiredNotification[] = [];
  for (const { id, name, meeting, lead } of meetings) {
    // Only the days whose reminders can fall in the window, which a long lead moves well past it.
    const span = leadDays(lead);
    for (let i = span.min; i < opts.windowDays + span.max; i++) {
      for (const start of meetingStartsOnDay(meeting, addDays(today, i))) {
        const at = momentBefore(start, lead);
        if (at <= now || at.getTime() >= end) continue;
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
