import {
  deviceCalendarEvent,
  googleCalendarUrl,
  recurrenceOf,
  repeatFromRecurrence,
  resolveLink,
  type EventEnd,
  type EventRepeat,
  type EventSpec,
  type ISODate,
  type Repository,
  type StudyTrack,
} from '@kavanu/core';
import { useState } from 'react';
import { downloadDailyEvents, downloadEvents } from '../calendarFile';
import { describeError } from '../errors';
import { NoCalendarAppError, addToDeviceCalendar } from '../platform/deviceCalendar';
import { isNative } from '../platform/notifications';
import { weekdayNames } from '../describe';
import { useLocale } from '../context';

type RepeatKind = 'schedule' | 'none' | 'daily' | 'weekly' | 'monthly';

/** How many times of day one panel adds at most. */
const MAX_TIMES = 6;
/** The largest "every N" offered. */
const MAX_INTERVAL = 30;

/** A new time defaults to an hour after the last one, wrapping past midnight. */
function hourAfter(hhmm: string): string {
  const [h = 0, m = 0] = hhmm.split(':').map(Number);
  return `${String((h + 1) % 24).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/** Add one study to the user's own calendar, with details, a repeat rule and an alert. */
export function EventPanel({
  repo,
  track,
  date,
  onClose,
  defaultTitle,
  defaultDetails,
  closeLabel,
}: {
  repo: Repository;
  track: StudyTrack;
  date: ISODate;
  onClose: () => void;
  defaultTitle?: string;
  defaultDetails?: string;
  closeLabel?: string;
}) {
  const { locale, t } = useLocale();
  const session = repo.session(track, date);
  const dayUrl = session ? resolveLink(track, session, locale) : null;
  const scheduleRepeat = repeatFromRecurrence(recurrenceOf(track.schedule));
  const flexible = recurrenceOf(track.schedule).type === 'flexible';
  const names = weekdayNames(locale);
  const dow = new Date(`${date}T12:00:00`).getDay();

  // One event per day needs a calendar file, which the Android app cannot hand to the calendar: it adds the repeating event.
  const [mode, setMode] = useState<'recurring' | 'daily'>('recurring');
  const [title, setTitle] = useState(defaultTitle ?? track.title);
  const [first, setFirst] = useState<ISODate>(date);
  /** One event per time of day: several times make several events, each lasting `lengthMin`. */
  const [starts, setStarts] = useState<string[]>([track.time?.start ?? track.reminders[0]?.time ?? '20:00']);
  const [end, setEnd] = useState(track.time?.end ?? '');
  const [lengthMin, setLengthMin] = useState(String(track.sessionMinutes ?? 30));
  const [every, setEvery] = useState('1');
  /** Separate events only: the weekdays to add them on; none means every study day. */
  const [dailyDays, setDailyDays] = useState<number[]>([]);
  const [kind, setKind] = useState<RepeatKind>(scheduleRepeat ? 'schedule' : 'weekly');
  const [days, setDays] = useState<number[]>([dow]);
  const [monthDays, setMonthDays] = useState<number[]>([Number(date.slice(8))]);
  const [endType, setEndType] = useState<EventEnd['type']>('never');
  const [until, setUntil] = useState<ISODate>(date);
  const [count, setCount] = useState('10');
  const [details, setDetails] = useState(defaultDetails ?? track.notes ?? '');
  // null = automatic: a link to one day's page only makes sense on an event that does not repeat.
  const [linkChoice, setLinkChoice] = useState<boolean | null>(null);
  const [alarm, setAlarm] = useState('15');
  const [message, setMessage] = useState<string | null>(null);

  const toggle = (list: number[], v: number) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
  const repeatEnd: EventEnd = endType === 'until' ? { type: 'until', date: until } : endType === 'count' ? { type: 'count', count: Math.max(1, Math.floor(Number(count)) || 1) } : { type: 'never' };
  const interval = Math.min(MAX_INTERVAL, Math.max(1, Math.floor(Number(every)) || 1));
  const everyN = interval > 1 ? { interval } : {};
  const repeat: EventRepeat =
    kind === 'schedule' && scheduleRepeat
      ? { ...scheduleRepeat, end: repeatEnd }
      : kind === 'daily'
        ? { freq: 'daily', ...everyN, end: repeatEnd }
        : kind === 'weekly'
          ? { freq: 'weekly', ...everyN, days: days.length ? days : [dow], end: repeatEnd }
          : kind === 'monthly'
            ? { freq: 'monthly', ...everyN, monthDays: monthDays.length ? monthDays : [1], end: repeatEnd }
            : { freq: 'none', end: { type: 'never' } };
  const repeats = repeat.freq !== 'none';
  const withLink = linkChoice ?? !repeats;
  const alarmMinutes = alarm === 'none' ? null : Number(alarm);
  const single = starts.length === 1;
  const firstStart = starts[0] ?? '20:00';
  // One time keeps its own end; several share a length, since one end time cannot fit them all.
  const durationMin = single
    ? end && end > firstStart
      ? Number(end.slice(0, 2)) * 60 + Number(end.slice(3)) - Number(firstStart.slice(0, 2)) * 60 - Number(firstStart.slice(3))
      : (track.sessionMinutes ?? 30)
    : Number(lengthMin);
  // The same time twice would be the same event twice.
  const specs: EventSpec[] = [...new Set(starts)].map((start) => ({
    uid: `${track.id}|${first}|${start}`,
    title: title.trim() || track.title,
    description: details,
    ...(withLink && dayUrl ? { url: dayUrl } : {}),
    date: first,
    start,
    ...(single && end ? { end } : { durationMin }),
    repeat,
    alarmMinutes,
  }));
  const setStartAt = (i: number, value: string) => setStarts(starts.map((x, j) => (j === i ? value : x)));

  return (
    <form className="session-panel event-panel" onSubmit={(e) => e.preventDefault()}>
      <strong>{t.addToCalendarBtn}</strong>
      {!flexible && !isNative && (
        <div className="choices column">
          <label>
            <input type="radio" checked={mode === 'recurring'} onChange={() => setMode('recurring')} /> {t.eventModeRecurring}
          </label>
          <label>
            <input type="radio" checked={mode === 'daily'} onChange={() => setMode('daily')} /> {t.eventModeDaily}
          </label>
        </div>
      )}

      <div className={single ? 'row times' : 'times-column'}>
        <div className="field">
          <span>{t.eventStart}</span>
          {starts.map((start, i) => (
            // oxlint-disable-next-line react/no-array-index-key -- a time's place in the list is its identity while it is edited
            <div className="time-row" key={i}>
              <input type="time" required aria-label={`${t.eventStart} ${i + 1}`} value={start} onChange={(e) => setStartAt(i, e.target.value)} />
              {!single && (
                <button type="button" className="btn" onClick={() => setStarts(starts.filter((_, j) => j !== i))}>
                  {t.remove}
                </button>
              )}
            </div>
          ))}
          {starts.length < MAX_TIMES && (
            <button type="button" className="btn" onClick={() => setStarts([...starts, hourAfter(starts.at(-1) ?? '19:00')])}>
              {t.addTime}
            </button>
          )}
        </div>
        {single ? (
          <label className="field">
            <span>{t.eventEnd}</span>
            <input type="time" value={end} onChange={(e) => setEnd(e.target.value)} />
          </label>
        ) : (
          <label className="field">
            <span>{t.eventLength}</span>
            <select value={lengthMin} onChange={(e) => setLengthMin(e.target.value)}>
              {[...new Set([15, 30, 45, 60, 90, 120, track.sessionMinutes ?? 30])].sort((a, b) => a - b).map((n) => (
                <option key={n} value={n}>
                  {n} {t.minutesShort}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>

      {mode === 'daily' && (
        <div className="field">
          <span>{t.reminderDays}</span>
          <div className="days" role="group" aria-label={t.reminderDays}>
            {names.map((n, i) => (
              // oxlint-disable-next-line react/no-array-index-key -- a fixed list of weekdays; the index is the weekday number
              <button type="button" key={i} className="day-toggle" aria-pressed={dailyDays.includes(i)} onClick={() => setDailyDays(toggle(dailyDays, i))}>
                {n}
              </button>
            ))}
          </div>
        </div>
      )}

      {mode === 'recurring' && (
        <>
          <label className="field">
            <span>{t.eventRepeat}</span>
            <select
              value={kind}
              // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the options below are exactly the RepeatKind values
              onChange={(e) => setKind(e.target.value as RepeatKind)}
            >
              {scheduleRepeat && <option value="schedule">{t.repeatSchedule}</option>}
              <option value="none">{t.repeatNone}</option>
              <option value="daily">{t.repeatDaily}</option>
              <option value="weekly">{t.repeatWeekly}</option>
              <option value="monthly">{t.repeatMonthly}</option>
            </select>
          </label>
          {(kind === 'daily' || kind === 'weekly' || kind === 'monthly') && (
            <label className="field narrow every">
              <span>{t.repeatEvery}</span>
              <span className="every-row">
                <input type="number" min={1} max={MAX_INTERVAL} value={every} onChange={(e) => setEvery(e.target.value)} />
                {kind === 'daily' ? t.unitDays : kind === 'weekly' ? t.unitWeeks : t.unitMonths}
              </span>
            </label>
          )}
          {kind === 'weekly' && (
            <div className="days" role="group" aria-label={t.repeatWeekly}>
              {names.map((n, i) => (
                // oxlint-disable-next-line react/no-array-index-key -- a fixed list of weekdays; the index is the weekday number
                <button type="button" key={i} className="day-toggle" aria-pressed={days.includes(i)} onClick={() => setDays(toggle(days, i))}>
                  {n}
                </button>
              ))}
            </div>
          )}
          {kind === 'monthly' && (
            <div className="days month-days" role="group" aria-label={t.repeatMonthly}>
              {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => (
                <button type="button" key={d} className="day-toggle" aria-pressed={monthDays.includes(d)} onClick={() => setMonthDays(toggle(monthDays, d))}>
                  {d}
                </button>
              ))}
            </div>
          )}
          <details className="more">
            <summary>{t.moreOptions}</summary>
            <div className="more-body">
              <label className="field">
                <span>{t.eventTitle}</span>
                <input value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} />
              </label>
              <label className="field narrow">
                <span>{t.eventDate}</span>
                <input type="date" required value={first} onChange={(e) => setFirst(e.target.value)} />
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
                      <input type="date" required value={until} min={first} onChange={(e) => setUntil(e.target.value)} />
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
      )}

      {/* Android's new-event screen takes no alert, so the person picks it there. */}
      {isNative ? (
        <p className="muted small">{t.nativeAlarmNote}</p>
      ) : (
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
      )}

      {message && <span role="status">{message}</span>}
      <div className="actions tight">
        {mode === 'recurring' ? (
          <>
            {/* The phone's or computer's own calendar app first; Google Calendar only for those who use it. */}
            <button
              type="button"
              className="btn primary"
              title={isNative ? undefined : t.addToMyCalendarHint}
              onClick={() => {
                if (!isNative) return downloadEvents(specs);
                // Android's insert screen takes one event: each time opens its own, saved one after another.
                void (async () => {
                  for (const spec of specs) await addToDeviceCalendar(deviceCalendarEvent(spec));
                })().catch((err: unknown) => setMessage(err instanceof NoCalendarAppError ? t.noCalendarApp : describeError(err, t)));
              }}
            >
              {t.addToMyCalendar}
            </button>
            {/* A Google Calendar link carries one event, so several times get one link each. */}
            {specs.map((spec) => (
              <a key={spec.uid} className="btn" href={googleCalendarUrl(spec)} target="_blank" rel="noopener noreferrer" title={t.googleAlertNote}>
                {single ? t.openGoogleCalendar : `${t.openGoogleCalendar} · ${spec.start}`}
              </a>
            ))}
          </>
        ) : (
          <button
            type="button"
            className="btn primary"
            onClick={() => {
              const n = downloadDailyEvents(repo, track, {
                locale,
                appName: t.appName,
                starts,
                days: dailyDays,
                durationMin,
                alarmMinutes,
                from: date,
                link: (d) => {
                  const s = repo.session(track, d);
                  return s ? resolveLink(track, s, locale) : null;
                },
              });
              setMessage(`${n} × ${t.downloadEvent}`);
            }}
          >
            {t.downloadEvent}
          </button>
        )}
        <button type="button" className="btn" onClick={onClose}>
          {closeLabel ?? t.cancel}
        </button>
      </div>
    </form>
  );
}
