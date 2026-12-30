import { useState } from 'react';
import { useLocale, useRepo, useServices } from '../context';
import { MEETING_LEADS, meetingLead, setMeetingLead } from '../meetingReminders';
import { ensurePermission } from '../platform/notifications';

/** This person's own reminder of a meeting, from the app. */
export function MeetingReminder({ groupId }: { groupId: string }) {
  const { notifier, replanReminders } = useServices();
  const repo = useRepo();
  const { t } = useLocale();
  const [arrives, setArrives] = useState<boolean | null>(null);
  const lead = meetingLead(repo, groupId);

  const choose = async (minutes: number | null) => {
    setArrives(null);
    // Asked first and together with the save: browsers show the question only straight from the person's own choice.
    const [permission] = await Promise.all([minutes === null ? null : ensurePermission(notifier), setMeetingLead(repo, groupId, minutes)]);
    // The save re-plans by itself, but may do so before the person has allowed notifications.
    replanReminders();
    if (permission !== null) setArrives(permission === 'granted');
  };

  return (
    <div>
      <label className="field narrow">
        <span>{t.meetingReminder}</span>
        <select value={lead ?? 'none'} onChange={(e) => void choose(e.target.value === 'none' ? null : Number(e.target.value))}>
          <option value="none">{t.meetingReminderNone}</option>
          {MEETING_LEADS.map((minutes) => (
            <option key={minutes} value={minutes}>
              {minutes === 0 ? t.alarmAtStart : minutes === 24 * 60 ? t.alarmDayBefore : t.alarmMin(minutes)}
            </option>
          ))}
        </select>
      </label>
      {lead !== null && (
        <p className="muted small">
          {t.meetingReminderNote}
          {!notifier.background && ` ${t.browserReminderNote}`}
        </p>
      )}
      {arrives === true && <p role="status">{t.meetingReminderSaved}</p>}
      {arrives === false && <p className="error" role="alert">{t.reminderSavedBlocked}</p>}
    </div>
  );
}
