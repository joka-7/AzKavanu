import { HDate, HebrewCalendar } from '@hebcal/core';
import {
  addDays,
  dayOfWeek,
  defaultsForLanguage,
  occurrence,
  periodProgress,
  resolveAppLinks,
  resolveExtraLinks,
  resolveLink,
  sectionFinish,
  toLocalDate,
  firstDay,
  type ISODate,
  type Repository,
  type SessionPart,
  type StudyTrack,
} from '@kavanu/core';
import { useEffect, useEffectEvent, useState } from 'react';
import { useGroups, useLocale, useRepo } from '../context';
import { hebrewDateText, useWithHebrewDate } from '../hebrewDate';
import { intlFor } from '../i18n';
import { ReminderOrCalendar } from './ReminderOrCalendar';
import { isNative } from '../platform/notifications';
import { DayMeetings, meetingsOnDay } from './DayMeetings';
import { Icon } from './Icon';
import { MonthCard } from './MonthCard';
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

interface CalendarViewProps {
  onAddTrack: () => void;
  onOpenMeetings: () => void;
  initialDate?: ISODate | undefined;
  /** Told the day on screen, or nothing for today, so that the address can name it. */
  onShowDate?: (date: ISODate | undefined) => void;
}

export function CalendarView({ onAddTrack, onOpenMeetings, initialDate, onShowDate }: CalendarViewProps) {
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
  const intlLocale = intlFor(locale);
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

  const showDate = useEffectEvent((date: ISODate) => onShowDate?.(date === today ? undefined : date));
  useEffect(() => showDate(selected), [selected]);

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

      <MonthCard
        today={today}
        selected={selected}
        anchor={anchor}
        onSelect={setSelected}
        onAnchor={setAnchor}
        onToday={goToday}
        // Away from today the day card has the button, which moves the month too.
        showToday={selected === today}
        meetingsOn={(date) => meetingsOnDay(groups, date).length}
        open={monthOpen}
        action={
          <button className="session-link" aria-expanded={monthOpen} aria-controls="month-grid" onClick={toggleMonth}>
            {monthOpen ? t.hideMonth : t.showMonth}
          </button>
        }
      />
    </div>
  );
}
