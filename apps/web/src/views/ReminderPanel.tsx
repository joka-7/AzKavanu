import type { Repository, StudyTrack } from '@kavanu/core';
import { useState } from 'react';
import { useLocale, useServices } from '../context';
import { ensurePermission } from '../platform/notifications';
import { REMINDER_LEADS, minutesBefore } from '../reminderLead';
import { Sheet } from './Sheet';
import { Icon } from './Icon';
import { TimeField } from './TimeField';
import { WeekdayPicker } from './WeekdayPicker';

/** A repeating reminder from the app for one track: a time, whether to skip it once the day is done, and which days. */
export function ReminderPanel({ repo, track, onClose }: { repo: Repository; track: StudyTrack; onClose: () => void }) {
  const { notifier, replanReminders } = useServices();
  const { t } = useLocale();
  const start = track.time?.start;
  const [time, setTime] = useState(start ?? '20:00');
  const [onlyIfNotDone, setOnlyIfNotDone] = useState(true);
  const [days, setDays] = useState<number[]>([]);
  const [saved, setSaved] = useState<{ time: string; arrives: boolean } | null>(null);
  const times = track.reminders.map((r) => r.time).sort().join(', ');

  return (
    <Sheet title={t.remindMe} onClose={onClose}>
      <form
        className="session-panel"
        onSubmit={(e) => {
          e.preventDefault();
          void Promise.all([ensurePermission(notifier), repo.addReminder(track.id, time, onlyIfNotDone, days)]).then(([permission]) => {
            // The save re-plans by itself, but may do so before the person has allowed notifications.
            replanReminders();
            setSaved({ time, arrives: permission === 'granted' });
          });
        }}
      >
        {times && <span className="muted small">{t.reminderExisting(times)}</span>}
        <div className="field narrow">
          <span>{t.reminderAt}</span>
          <TimeField label={t.reminderAt} value={time} onChange={setTime} />
        </div>
        {start !== undefined && (
          <div className="days" role="group" aria-label={t.remindWhen}>
            {REMINDER_LEADS.map((lead) => (
              <button type="button" key={lead} className="day-toggle" aria-pressed={time === minutesBefore(start, lead)} onClick={() => setTime(minutesBefore(start, lead))}>
                {lead === 0 ? t.alarmAtStart : t.alarmMin(lead)}
              </button>
            ))}
          </div>
        )}
        <label className="choice">
          <input type="checkbox" checked={onlyIfNotDone} onChange={(e) => setOnlyIfNotDone(e.target.checked)} /> {t.onlyIfNotDone}
        </label>
        <WeekdayPicker selected={days} onChange={setDays} />
        {!notifier.background && <span className="muted small">{t.browserReminderNote}</span>}
        {saved && (saved.arrives ? <span role="status">{t.reminderSaved(saved.time)}</span> : <span className="error" role="alert">{t.reminderSavedBlocked}</span>)}
        <div className="actions tight">
          <button className="btn primary"><Icon name="check" />{t.save}</button>
          <button type="button" className="btn" onClick={onClose}>
            <Icon name="close" />
            {t.cancel}
          </button>
        </div>
      </form>
    </Sheet>
  );
}
