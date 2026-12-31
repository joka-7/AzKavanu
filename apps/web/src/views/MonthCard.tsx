import { HDate, gematriya } from '@hebcal/core';
import { addDays, dayBook, dayOfWeek, dayRef, dayStates, parseISODate, toISODate, toLocalDate, trackingSince, type DayState, type ISODate, type StudyTrack } from '@kavanu/core';
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { useLocale, useRepo } from '../context';
import { hebrewDateText } from '../hebrewDate';
import { intlFor } from '../i18n';

const HEBREW_WEEKDAYS = ['א׳', 'ב׳', 'ג׳', 'ד׳', 'ה׳', 'ו׳', 'ש׳'] as const;

interface MonthModel {
  title: string;
  /** The same span in the other calendar, e.g. "Nov – Dec 2026" under a Hebrew month. */
  subtitle: string;
  cells: ISODate[];
  first: ISODate;
  last: ISODate;
}

/** The month containing `anchor`, in either calendar, as whole weeks starting on Sunday. */
function monthModel(anchor: ISODate, hebrew: boolean, locale: string): MonthModel {
  const intl = intlFor(locale);
  let first: ISODate;
  let last: ISODate;
  let title: string;
  let subtitle: string;
  if (hebrew) {
    const hd = new HDate(toLocalDate(anchor));
    const start = new HDate(1, hd.getMonth(), hd.getFullYear());
    first = toISODate(start.greg());
    last = addDays(first, start.daysInMonth() - 1);
    title =
      locale === 'he'
        ? start.renderGematriya(true).split(' ').slice(1).join(' ')
        : `${start.getMonthName()} ${start.getFullYear()}`;
    const fmt = new Intl.DateTimeFormat(intl, { month: 'short', year: 'numeric' });
    const a = fmt.format(toLocalDate(first));
    const b = fmt.format(toLocalDate(last));
    subtitle = a === b ? a : `${a} – ${b}`;
  } else {
    const { y, m } = parseISODate(anchor);
    first = `${y}-${String(m).padStart(2, '0')}-01`;
    last = addDays(m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, '0')}-01`, -1);
    title = new Intl.DateTimeFormat(intl, { month: 'long', year: 'numeric' }).format(toLocalDate(first));
    const name = (d: ISODate) => {
      const hd = new HDate(toLocalDate(d));
      return locale === 'he' ? hd.renderGematriya(true).split(' ').slice(1).join(' ') : `${hd.getMonthName()} ${hd.getFullYear()}`;
    };
    subtitle = name(first) === name(last) ? name(first) : `${name(first)} – ${name(last)}`;
  }
  const cells: ISODate[] = [];
  for (let d = addDays(first, -dayOfWeek(first)); d <= last || cells.length % 7 !== 0; d = addDays(d, 1)) cells.push(d);
  return { title, subtitle, cells, first, last };
}

/** The grid's cells, a week to a row. */
function weeks(cells: ISODate[]): ISODate[][] {
  return Array.from({ length: cells.length / 7 }, (_, i) => cells.slice(i * 7, i * 7 + 7));
}

/** The same day of the month before (`step` -1) or after (+1), or its last day when that month is shorter. */
function sameDayOfMonth(date: ISODate, month: MonthModel, step: 1 | -1, hebrew: boolean): ISODate {
  const { first, last } = monthModel(step === 1 ? addDays(month.last, 1) : addDays(month.first, -1), hebrew, 'en');
  const dayOf = (d: ISODate) => (hebrew ? new HDate(toLocalDate(d)).getDate() : parseISODate(d).d);
  return addDays(first, Math.min(dayOf(date), dayOf(last)) - 1);
}

/** The day a key moves the grid to from `date`, or null for a key the grid does not handle. */
function keyTarget(key: string, date: ISODate, forward: 1 | -1, month: MonthModel, hebrew: boolean): ISODate | null {
  switch (key) {
    case 'ArrowRight':
      return addDays(date, forward);
    case 'ArrowLeft':
      return addDays(date, -forward);
    case 'ArrowDown':
      return addDays(date, 7);
    case 'ArrowUp':
      return addDays(date, -7);
    case 'Home':
      return addDays(date, -dayOfWeek(date));
    case 'End':
      return addDays(date, 6 - dayOfWeek(date));
    case 'PageDown':
      return sameDayOfMonth(date, month, 1, hebrew);
    case 'PageUp':
      return sameDayOfMonth(date, month, -1, hebrew);
    default:
      return null;
  }
}

/** How many tracks have a button before the rest wait behind "more"; two rows on a phone. */
const BUTTONS_SHOWN = 5;

/** Which track the month shows: a button for each, and one for all of them together. */
function TrackFilter({ tracks, chosen, onChoose }: { tracks: readonly StudyTrack[]; chosen: string | null; onChoose: (id: string | null) => void }) {
  const { t } = useLocale();
  const [all, setAll] = useState(false);
  const fits = tracks.length <= BUTTONS_SHOWN;
  // The chosen track keeps its button when the others are put away.
  const shown = fits || all ? tracks : tracks.filter((x, i) => i < BUTTONS_SHOWN - 1 || x.id === chosen);
  return (
    <div className="track-filter" role="group" aria-label={t.filterMonth}>
      <button type="button" aria-pressed={chosen === null} onClick={() => onChoose(null)}>
        {t.filterAll}
      </button>
      {shown.map((x) => (
        <button key={x.id} type="button" aria-pressed={x.id === chosen} style={{ '--track': x.color }} onClick={() => onChoose(x.id)}>
          <span className="track-dot" aria-hidden="true" />
          <span className="track-name" dir="auto">{x.title}</span>
        </button>
      ))}
      {!fits && (
        <button type="button" className="more" aria-expanded={all} onClick={() => setAll(!all)}>
          {all ? t.filterFewer : t.filterMore(tracks.length - shown.length)}
        </button>
      )}
    </div>
  );
}

/** What the short text of a day is, for the line above the grid. */
function captionKind({ schedule }: StudyTrack): 'daf' | 'lesson' | 'study' {
  switch (schedule.kind) {
    case 'talmudReviews':
      return 'daf';
    case 'freeform':
      return 'lesson';
    case 'fixedCycle':
      return ['dafYomi', 'dafWeekly', 'yerushalmi-vilna'].includes(schedule.cycle) ? 'daf' : 'study';
    case 'sequential':
      return schedule.curriculum === 'custom' ? 'lesson' : schedule.curriculum === 'talmud' ? 'daf' : 'study';
  }
}

/** A day of the one track shown. */
interface TrackDay {
  readonly state: DayState;
  readonly label: string;
  /** Its material in a few characters; undefined where nothing short says it. */
  readonly text: string | undefined;
  readonly book: string | undefined;
}

interface MonthCardProps {
  today: ISODate;
  selected: ISODate | null;
  /** Any date inside the month being shown. */
  anchor: ISODate;
  onSelect: (date: ISODate) => void;
  onAnchor: (date: ISODate) => void;
  onToday: () => void;
  /** Left off where another button on the screen already goes back to today. */
  showToday?: boolean;
  /** How many meetings a day has; left out where the month is only about study. */
  meetingsOn?: (date: ISODate) => number;
  /** On the progress page a track's days are squares, green when done and outlined in red when missed. */
  progress?: boolean;
  open?: boolean;
  /** Stands beside the month's name. */
  action?: ReactNode;
  /** Stands under the grid, and is told which track the month shows. */
  footer?: (track: StudyTrack | null) => ReactNode;
}

/** A month of study: a dot for every track, or one track with its material on each day. */
export function MonthCard({ today, selected, anchor, onSelect, onAnchor, onToday, showToday = true, meetingsOn, progress = false, open = true, action, footer }: MonthCardProps) {
  const repo = useRepo();
  const { locale, t } = useLocale();
  const [chosenId, setChosenId] = useState<string | null>(null);
  const hebrew = repo.setting('calendar', locale === 'he' ? 'hebrew' : 'gregorian') === 'hebrew';
  const month = useMemo(() => monthModel(anchor, hebrew, locale), [anchor, hebrew, locale]);
  const intlLocale = intlFor(locale);
  const weekdayNames = Array.from({ length: 7 }, (_, i) =>
    new Intl.DateTimeFormat(intlLocale, { weekday: 'short' }).format(new Date(2026, 10, 1 + i)),
  );
  const dayLabel = new Intl.DateTimeFormat(intlLocale, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

  const tracks = repo.tracks().filter((x) => !x.archived);
  const trackById = new Map(tracks.map((x) => [x.id, x]));
  const chosen = (chosenId !== null && trackById.get(chosenId)) || null;
  // A day before a track was in use was never owed, so the month shows no open dot on it.
  const usedSince = new Map(tracks.map((x) => [x.id, trackingSince(x.schedule, repo.doneDates(x.id), today, repo.adoptedOn(x.id))]));

  const stateOf = chosen && dayStates(chosen.schedule, repo.doneDates(chosen.id), today, { adopted: repo.adoptedOn(chosen.id), hasSession: (date) => repo.session(chosen, date) !== null });
  /** The chosen track's day, or null when it has none that day, or none that is owed or done. */
  const trackDay = (date: ISODate): TrackDay | null => {
    const session = chosen && repo.session(chosen, date);
    if (!chosen || !stateOf || !session) return null;
    const state = stateOf(date);
    if (state === 'off' && (session.optional || date <= today)) return null;
    return { state, label: (locale === 'he' && session.labelHe) || session.label, text: dayRef(chosen, session, locale), book: dayBook(chosen, session, locale) };
  };

  // One tab stop for the whole month: the chosen day, or the 1st when the chosen day is in another month.
  const tabStop = selected !== null && month.cells.includes(selected) ? selected : month.first;
  const gridRef = useRef<HTMLDivElement>(null);
  /** Set by a key press in the grid, so the day it moved to takes the focus once it is drawn. */
  const focusPending = useRef(false);
  useEffect(() => {
    if (!focusPending.current) return;
    focusPending.current = false;
    gridRef.current?.querySelector<HTMLElement>(`[data-date="${selected}"]`)?.focus();
  }, [selected]);

  /** Arrow keys move by day and week (mirrored right to left), Home and End to the week's ends, Page keys by month. */
  const onGridKey = (e: KeyboardEvent<HTMLDivElement>, date: ISODate) => {
    // With a modifier the key belongs to the browser: Alt+Left is Back.
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const forward = locale === 'he' ? -1 : 1;
    const target = keyTarget(e.key, date, forward, month, hebrew);
    if (target === null) return;
    e.preventDefault();
    // Selecting the same day again renders nothing, so the effect would never run and clear the flag.
    if (target === selected) {
      gridRef.current?.querySelector<HTMLElement>(`[data-date="${selected}"]`)?.focus();
      return;
    }
    focusPending.current = true;
    onSelect(target);
    onAnchor(target);
  };

  const trackDays = new Map(chosen ? month.cells.map((date) => [date, trackDay(date)]) : []);
  const books = [...new Set([...trackDays].flatMap(([date, day]) => (day?.book && date >= month.first && date <= month.last ? [day.book] : [])))];
  /** The books of the month, unless there are too many for one line. */
  const book = books.length <= 2 ? books.join(', ') : '';

  return (
    <section className="card month" data-intro="month" aria-label={month.title}>
      <div className="month-head">
        <div>
          <h2>{month.title}</h2>
          <p className="muted small">{month.subtitle}</p>
        </div>
        {action}
      </div>
      {open && (
        <div className="month-controls">
          <div className="segmented" role="group" aria-label={t.calendarKind}>
            {(['hebrew', 'gregorian'] as const).map((kind) => (
              <button key={kind} aria-pressed={hebrew === (kind === 'hebrew')} onClick={() => void repo.setSetting('calendar', kind)}>
                {kind === 'hebrew' ? t.calHebrew : t.calGregorian}
              </button>
            ))}
          </div>
          <div className="month-nav" data-intro-from="">
            <button className="btn icon" aria-label={t.prevMonth} onClick={() => onAnchor(addDays(month.first, -1))}>
              <span className="chev prev" aria-hidden="true" />
            </button>
            {showToday && (
              <button className="pill" onClick={onToday}>
                {t.today}
              </button>
            )}
            <button className="btn icon" aria-label={t.nextMonth} onClick={() => onAnchor(addDays(month.last, 1))}>
              <span className="chev next" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}
      {open && tracks.length > 0 && <TrackFilter tracks={tracks} chosen={chosen?.id ?? null} onChoose={setChosenId} />}
      {open && progress && (
        <p className="muted small month-legend">
          {book && <strong>{book}</strong>}
          <span>{chosen ? t.monthSquares : t.monthDots}</span>
        </p>
      )}
      {open && !progress && chosen && (
        <p className="muted small month-legend" style={{ '--track': chosen.color }}>
          <span>
            {book && <strong>{book}, </strong>}
            {t.monthCaption(captionKind(chosen))}
          </span>
          <span>
            <span className="key filled" aria-hidden="true" />
            {t.dayDone}
          </span>
          <span>
            <span className="key" aria-hidden="true" />
            {t.monthNotYet}
          </span>
        </p>
      )}
      <div className="grid" role="grid" id="month-grid" aria-label={month.title} hidden={!open} ref={gridRef}>
        <div role="row" className="grid-row">
          {weekdayNames.map((w, i) => (
            <div key={w} className="weekday" role="columnheader">
              {w}
              {locale === 'en' && <span className="weekday-he">{HEBREW_WEEKDAYS[i]}</span>}
            </div>
          ))}
        </div>
        {weeks(month.cells).map((week) => (
          <div key={week[0]} role="row" className="grid-row">
            {week.map((date) => {
              const { d } = parseISODate(date);
              const hd = new HDate(toLocalDate(date));
              const hText = gematriya(hd.getDate());
              // A flexible track has no assigned days, so the grid marks only the days it was done.
              const daySessions = chosen
                ? []
                : repo.sessions(date).filter((x) => repo.isDone(x.trackId, date) || (!x.optional && date >= (usedSince.get(x.trackId) ?? date)));
              const day = trackDays.get(date) ?? null;
              const dayDone = daySessions.filter((s) => repo.isDone(s.trackId, date)).length;
              const meetingCount = chosen ? 0 : (meetingsOn?.(date) ?? 0);
              const classes = ['cell'];
              if (date < month.first || date > month.last) classes.push('other');
              if (date === today) classes.push('is-today');
              if (date === selected) classes.push('is-selected');
              if (chosen) classes.push('one');
              if (progress && day && day.state !== 'off') classes.push('square', `square-${day.state}`);
              const said = day
                ? [day.label, { done: t.dayDone, missed: t.dayMissed, due: t.dayDue, off: undefined }[day.state]]
                : [daySessions.length > 0 ? t.doneOf(dayDone, daySessions.length) : meetingCount === 0 && t.dayNothing, meetingCount > 0 && t.dayMeetingCount(meetingCount)];
              const label = [dayLabel.format(toLocalDate(date)), hebrewDateText(date, locale), ...said].filter(Boolean).join(', ');
              return (
                <div
                  key={date}
                  role="gridcell"
                  data-date={date}
                  className={classes.join(' ')}
                  tabIndex={date === tabStop ? 0 : -1}
                  aria-selected={date === selected}
                  aria-current={date === today ? 'date' : undefined}
                  onClick={() => onSelect(date)}
                  onKeyDown={(e) => onGridKey(e, date)}
                >
                  {/* The name is this text, not an aria-label, so the digits shown and the name read never disagree. */}
                  <span className="visually-hidden">{label}</span>
                  <span className="cell-num" aria-hidden="true">
                    <span className="greg">{hebrew ? hText : d}</span>
                    <span className="heb">{hebrew ? d : hText}</span>
                  </span>
                  {chosen ? (
                    day && !(progress && day.state === 'off') && <DayText day={day} color={chosen.color} square={progress} />
                  ) : (
                    <span className="dots" aria-hidden="true">
                      {daySessions.map((s) => {
                        const track = trackById.get(s.trackId);
                        if (!track) return null;
                        return <span key={s.trackId} className={repo.isDone(s.trackId, date) ? 'dot filled' : 'dot'} style={{ '--track': track.color }} />;
                      })}
                      {meetingCount > 0 && <span className="dot-meeting" />}
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        ))}
      </div>
      {open && footer?.(chosen)}
    </section>
  );
}

/** The width of the longest part that cannot be broken over two lines, in the size of its letters: a day is as narrow as it is. */
function longestPart(text: string): number {
  const width = (part: string) => part.length * 0.68 - (part.match(/[:.,וין׳״'"]/g)?.length ?? 0) * 0.3 + (part.match(/[שמםט]/g)?.length ?? 0) * 0.15;
  return Math.max(...text.split(/(?<=[ –])/).map((part) => width(part.trim())));
}

/** The chosen track's material on a day. On the progress page the whole day has its colour, so the text has none. */
function DayText({ day, color, square }: { day: TrackDay; color: string; square: boolean }) {
  const filled = day.state === 'done' ? ' filled' : '';
  if (day.text === undefined) return square ? null : <span className="dots" aria-hidden="true"><span className={`dot${filled}`} style={{ '--track': color }} /></span>;
  return (
    <span className={square ? 'day-ref plain' : `day-ref${filled}`} style={{ '--track': color, '--longest': String(longestPart(day.text)) }} aria-hidden="true">
      {day.text.split(', ').map((run) => (
        <span key={run}>{run}</span>
      ))}
    </span>
  );
}
