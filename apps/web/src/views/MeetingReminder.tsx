import { LEAD_UNITS, type ReminderLead } from '@kavanu/core';
import { useState } from 'react';
import { useLocale, useRepo, useServices } from '../context';
import { meetingLead, setMeetingLead } from '../meetingReminders';
import { ensurePermission, type Notifier } from '../platform/notifications';
import { LeadPicker } from './LeadPicker';

/** This person's own reminder of a meeting, from the app. */
export function MeetingReminder({ notifier, groupId }: { notifier: Notifier; groupId: string }) {
  const { replanReminders } = useServices();
  const repo = useRepo();
  const { t } = useLocale();
  const [arrives, setArrives] = useState<boolean | null>(null);
  const lead = meetingLead(repo, groupId);

  const choose = async (next: ReminderLead | null) => {
    setArrives(null);
    // Asked first and together with the save: the question may be shown only straight from the person's own choice.
    const [permission] = await Promise.all([next === null ? null : ensurePermission(notifier), setMeetingLead(repo, groupId, next)]);
    // The save re-plans by itself, but may do so before the person has allowed notifications.
    replanReminders();
    if (permission !== null) setArrives(permission === 'granted');
  };

  return (
    <div>
      <LeadPicker label={t.meetingReminder} noneLabel={t.meetingReminderNone} units={LEAD_UNITS} initial={lead} onChange={(next) => void choose(next)} />
      {lead !== null && (
        <p className="muted small">{t.meetingReminderNote}</p>
      )}
      {arrives === true && <p role="status">{t.meetingReminderSaved}</p>}
      {arrives === false && <p className="error" role="alert">{t.reminderSavedBlocked}</p>}
    </div>
  );
}
