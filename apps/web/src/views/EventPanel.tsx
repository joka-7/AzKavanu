import {
  addDays,
  googleCalendarUrl,
  recurrenceOf,
  resolveLink,
  toLocalDate,
  type EventEnd,
  type EventRepeat,
  type EventSpec,
  type ISODate,
  type Repository,
  type StudyTrack,
} from '@kavanu/core';
import { useState } from 'react';
import { addEventsToCalendar } from '../calendarFile';
import { describeError } from '../errors';
import { NoCalendarAppError } from '../platform/deviceCalendar';
import { isNative } from '../platform/notifications';
import { useLocale } from '../context';
import { DurationField } from './DurationField';
import { MoreOptionsSummary } from './MoreOptionsSummary';
import { Sheet } from './Sheet';
import { WhenFields } from './WhenFields';
import { DateInput } from './DateInput';
import { dayStartsToStore, whenFromRecurrence, type WhenKind, type WhenValue } from '../when';

/** The first day on or after `from` that falls on one of the weekdays, so a weekly event never starts on a day it skips. */
function firstOn(from: ISODate, weekdays: readonly number[]): ISODate {
  for (let i = 0; i < 7; i++) {
    const day = addDays(from, i);
    if (weekdays.includes(toLocalDate(day).getDay())) return day;
  }
  return from;
}

/** What an event can repeat on: dates the calendar can express, so no "twice a week". */
const EVENT_WHENS: readonly WhenKind[] = ['none', 'daily', 'weekly', 'monthly'];

/** The largest "every N" offered. */
const MAX_INTERVAL = 30;

/** Add one study to the user's own calendar, with details, a repeat rule and an alert. */
export function EventPanel({
  repo,
  track,
  date,
  onClose,
  defaultTitle,
  defaultDetails,
  callLink,
  closeLabel,
}: {
  repo: Repository;
  track: StudyTrack;
  date: ISODate;
  onClose: () => void;
  defaultTitle?: string;
  defaultDetails?: string;
  /** Where the group meets online; written into the event so the calendar opens it. */
  callLink?: string;
  closeLabel?: string;
}) {
  const { locale, t } = useLocale();
  const session = repo.session(track, date);
  const dayUrl = session ? resolveLink(track, session, locale) : null;
  const dow = new Date(`${date}T12:00:00`).getDay();
  const ownRecurrence = recurrenceOf(track.schedule);

  const [title, setTitle] = useState(defaultTitle ?? track.title);
  const [first, setFirst] = useState<ISODate>(date);
  // The track's own repeat to begin with; a number of times a week has no fixed days, so it starts as this weekday.
  const [when, setWhen] = useState<WhenValue>(() => ({
    ...whenFromRecurrence(ownRecurrence),
    ...(ownRecurrence.type === 'flexible' ? { when: 'weekly' as const, daysOfWeek: [dow] } : {}),
    timed: true,
    timeStart: track.time?.start ?? track.reminders[0]?.time ?? '20:00',
    perDay: track.time?.dayStarts !== undefined,
    dayStarts: { ...track.time?.dayStarts },
  }));
  const [lengthMin, setLengthMin] = useState(String(track.sessionMinutes ?? 30));
  const [every, setEvery] = useState('1');
  const [endType, setEndType] = useState<EventEnd['type']>('never');
  const [until, setUntil] = useState<ISODate>(date);
  const [count, setCount] = useState('10');
  const [details, setDetails] = useState(defaultDetails ?? track.notes ?? '');
  // null = automatic: a link to one day's page only makes sense on an event that does not repeat.
  const [linkChoice, setLinkChoice] = useState<boolean | null>(null);
  const [alarm, setAlarm] = useState('15');
  const [message, setMessage] = useState<string | null>(null);

  const repeatEnd: EventEnd = endType === 'until' ? { type: 'until', date: until } : endType === 'count' ? { type: 'count', count: Math.max(1, Math.floor(Number(count)) || 1) } : { type: 'never' };
  const interval = Math.min(MAX_INTERVAL, Math.max(1, Math.floor(Number(every)) || 1));
  const everyN = interval > 1 ? { interval } : {};
  const weekdays = when.daysOfWeek.length ? when.daysOfWeek : [dow];
  const repeat: EventRepeat =
    when.when === 'daily'
      ? { freq: 'daily', ...everyN, end: repeatEnd }
      : when.when === 'weekly'
        ? { freq: 'weekly', ...everyN, days: weekdays, end: repeatEnd }
        : when.when === 'monthly'
          ? { freq: 'monthly', ...everyN, monthDays: when.daysOfMonth.length ? when.daysOfMonth : [1], end: repeatEnd }
          : { freq: 'none', end: { type: 'never' } };
  const repeats = repeat.freq !== 'none';
  const withLink = linkChoice ?? !repeats;
  const alarmMinutes = alarm === 'none' ? null : Number(alarm);
  const durationMin = Math.min(1440, Math.max(1, Math.floor(Number(lengthMin)) || 30));
  // Each distinct start time becomes one event, on the weekdays that use it.
  const ownStarts = dayStartsToStore({ ...when, daysOfWeek: weekdays }) ?? {};
  const weekdaysByStart = new Map<string, number[]>();
  if (repeat.freq === 'weekly') {
    for (const day of weekdays) {
      const start = ownStarts[String(day)] ?? when.timeStart;
      weekdaysByStart.set(start, [...(weekdaysByStart.get(start) ?? []), day]);
    }
  } else {
    weekdaysByStart.set(when.timeStart, []);
  }
  const specs: EventSpec[] = [...weekdaysByStart].map(([start, startDays]) => {
    const own: EventRepeat = repeat.freq === 'weekly' ? { ...repeat, days: startDays } : repeat;
    const date0 = repeat.freq === 'weekly' ? firstOn(first, startDays) : first;
    return {
      uid: `${track.id}|${date0}|${start}`,
      title: title.trim() || track.title,
      description: [details.trim(), callLink].filter(Boolean).join('\n\n'),
      ...(withLink && dayUrl ? { url: dayUrl } : {}),
      date: date0,
      start,
      durationMin,
      repeat: own,
      alarmMinutes,
    };
  });

  return (
    <Sheet title={t.addToCalendarBtn} onClose={onClose}>
    <form className="session-panel event-panel" onSubmit={(e) => e.preventDefault()}>
      <WhenFields value={when} onChange={(patch) => setWhen({ ...when, ...patch })} kinds={EVENT_WHENS} timeOptional={false} hebrewMonths={false} timeLabel={t.eventStart} anchorDate={first} />
      <DurationField label={t.eventLength} value={lengthMin} onChange={setLengthMin} />

      <>
        {(when.when === 'daily' || when.when === 'weekly' || when.when === 'monthly') && (
          <label className="field narrow every">
            <span>{t.repeatEvery}</span>
            <span className="every-row">
              <input type="number" min={1} max={MAX_INTERVAL} value={every} onChange={(e) => setEvery(e.target.value)} />
              {when.when === 'daily' ? t.unitDays : when.when === 'weekly' ? t.unitWeeks : t.unitMonths}
            </span>
          </label>
        )}
          <details className="more">
            <MoreOptionsSummary inside={t.moreInEvent} />
            <div className="more-body">
              <label className="field">
                <span>{t.eventTitle}</span>
                <input value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} />
              </label>
              <label className="field narrow">
                <span>{t.eventDate}</span>
                <DateInput required value={first} onChange={(e) => setFirst(e.target.value)} />
              </label>
              {repeats && (
                <>
                  <label className="field narrow">
                    <span>{t.eventEnds}</span>
                    <select
                      value={endType}
                      // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the options below are exactly the EventEnd types
                      onChange={(e) => setEndType(e.target.value as EventEnd['type'])}
                    >
                      <option value="never">{t.endNever}</option>
                      <option value="until">{t.endOn}</option>
                      <option value="count">{t.endAfter}</option>
                    </select>
                  </label>
                  {endType === 'until' && (
                    <label className="field narrow">
                      <span>{t.endOn}</span>
                      <DateInput required value={until} min={first} onChange={(e) => setUntil(e.target.value)} />
                    </label>
                  )}
                  {endType === 'count' && (
                    <label className="field narrow">
                      <span>{t.endAfter}</span>
                      <input type="number" min={1} max={999} value={count} onChange={(e) => setCount(e.target.value)} />
                    </label>
                  )}
                </>
              )}
              <label className="field">
                <span>{t.eventDetails}</span>
                <textarea rows={3} maxLength={1000} value={details} onChange={(e) => setDetails(e.target.value)} />
              </label>
              {dayUrl && (
                <label className="choice">
                  <input type="checkbox" checked={withLink} onChange={(e) => setLinkChoice(e.target.checked)} /> {t.eventIncludeLink}
                </label>
              )}
              {repeats && <span className="muted small">{t.eventRecurringNote}</span>}
            </div>
          </details>
      </>

      {/* Android's new-event screen takes no alert, so the person picks it there. */}
      {isNative ? (
        <p className="muted small">{t.nativeAlarmNote} {t.alarmUseReminder}</p>
      ) : (
        <>
          <label className="field narrow">
            <span>{t.eventAlarm}</span>
            <select value={alarm} onChange={(e) => setAlarm(e.target.value)}>
              <option value="none">{t.alarmNone}</option>
              <option value="0">{t.alarmAtStart}</option>
              {[10, 15, 30, 60].map((n) => (
                <option key={n} value={n}>
                  {t.alarmMin(n)}
                </option>
              ))}
            </select>
          </label>
          <p className="muted small">{t.googleAlertNote} {t.alarmUseReminder}</p>
        </>
      )}

      {message && <span role="status">{message}</span>}
      <div className="actions tight">
        <button
          type="button"
          className="btn primary"
          title={isNative ? undefined : t.addToMyCalendarHint}
          onClick={() => void addEventsToCalendar(specs).catch((err: unknown) => setMessage(err instanceof NoCalendarAppError ? t.noCalendarApp : describeError(err, t)))}
        >
          {t.addToMyCalendar}
        </button>
        {/* In a browser the calendar file is the only way into the device's calendar, so Google Calendar is offered too. A link carries one event, so several times get one link each. */}
        {!isNative &&
          specs.map((spec) => (
            <a key={spec.uid} className="btn" href={googleCalendarUrl(spec)} target="_blank" rel="noopener noreferrer" title={t.googleAlertNote}>
              {specs.length === 1 ? t.openGoogleCalendar : `${t.openGoogleCalendar} · ${spec.start}`}
            </a>
          ))}
        <button type="button" className="btn" onClick={onClose}>
          {closeLabel ?? t.cancel}
        </button>
      </div>
    </form>
    </Sheet>
  );
}
