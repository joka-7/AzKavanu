import { HDate, HebrewCalendar, gematriya } from '@hebcal/core';
import {
  addDays,
  dayOfWeek,
  defaultsForLanguage,
  parseISODate,
  occurrence,
  periodProgress,
  resolveAppLinks,
  resolveExtraLinks,
  resolveLink,
  sectionFinish,
  toISODate,
  toLocalDate,
  firstDay,
  trackingSince,
  type ISODate,
  type Repository,
  type SessionPart,
  type StudyTrack,
} from '@kavanu/core';
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { useGroups, useLocale, useRepo } from '../context';
import { hebrewDateText, useWithHebrewDate } from '../hebrewDate';
import { intlFor } from '../i18n';
import { ReminderOrCalendar } from './ReminderOrCalendar';
import { isNative } from '../platform/notifications';
import { DayMeetings, meetingsOnDay } from './DayMeetings';
import { Icon } from './Icon';
import { startOnDay } from '../when';
import { useToday } from '../useToday';

/** The built-in links are Sefaria's, but a track can carry any address, so name the site only when it is Sefaria. */
function isSefaria(url: string): boolean {
  let host: string;
  try {
    host = new URL(url).hostname;
  } catch {
    return false; // a label is not worth breaking the day's card over a malformed template
  }
  return ['sefaria.org', 'sefaria.org.il'].some((site) => host === site || host.endsWith(`.${site}`));
}

/**
 * The author's study apps send the person back here, so on the web they open in this same tab: its
 * `sessionStorage` holds the Google token, and a new tab would have to sign in again. In the Android
 * app they open in the browser, and the app stays open behind it.
 */
const appLinkTarget = isNative ? { target: '_blank', rel: 'noopener noreferrer' } : {};

/** The label of a link into one of the user's own apps. */
function appLinkLabel(t: { openInShasRadar: string; openInOtVaOt: string; openInHelechVaRuach: string }, app: 'shasRadar' | 'otVaOt' | 'helechVaRuach'): string {
  switch (app) {
    case 'shasRadar':
      return t.openInShasRadar;
    case 'otVaOt':
      return t.openInOtVaOt;
    case 'helechVaRuach':
      return t.openInHelechVaRuach;
  }
}

/** What one part of a day with built-in reviews is, in words. */
function partLabel(t: ReturnType<typeof useLocale>['t'], { role, count }: SessionPart): string {
  switch (role) {
    case 'previous':
      return t.partPrevious(count);
    case 'new':
      return t.partNew;
    case 'again':
      return t.partAgain;
    case 'review':
      return t.partReview(count);
    case 'week':
      return t.partWeek;
  }
}

const HEBREW_WEEKDAYS = ['א׳', 'ב׳', 'ג׳', 'ד׳', 'ה׳', 'ו׳', 'ש׳'] as const;

/** Consecutive assigned sessions completed, counting back from today (today may still be open). */
function streak(repo: Repository, track: StudyTrack, today: ISODate): number {
  let n = 0;
  for (let i = 0; i < 730; i++) {
    const date = addDays(today, -i);
    const start = firstDay(track.schedule);
    if (start !== undefined && date < start) break;
    if (occurrence(track.schedule, date) !== 'fixed') continue;
    if (repo.isDone(track.id, date)) n++;
    else if (i > 0) break;
  }
  return n;
}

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

interface CalendarViewProps {
  onAddTrack: () => void;
  onOpenMeetings: () => void;
  initialDate?: ISODate | undefined;
}

export function CalendarView({ onAddTrack, onOpenMeetings, initialDate }: CalendarViewProps) {
  const repo = useRepo();
  const { locale, t } = useLocale();
  const withHebrew = useWithHebrewDate();
  const [panel, setPanel] = useState<{ trackId: string; kind: 'link' | 'remind' | 'note' } | null>(null);
  /** The study whose secondary actions (link, reminder, calendar) are showing. */
  const [moreFor, setMoreFor] = useState<string | null>(null);
  const [linkText, setLinkText] = useState('');
  const [noteDraft, setNoteDraft] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  // Whether the month grid is shown; a per-device preference, so it is kept in this browser only.
  const [monthOpen, setMonthOpen] = useState(() => {
    try {
      return localStorage.getItem('azk.monthOpen') !== '0';
    } catch {
      return true;
    }
  });
  const toggleMonth = () => {
    setMonthOpen(!monthOpen);
    try {
      localStorage.setItem('azk.monthOpen', monthOpen ? '0' : '1');
    } catch {
      // Private mode: the choice just lasts for this visit.
    }
  };
  /** Move the selected day, bringing the month view along with it. */
  const moveDay = (delta: number) => {
    const next = addDays(selected, delta);
    setSelected(next);
    setAnchor(next);
  };
  const today = useToday();
  const [selected, setSelected] = useState<ISODate>(initialDate ?? today);
  const hebrew = repo.setting('calendar', locale === 'he' ? 'hebrew' : 'gregorian') === 'hebrew';
  /** Any date inside the month being shown. */
  const [anchor, setAnchor] = useState<ISODate>(initialDate ?? today);
  const [lastToday, setLastToday] = useState(today);
  if (today !== lastToday) {
    setLastToday(today);
    // A page left open on today follows the date, or Done would be saved to yesterday. An open panel is about the day it was opened on.
    if (selected === lastToday && panel === null) {
      setSelected(today);
      setAnchor(today);
    }
  }

  const tracks = repo.tracks().filter((x) => !x.archived);
  const trackById = new Map(tracks.map((x) => [x.id, x]));
  // A day before a track was in use was never owed, so the month shows no open dot on it.
  const usedSince = new Map(tracks.map((x) => [x.id, trackingSince(x.schedule, repo.doneDates(x.id), today, repo.adoptedOn(x.id))]));
  const month = useMemo(() => monthModel(anchor, hebrew, locale), [anchor, hebrew, locale]);
  const intlLocale = intlFor(locale);
  const weekdayNames = Array.from({ length: 7 }, (_, i) =>
    new Intl.DateTimeFormat(intlLocale, { weekday: 'short' }).format(new Date(2026, 10, 1 + i)),
  );
  const dayLabel = new Intl.DateTimeFormat(intlLocale, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  // One tab stop for the whole month: the chosen day, or the 1st when the chosen day is in another month.
  const tabStop = month.cells.includes(selected) ? selected : month.first;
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
    setSelected(target);
    setAnchor(target);
  };

  const selectedHd = new HDate(toLocalDate(selected));
  const weekday = new Intl.DateTimeFormat(intlLocale, { weekday: 'long' }).format(toLocalDate(selected));
  const gregorianText = new Intl.DateTimeFormat(intlLocale, { day: 'numeric', month: 'long', year: 'numeric' }).format(
    toLocalDate(selected),
  );
  const hebrewText = hebrewDateText(selected, locale);
  const selectedOther = hebrew ? gregorianText : hebrewText;
  const holidays = (HebrewCalendar.getHolidaysOnDate(selectedHd, repo.setting('israel', defaultsForLanguage(navigator.language).israel)) ?? [])
    .map((ev) => ev.render(locale === 'he' ? 'he' : 'en'))
    .join(' · ');

  const goToday = () => {
    setAnchor(today);
    setSelected(today);
  };

  // Timed sessions first, in order of the day; the rest follow by name.
  const sessions = repo.sessions(selected).sort((a, b) => {
    const ta = startOnDay(trackById.get(a.trackId)?.time, selected) ?? '99';
    const tb = startOnDay(trackById.get(b.trackId)?.time, selected) ?? '99';
    return ta < tb ? -1 : ta > tb ? 1 : 0;
  });
  const assigned = sessions.filter((s) => !s.optional);
  const groups = useGroups()?.groups() ?? [];
  const dayMeetings = meetingsOnDay(groups, selected);
  const memberships = repo.memberships();
  const groupNames = new Map(groups.filter((g) => !g.meeting && !g.removed).map((g) => [memberships[g.id]?.trackId, g.name]));
  const doneCount = assigned.filter((s) => repo.isDone(s.trackId, selected)).length;

  return (
    <div className="calendar-layout">
      <div className="day-col">
      <section className="card day" aria-labelledby="day-title">
        <div className="day-nav">
          <button className="btn icon" aria-label={t.prevDay} onClick={() => moveDay(-1)}>
            <span className="chev prev" aria-hidden="true" />
          </button>
          <button className="btn icon" aria-label={t.nextDay} onClick={() => moveDay(1)}>
            <span className="chev next" aria-hidden="true" />
          </button>
          {selected !== today && (
            <button className="pill" onClick={goToday}>
              {t.today}
            </button>
          )}
        </div>
        <p className="eyebrow">{selected === today ? `${t.today} · ${weekday}` : weekday}</p>
        <h2 id="day-title" className="day-date">
          {hebrew ? hebrewText : gregorianText}
        </h2>
        <p className="day-sub">{selectedOther}</p>
        {holidays && <p className="holiday">{holidays}</p>}
      </section>
        {dayMeetings.length > 0 && <DayMeetings meetings={dayMeetings} onOpenMeetings={onOpenMeetings} />}
        {tracks.length > 0 && (
          <div className="study-head">
            <h3>{t.dayStudy}</h3>
            {assigned.length > 0 && <span className="chip">{t.doneOf(doneCount, assigned.length)}</span>}
          </div>
        )}

        {tracks.length === 0 ? (
          <section className="card">
            <div className="empty">
              <p>{t.noTracksYet}</p>
              <button className="btn primary" data-intro="first-track" onClick={onAddTrack}>
                {t.addFirstTrack}
              </button>
            </div>
          </section>
        ) : sessions.length === 0 ? (
          <p className="empty">{t.nothingScheduled}</p>
        ) : (
          <ul className="sessions">
            {sessions.map((s) => {
              const track = trackById.get(s.trackId);
              if (!track) return null;
              const done = repo.isDone(track.id, selected);
              const groupName = groupNames.get(track.id);
              const url = resolveLink(track, s, locale);
              const extra = resolveExtraLinks(track, s, locale);
              const appLinks = resolveAppLinks(s, { trackId: track.id, date: selected });
              const run = s.optional ? 0 : streak(repo, track, today);
              const quota = periodProgress(track.schedule, selected, repo.doneDates(track.id));
              const open = panel?.trackId === track.id ? panel.kind : null;
              const doneAt = done ? repo.progress(track.id, selected)?.doneAt : undefined;
              const doneAtDate = doneAt ? new Date(doneAt) : null;
              const completedText =
                doneAtDate && !Number.isNaN(doneAtDate.getTime())
                  ? new Intl.DateTimeFormat(intlLocale, { timeStyle: 'short' }).format(doneAtDate)
                  : null;
              const note = repo.progress(track.id, selected)?.note;
              const finish = sectionFinish(track, selected, repo.context(track.id));
              const section = finish && (locale === 'he' ? finish.sectionHe : finish.section);
              const finished = done && finish?.date === selected;
              const togglePanel = (kind: 'link' | 'remind' | 'note') => {
                setMessage(null);
                if (open === kind) return setPanel(null);
                setPanel({ trackId: track.id, kind });
                if (kind === 'link') setLinkText(s.customUrl ?? '');
                if (kind === 'note') setNoteDraft(note ?? '');
              };
              return (
                <li key={track.id} className={done ? 'session done' : 'session'} style={{ '--track': track.color }}>
                  <div className="session-main">
                    <div className="chips">
                      <span className="chip chip-track">{track.title}</span>
                      {groupName && (
                        <span className="chip chip-group">
                          <span className="visually-hidden">{t.navTogether}: </span>
                          <Icon name="people" />
                          {groupName}
                        </span>
                      )}
                      {s.reviewing && <span className="chip chip-review">{t.reviewsChip}</span>}
                      {run > 1 && <span className="chip chip-streak">{t.streak(run)}</span>}
                      {track.time && (
                        <span className="chip" dir="ltr">
                          {startOnDay(track.time, selected)}
                        </span>
                      )}
                    </div>
                    <span className="session-title">{(locale === 'he' && s.labelHe) || s.label}</span>
                    {quota && (
                      <span className={quota.done >= quota.target ? 'session-streak' : 'session-quota'}>
                        {t.quota(quota.done, quota.target, quota.per)}
                      </span>
                    )}
                    {finish && section && finished && <span className="session-streak">{t.sectionDone(section)}</span>}
                    {finish && section && !finished && selected >= today && (
                      <span className="session-quota">
                        {t.sectionEnds(section, withHebrew(new Intl.DateTimeFormat(intlLocale, { day: 'numeric', month: 'long' }).format(toLocalDate(finish.date)), finish.date, { year: false }))}
                      </span>
                    )}
                    {track.notes && <span className="session-notes">{track.notes}</span>}
                    {note && <span className="session-notes day-note">{note}</span>}
                  </div>

                  <button
                    className="done-toggle"
                    data-intro="done"
                    aria-pressed={done}
                    aria-label={`${done ? t.doneUndo : t.markDoneBtn}: ${track.title}`}
                    onClick={() => void repo.setDone(track.id, selected, !done)}
                  >
                    <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M5 12.5l4.5 4.5L19 7.5" />
                    </svg>
                  </button>

                  {s.parts && (
                    <div className="session-parts">
                      <ul>
                        {s.parts.map((part) => (
                          <li key={part.role} className={part.role === 'new' || part.role === 'review' ? 'main-part' : undefined}>
                            <span>{partLabel(t, part)}</span>
                            <span className="part-place">{locale === 'he' ? part.labelHe : part.label}</span>
                          </li>
                        ))}
                      </ul>
                      {s.weekend && dayOfWeek(selected) === 5 && <p className="session-notes">{s.weekend === 'same' ? t.weekendSame : s.weekend === 'split' ? t.weekendSplit : t.weekendNewOnBoth}</p>}
                    </div>
                  )}

                  <div className="session-links">
                    {url && (
                      <a className="session-link" href={url} target="_blank" rel="noopener noreferrer">
                        {isSefaria(url) ? t.openInSefaria : t.open}
                      </a>
                    )}
                    {appLinks.map((l) => (
                      <a key={l.app} className="session-link" href={l.url} {...appLinkTarget}>
                        {appLinkLabel(t, l.app)}
                      </a>
                    ))}
                    {extra.map((l) => (
                      <a key={l.label + l.url} className="session-link" href={l.url} target="_blank" rel="noopener noreferrer">
                        {l.label}
                      </a>
                    ))}
                    {!url && (
                      <button className="session-link" aria-expanded={open === 'link'} onClick={() => togglePanel('link')}>
                        <Icon name="link" />
                        {t.addLink}
                      </button>
                    )}
                    {completedText && <span className="session-meta">{t.completedAt(completedText)}</span>}
                    <button
                      className="more-btn"
                      aria-label={`${t.moreActions}: ${track.title}`}
                      aria-expanded={moreFor === track.id}
                      aria-controls={`more-${track.id}`}
                      onClick={() => {
                        setMessage(null);
                        if (moreFor === track.id) setPanel(null);
                        setMoreFor(moreFor === track.id ? null : track.id);
                      }}
                    >
                      <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true">
                        <circle cx="5" cy="12" r="1.8" />
                        <circle cx="12" cy="12" r="1.8" />
                        <circle cx="19" cy="12" r="1.8" />
                      </svg>
                    </button>
                  </div>

                  {moreFor === track.id && (
                    <div className="session-actions session-more" id={`more-${track.id}`}>
                      {url && (
                        <button className="btn" aria-expanded={open === 'link'} onClick={() => togglePanel('link')}>
                          <Icon name="link" />
                          {t.changeLink}
                        </button>
                      )}
                      <button className="btn" aria-expanded={open === 'note'} onClick={() => togglePanel('note')}>
                        <Icon name="pencil" />
                        {t.dayNote}
                      </button>
                      <button className="btn" aria-expanded={open === 'remind'} onClick={() => togglePanel('remind')}>
                        <Icon name="bell" />
                        {t.remindersAndCalendar}
                      </button>
                    </div>
                  )}

                  {open === 'link' && (
                    <form
                      className="session-panel"
                      onSubmit={(e) => {
                        e.preventDefault();
                        repo.setSessionLink(track.id, selected, linkText).then(
                          () => {
                            setMessage(null);
                            setPanel(null);
                          },
                          () => setMessage(t.linkInvalid),
                        );
                      }}
                    >
                      <strong>{t.linkForDay}</strong>
                      <span className="muted small">{t.linkHintDay}</span>
                      <input
                        type="text"
                        inputMode="url"
                        dir="ltr"
                        autoFocus
                        placeholder="https://"
                        aria-label={t.linkForDay}
                        value={linkText}
                        onChange={(e) => setLinkText(e.target.value)}
                      />
                      {message && <span className="error" role="alert">{message}</span>}
                      <div className="actions tight">
                        <button className="btn primary" disabled={!linkText.trim()}>
                          <Icon name="check" />
                          {t.save}
                        </button>
                        {s.customUrl && (
                          <button
                            type="button"
                            className="btn"
                            onClick={() => void repo.setSessionLink(track.id, selected, null).then(() => setPanel(null))}
                          >
                            {t.remove}
                          </button>
                        )}
                        <button type="button" className="btn" onClick={() => setPanel(null)}>
                          <Icon name="close" />
                          {t.cancel}
                        </button>
                      </div>
                    </form>
                  )}

                  {open === 'note' && (
                    <form
                      className="session-panel"
                      onSubmit={(e) => {
                        e.preventDefault();
                        void repo.setDayNote(track.id, selected, noteDraft).then(() => setPanel(null));
                      }}
                    >
                      <label className="field">
                        <span>{t.dayNote}</span>
                        <textarea rows={3} maxLength={2000} autoFocus value={noteDraft} onChange={(e) => setNoteDraft(e.target.value)} />
                      </label>
                      <p className="muted small">{t.dayNoteHint}</p>
                      <div className="actions tight">
                        <button className="btn primary">
                          <Icon name="check" />
                          {t.save}
                        </button>
                        <button type="button" className="btn" onClick={() => setPanel(null)}>
                          <Icon name="close" />
                          {t.cancel}
                        </button>
                      </div>
                    </form>
                  )}

                  {open === 'remind' && <ReminderOrCalendar repo={repo} track={track} date={selected} onClose={() => setPanel(null)} />}
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <section className="card month" data-intro="month" aria-label={month.title}>
        <div className="month-head">
          <div>
            <h2>{month.title}</h2>
            <p className="muted small">{month.subtitle}</p>
          </div>
          <button className="session-link" aria-expanded={monthOpen} aria-controls="month-grid" onClick={toggleMonth}>
            {monthOpen ? t.hideMonth : t.showMonth}
          </button>
        </div>
        {monthOpen && (
          <div className="month-controls">
            <div className="segmented" role="group" aria-label={t.calendarKind}>
              {(['hebrew', 'gregorian'] as const).map((kind) => (
                <button key={kind} aria-pressed={hebrew === (kind === 'hebrew')} onClick={() => void repo.setSetting('calendar', kind)}>
                  {kind === 'hebrew' ? t.calHebrew : t.calGregorian}
                </button>
              ))}
            </div>
            <div className="month-nav" data-intro-from="">
              <button className="btn icon" aria-label={t.prevMonth} onClick={() => setAnchor(addDays(month.first, -1))}>
                <span className="chev prev" aria-hidden="true" />
              </button>
              <button className="pill" onClick={goToday}>
                {t.today}
              </button>
              <button className="btn icon" aria-label={t.nextMonth} onClick={() => setAnchor(addDays(month.last, 1))}>
                <span className="chev next" aria-hidden="true" />
              </button>
            </div>
          </div>
        )}
        <div className="grid" role="grid" id="month-grid" aria-label={month.title} hidden={!monthOpen} ref={gridRef}>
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
                const daySessions = repo
                  .sessions(date)
                  .filter((x) => repo.isDone(x.trackId, date) || (!x.optional && date >= (usedSince.get(x.trackId) ?? date)));
                const dayDone = daySessions.filter((s) => repo.isDone(s.trackId, date)).length;
                const meetingCount = meetingsOnDay(groups, date).length;
                const classes = ['cell'];
                if (date < month.first || date > month.last) classes.push('other');
                if (date === today) classes.push('is-today');
                if (date === selected) classes.push('is-selected');
                const label = [
                  dayLabel.format(toLocalDate(date)),
                  hebrewDateText(date, locale),
                  daySessions.length > 0 ? t.doneOf(dayDone, daySessions.length) : meetingCount === 0 && t.dayNothing,
                  meetingCount > 0 && t.dayMeetingCount(meetingCount),
                ].filter(Boolean).join(', ');
                return (
                  <div
                    key={date}
                    role="gridcell"
                    data-date={date}
                    className={classes.join(' ')}
                    tabIndex={date === tabStop ? 0 : -1}
                    aria-selected={date === selected}
                    aria-current={date === today ? 'date' : undefined}
                    onClick={() => setSelected(date)}
                    onKeyDown={(e) => onGridKey(e, date)}
                  >
                    {/* The name is this text, not an aria-label, so the digits shown and the name read never disagree. */}
                    <span className="visually-hidden">{label}</span>
                    <span className="cell-num" aria-hidden="true">
                      <span className="greg">{hebrew ? hText : d}</span>
                      <span className="heb">{hebrew ? d : hText}</span>
                    </span>
                    <span className="dots" aria-hidden="true">
                      {daySessions.map((s) => {
                        const track = trackById.get(s.trackId);
                        if (!track) return null;
                        return (
                          <span
                            key={s.trackId}
                            className={repo.isDone(s.trackId, date) ? 'dot filled' : 'dot'}
                            style={{ '--track': track.color }}
                          />
                        );
                      })}
                      {meetingCount > 0 && <span className="dot-meeting" />}
                    </span>
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
