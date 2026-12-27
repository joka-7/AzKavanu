import { meetingStartsOnDay, type GroupView, type ISODate } from '@kavanu/core';
import { useLocale } from '../context';
import { intlFor } from '../i18n';
import { isMeeting, type MeetingGroup } from './MeetingView';

/** One time a meeting takes place on a day. */
export interface DayMeeting {
  group: MeetingGroup;
  /** Milliseconds since the epoch. */
  start: number;
}

/** The meetings that take place on `date` on this device's clock, earliest first; not those the owner took this person out of. */
export function meetingsOnDay(groups: readonly GroupView[], date: ISODate): DayMeeting[] {
  return groups
    .filter(isMeeting)
    .filter((group) => !group.removed)
    .flatMap((group) => meetingStartsOnDay(group.meeting, date).map((start) => ({ group, start })))
    .sort((a, b) => a.start - b.start);
}

/** The day page's list of meetings: when, where, and what this person answered. Answering is on the Meetings screen. */
export function DayMeetings({ meetings, onOpenMeetings }: { meetings: readonly DayMeeting[]; onOpenMeetings: () => void }) {
  const { locale, t } = useLocale();
  const time = new Intl.DateTimeFormat(intlFor(locale), { timeStyle: 'short' });
  const answers = { yes: t.rsvpYes, no: t.rsvpNo, maybe: t.rsvpMaybe };
  return (
    <>
      <div className="study-head">
        <h3>{t.dayMeetings}</h3>
      </div>
      <ul className="sessions">
        {meetings.map(({ group, start }) => {
          const { where } = group.meeting;
          const isLink = where !== undefined && /^https?:\/\//.test(where);
          const answer = group.members.find((m) => m.isMe)?.rsvp;
          return (
            <li key={`${group.id}-${start}`} className="session meeting">
              <div className="session-main">
                <div className="chips">
                  <span className="chip chip-track">{time.format(start)}</span>
                  <span className="chip">{t.meetingMinutes(group.meeting.durationMinutes)}</span>
                </div>
                <span className="session-title">{group.name}</span>
                {where && !isLink && <span className="session-notes">{where}</span>}
                {answer && <span className="session-quota">{t.myAnswer(answers[answer])}</span>}
              </div>
              <div className="session-links">
                {isLink && (
                  <a className="session-link" href={where} target="_blank" rel="noopener noreferrer">
                    {t.meetingJoinLink}
                  </a>
                )}
                <button className="session-link" aria-label={`${t.goToMeeting}: ${group.name}`} onClick={onOpenMeetings}>
                  {t.goToMeeting}
                </button>
              </div>
            </li>
          );
        })}
      </ul>
    </>
  );
}
