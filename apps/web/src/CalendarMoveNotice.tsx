import { nextMeetingStart } from '@kavanu/core';
import { useState } from 'react';
import { useGroups, useLocale, useRepo, useServices } from './context';
import { meetingLead } from './meetingReminders';
import { prefs } from './platform/prefs';

const SEEN_KEY = 'azk.calendarMoveSeen';

/** Once, in a browser, to someone with saved reminders: the calendar reminds from now on, and their hours wait to be added to it. */
export function CalendarMoveNotice({ onOpenTracks, onOpenMeetings }: { onOpenTracks: () => void; onOpenMeetings: () => void }) {
  const { t } = useLocale();
  const repo = useRepo();
  const groups = useGroups();
  const { notifier } = useServices();
  const [now] = useState(() => Date.now());
  const [seen, setSeen] = useState(() => prefs.get(SEEN_KEY) === '1');
  if (notifier || seen) return null;
  const tracks = repo.tracks().some((track) => !track.archived && track.reminders.length > 0);
  const meetings = (groups?.groups() ?? []).some((group) => group.meeting && !group.removed && nextMeetingStart(group.meeting, now) !== null && meetingLead(repo, group.id) !== null);
  if (!tracks && !meetings) return null;

  const answered = (act?: () => void) => () => {
    prefs.set(SEEN_KEY, '1');
    setSeen(true);
    act?.();
  };
  return (
    <aside className="done-note install-note" aria-label={t.calendarMoveTitle}>
      <p>
        <strong>{t.calendarMoveTitle}</strong> <span className="small">{t.calendarMoveText}</span>
      </p>
      <div className="actions tight">
        {tracks && (
          <button className="btn primary" onClick={answered(onOpenTracks)}>
            {t.calendarMoveTracks}
          </button>
        )}
        {meetings && (
          <button className="btn primary" onClick={answered(onOpenMeetings)}>
            {t.calendarMoveMeetings}
          </button>
        )}
        <button className="btn" onClick={answered()}>
          {t.gotIt}
        </button>
      </div>
    </aside>
  );
}
