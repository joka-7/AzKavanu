import type { Repository, StudyTrack } from '@kavanu/core';
import { useState } from 'react';
import { useLocale, useServices } from '../context';
import { Sheet } from './Sheet';
import { Icon } from './Icon';
import { TimeField } from './TimeField';
import { WeekdayPicker } from './WeekdayPicker';

/** A repeating reminder from the app for one track: a time, whether to skip it once the day is done, and which days. */
export function ReminderPanel({ repo, track, onClose }: { repo: Repository; track: StudyTrack; onClose: () => void }) {
  const { notifier } = useServices();
  const { t } = useLocale();
  const [time, setTime] = useState(track.time?.start ?? '20:00');
  const [onlyIfNotDone, setOnlyIfNotDone] = useState(true);
  const [days, setDays] = useState<number[]>([]);
  const [message, setMessage] = useState<string | null>(null);
  const times = track.reminders.map((r) => r.time).sort().join(', ');

  return (
    <Sheet title={t.remindMe} onClose={onClose}>
      <form
        className="session-panel"
        onSubmit={(e) => {
          e.preventDefault();
          // The reminder planner re-runs on every change, so the new reminder is scheduled right away.
          void repo.addReminder(track.id, time, onlyIfNotDone, days).then(() => setMessage(t.reminderSaved(time)));
        }}
      >
        {times && <span className="muted small">{t.reminderExisting(times)}</span>}
        <div className="field narrow">
          <span>{t.reminderAt}</span>
          <TimeField label={t.reminderAt} value={time} onChange={setTime} />
        </div>
        <label className="choice">
          <input type="checkbox" checked={onlyIfNotDone} onChange={(e) => setOnlyIfNotDone(e.target.checked)} /> {t.onlyIfNotDone}
        </label>
        <WeekdayPicker selected={days} onChange={setDays} />
        {!notifier.background && <span className="muted small">{t.browserReminderNote}</span>}
        {message && <span role="status">{message}</span>}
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
