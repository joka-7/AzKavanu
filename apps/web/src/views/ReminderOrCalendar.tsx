import type { ISODate, Repository, StudyTrack } from '@kavanu/core';
import { useState } from 'react';
import { useLocale, useServices } from '../context';
import { EventPanel } from './EventPanel';
import { Icon } from './Icon';
import { ReminderPanel } from './ReminderPanel';
import { Sheet } from './Sheet';

type Choice = 'ask' | 'reminder' | 'event';

/**
 * One entry for both ways to be reminded of a track, each said in a line: a reminder from this app, or an event in the
 * phone's calendar. In a browser only the calendar can remind, so it opens at once.
 */
export function ReminderOrCalendar({ repo, track, date, onClose }: { repo: Repository; track: StudyTrack; date: ISODate; onClose: () => void }) {
  const { t } = useLocale();
  const { notifier } = useServices();
  const [choice, setChoice] = useState<Choice>('ask');
  if (!notifier || choice === 'event') return <EventPanel repo={repo} track={track} date={date} onClose={onClose} />;
  if (choice === 'reminder') return <ReminderPanel notifier={notifier} repo={repo} track={track} onClose={onClose} />;
  return (
    <Sheet title={t.remindersAndCalendar} onClose={onClose}>
      <div className="choice-rows">
        <button type="button" className="choice-row" onClick={() => setChoice('reminder')}>
          <Icon name="bell" />
          <span>
            <strong>{t.remindMe}</strong>
            <br />
            <span className="muted small">{t.remindMeExplained}</span>
          </span>
        </button>
        <button type="button" className="choice-row" onClick={() => setChoice('event')}>
          <Icon name="calendar" />
          <span>
            <strong>{t.addToCalendarBtn}</strong>
            <br />
            <span className="muted small">{t.addToCalendarExplained}</span>
          </span>
        </button>
      </div>
    </Sheet>
  );
}
