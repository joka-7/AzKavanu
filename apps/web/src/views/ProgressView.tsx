import { HDate } from '@hebcal/core';
import { dayStates, diffDays, groupByHebrewMonth, groupByWeek, sectionFinish, trackProgress, type ISODate, type StudyTrack, type TrackProgress } from '@kavanu/core';
import { useEffect, useRef, useState } from 'react';
import { useLocale, useRepo } from '../context';
import { useWithHebrewDate } from '../hebrewDate';
import { intlFor } from '../i18n';
import { useToday } from '../useToday';
import { LearnedBefore, learnsByDate } from './LearnedBefore';
import { MonthCard } from './MonthCard';

type Calendar = 'gregorian' | 'hebrew';
type Day = TrackProgress['days'][number];

const formatter = (locale: string, calendar: Calendar, options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat(`${intlFor(locale)}${calendar === 'hebrew' ? '-u-ca-hebrew' : ''}`, options);

const at = (date: ISODate) => new Date(`${date}T12:00:00`);

const dayLabel = (date: ISODate, locale: string, calendar: Calendar) => {
  const weekday = formatter(locale, calendar, { weekday: 'short' }).format(at(date));
  // In Hebrew the day of a Hebrew month is written in letters (כ׳ בכסלו), not as the number 20.
  if (calendar === 'hebrew' && locale === 'he') return `${weekday} ${new HDate(at(date)).renderGematriya(true).split(' ').slice(0, -1).join(' ')}`;
  return formatter(locale, calendar, { weekday: 'short', day: 'numeric', month: 'short' }).format(at(date));
};

const monthLabel = (date: ISODate, locale: string) =>
  // In Hebrew the year is written in letters (תשפ״ז), not as the number 5787.
  locale === 'he'
    ? new HDate(at(date)).renderGematriya(true).split(' ').slice(1).join(' ')
    : formatter(locale, 'hebrew', { month: 'long', year: 'numeric' }).format(at(date));

/** A day in the chosen calendar; a Gregorian one is followed by its Hebrew date when the person wants both. */
function useDayText(calendar: Calendar): (date: ISODate) => string {
  const { locale } = useLocale();
  const withHebrew = useWithHebrewDate();
  return (date) => (calendar === 'hebrew' ? dayLabel(date, locale, calendar) : withHebrew(dayLabel(date, locale, calendar), date, { year: false }));
}

interface CellProps {
  day: Day;
  calendar: Calendar;
  locale: string;
  style?: { gridRow: number } | undefined;
  /** Without it the cell is only a picture, as in the strip of recent days inside another button. */
  onPick?: ((date: ISODate) => void) | undefined;
  picked?: boolean;
}

/** What a day's square says in words, so that it is not told by its colour alone. */
const stateLabel = (state: Day['state'], t: ReturnType<typeof useLocale>['t']) => ({ done: t.dayDone, missed: t.dayMissed, due: t.dayDue, off: t.dayOff })[state];

function Cell({ day, calendar, locale, style, picked, onPick }: CellProps) {
  const { t } = useLocale();
  const label = `${dayLabel(day.date, locale, calendar)}: ${stateLabel(day.state, t)}`;
  if (!onPick) return <span className={`hm hm-${day.state}`} title={label} style={style} />;
  return <button type="button" className={`hm hm-${day.state}`} title={label} aria-label={label} aria-pressed={picked ?? false} style={style} onClick={() => onPick(day.date)} />;
}

/** A year of days, one cell each. It opens scrolled to today, which is at the end. */
function Heatmap({ days, calendar, locale, label, picked, onPick }: { days: readonly Day[]; calendar: Calendar; locale: string; label: string; picked: ISODate | null; onPick: (date: ISODate) => void }) {
  const grid = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = grid.current;
    if (el) el.scrollLeft = getComputedStyle(el).direction === 'rtl' ? -el.scrollWidth : el.scrollWidth;
  }, []);
  // The grid fills a column at a time, so a run's first day is pushed down to its weekday's row.
  const weekdayRow = (date: ISODate) => ({ gridRow: at(date).getDay() + 1 });
  return (
    <div ref={grid} className="heatmap" role="group" aria-label={label}>
      {calendar === 'hebrew' ? (
        groupByHebrewMonth(days).map((block) => (
          <div key={block.first} className="hm-month">
            <span className="hm-month-name">{monthLabel(block.first, locale)}</span>
            <div className="hm-grid">
              {block.days.map((d, i) => (
                <Cell key={d.date} day={d} calendar={calendar} locale={locale} style={i === 0 ? weekdayRow(d.date) : undefined} picked={picked === d.date} onPick={onPick} />
              ))}
            </div>
          </div>
        ))
      ) : (
        <div className="hm-grid">
          {days.map((d, i) => (
            <Cell key={d.date} day={d} calendar={calendar} locale={locale} style={i === 0 ? weekdayRow(d.date) : undefined} picked={picked === d.date} onPick={onPick} />
          ))}
        </div>
      )}
    </div>
  );
}

function useProgress(track: StudyTrack, today: ISODate): TrackProgress {
  const repo = useRepo();
  return trackProgress(track.schedule, repo.doneDates(track.id), today, { adopted: repo.adoptedOn(track.id), hasSession: (date) => repo.session(track, date) !== null });
}

/** What a track studies on a day, in the interface language; empty when it studies nothing then. */
function unitOf(session: { label: string; labelHe?: string | undefined } | null, locale: string): string {
  return session ? ((locale === 'he' && session.labelHe) || session.label) : '';
}

/** What the tapped square of the year was: the day, whether it was done, what it held, and a way into that day. */
function DayInfo({ track, day, calendar, onOpenDay }: { track: StudyTrack; day: Day; calendar: Calendar; onOpenDay: (date: ISODate) => void }) {
  const repo = useRepo();
  const { locale, t } = useLocale();
  const state = stateLabel(day.state, t);
  const unit = unitOf(repo.session(track, day.date), locale);
  const dayText = useDayText(calendar);
  return (
    <div className="day-info" role="status">
      <strong>{dayText(day.date)}</strong>
      <span className="muted small">{unit ? `${state} · ${unit}` : state}</span>
      <button className="btn" onClick={() => onOpenDay(day.date)}>
        {t.openDay}
      </button>
    </div>
  );
}

/** The days a track missed, a week at a time, so a long gap is a few lines rather than a long list. */
function CatchUp({ track, missed, calendar, onOpenDay }: { track: StudyTrack; missed: readonly ISODate[]; calendar: Calendar; onOpenDay: (date: ISODate) => void }) {
  const repo = useRepo();
  const { locale, t } = useLocale();
  const weeks = groupByWeek(missed);
  const dayText = useDayText(calendar);

  const markWeekDone = async (dates: readonly ISODate[]) => {
    for (const date of dates) await repo.setDone(track.id, date, true);
  };

  return (
    <>
      <h3 className="section-label">{t.catchUp}</h3>
      {weeks.length === 0 ? (
        <p className="muted small">{t.catchUpNone}</p>
      ) : (
        <>
          <p className="muted small">{t.missedSummary(missed.length)}</p>
          {weeks.map((week, i) => (
            <details key={week.weekStart} className="missed-week" open={i === 0}>
              <summary>
                {t.weekOf(dayText(week.weekStart))} · {t.missedBadge(week.dates.length)}
              </summary>
              <ul className="access-list">
                {week.dates.map((date) => (
                  <li key={date}>
                    <span>
                      {dayText(date)}
                      <span className="muted small"> · {unitOf(repo.session(track, date), locale)}</span>
                    </span>
                    <span className="actions tight">
                      <button className="btn" aria-label={`${t.openDay} (${date})`} onClick={() => onOpenDay(date)}>
                        {t.openDay}
                      </button>
                      <button className="btn" aria-label={`${t.markDone(track.title)} (${date})`} onClick={() => void repo.setDone(track.id, date, true)}>
                        {t.markDoneBtn}
                      </button>
                    </span>
                  </li>
                ))}
              </ul>
              {week.dates.length > 1 && (
                <button className="btn" aria-label={t.markWeekDoneFor(track.title, dayLabel(week.weekStart, locale, calendar))} onClick={() => void markWeekDone(week.dates)}>
                  {t.markWeekDone}
                </button>
              )}
            </details>
          ))}
        </>
      )}
    </>
  );
}

/** How long until the date a track works towards, when it has one. */
function Goal({ track, today }: { track: StudyTrack; today: ISODate }) {
  const { t } = useLocale();
  if (!track.goal) return null;
  return <span className="muted small">{t.goalCountdown(track.goal.kind, diffDays(track.goal.date, today))}</span>;
}

/** When the tractate or book being studied is finished at this pace. */
function Finish({ track, today }: { track: StudyTrack; today: ISODate }) {
  const repo = useRepo();
  const { locale, t } = useLocale();
  const withHebrew = useWithHebrewDate();
  const finish = sectionFinish(track, today, repo.context(track.id));
  if (!finish) return null;
  const date = withHebrew(new Intl.DateTimeFormat(intlFor(locale), { day: 'numeric', month: 'long', year: 'numeric' }).format(at(finish.date)), finish.date);
  return <p className="muted small">{t.sectionEnds(locale === 'he' ? finish.sectionHe : finish.section, date)}</p>;
}

function TrackDetail({ track, today, calendar, onOpenDay }: { track: StudyTrack; today: ISODate; calendar: Calendar; onOpenDay: (date: ISODate) => void }) {
  const { locale, t } = useLocale();
  const progress = useProgress(track, today);
  const doneDays = progress.days.filter((d) => d.state === 'done').length;
  const missedDays = progress.days.filter((d) => d.state === 'missed').length;
  const [picked, setPicked] = useState<ISODate | null>(null);
  const pickedDay = progress.days.find((d) => d.date === picked);

  return (
    <section className="card progress-card" style={{ '--track': track.color }}>
      <h2>{track.title}</h2>
      <p className="muted small">
        {t.streak(progress.streak)} · {t.last30(progress.doneLast30)}
      </p>
      <Goal track={track} today={today} />
      <Finish track={track} today={today} />
      <Heatmap key={calendar} days={progress.days} calendar={calendar} locale={locale} label={t.heatmapLabel(track.title, doneDays, missedDays)} picked={picked} onPick={setPicked} />
      <p className="muted small">{t.heatmapLegend}</p>
      {pickedDay && <DayInfo track={track} day={pickedDay} calendar={calendar} onOpenDay={onOpenDay} />}
      <CatchUp track={track} missed={progress.missed} calendar={calendar} onOpenDay={onOpenDay} />
      {learnsByDate(track) && <LearnedBefore track={track} today={today} />}
    </section>
  );
}

const RECENT_DAYS = 30;

/** One track in the overview: its streak, the last 30 days and how many days wait to be caught up. */
function TrackRow({ track, today, onOpen }: { track: StudyTrack; today: ISODate; onOpen: () => void }) {
  const { locale, t } = useLocale();
  const progress = useProgress(track, today);
  const recent = progress.days.slice(-RECENT_DAYS);
  const missed = recent.filter((d) => d.state === 'missed').length;
  return (
    <button className="card track-row" style={{ '--track': track.color }} onClick={onOpen}>
      <strong>{track.title}</strong>
      <span className="muted small">
        {t.streak(progress.streak)} · {t.last30(progress.doneLast30)}
      </span>
      <Goal track={track} today={today} />
      <span className="muted small" aria-hidden="true">
        {t.recentDaysLegend(missed > 0)}
      </span>
      <span className="hm-strip" role="img" aria-label={t.recentDaysLabel(track.title, progress.doneLast30, missed)}>
        {recent.map((d) => (
          <Cell key={d.date} day={d} calendar="gregorian" locale={locale} />
        ))}
        <span className="hm-today muted small">{t.today}</span>
      </span>
      {progress.missed.length > 0 && <span className="badge-missed small">{t.missedBadge(progress.missed.length)}</span>}
    </button>
  );
}

/** The longest running streak and everything done in the last 30 days, across the tracks shown. */
function Summary({ tracks, today }: { tracks: readonly StudyTrack[]; today: ISODate }) {
  const repo = useRepo();
  const { t } = useLocale();
  const all = tracks.map((track) => trackProgress(track.schedule, repo.doneDates(track.id), today, { adopted: repo.adoptedOn(track.id), hasSession: (date) => repo.session(track, date) !== null }));
  const bestStreak = Math.max(0, ...all.map((x) => x.streak));
  const doneTotal = all.reduce((sum, x) => sum + x.doneLast30, 0);
  return (
    <section className="card summary-card">
      <p className="eyebrow">{t.summaryStreakLabel}</p>
      <p className="summary-streak">{t.streak(bestStreak)}</p>
      <p className="muted small">{t.summaryDone(doneTotal)}</p>
    </section>
  );
}

/** A month of what was studied. A tapped day says in full what it held, which a small square cannot. */
function MonthProgress({ today, calendar, onOpenDay }: { today: ISODate; calendar: Calendar; onOpenDay: (date: ISODate) => void }) {
  const repo = useRepo();
  const { t } = useLocale();
  const dayText = useDayText(calendar);
  const [anchor, setAnchor] = useState(today);
  const [picked, setPicked] = useState<ISODate | null>(null);

  const info = (track: StudyTrack | null) => {
    if (picked === null) return null;
    if (track) {
      const state = dayStates(track.schedule, repo.doneDates(track.id), today, { adopted: repo.adoptedOn(track.id), hasSession: (date) => repo.session(track, date) !== null })(picked);
      return <DayInfo track={track} day={{ date: picked, state }} calendar={calendar} onOpenDay={onOpenDay} />;
    }
    const sessions = repo.sessions(picked).filter((s) => !s.optional || repo.isDone(s.trackId, picked));
    return (
      <div className="day-info" role="status">
        <strong>{dayText(picked)}</strong>
        <span className="muted small">{sessions.length > 0 ? t.doneOf(sessions.filter((s) => repo.isDone(s.trackId, picked)).length, sessions.length) : t.dayOff}</span>
        <button className="btn" onClick={() => onOpenDay(picked)}>
          {t.openDay}
        </button>
      </div>
    );
  };

  return (
    <MonthCard
      progress
      today={today}
      selected={picked}
      anchor={anchor}
      onSelect={setPicked}
      onAnchor={setAnchor}
      onToday={() => setAnchor(today)}
      footer={info}
    />
  );
}

/** Every active track at a glance; opening one shows its year, and the days it missed week by week. */
export function ProgressView({ onOpenDay }: { onOpenDay: (date: ISODate) => void }) {
  const repo = useRepo();
  const { locale, t } = useLocale();
  const [openId, setOpenId] = useState<string | null>(null);
  const [look, setLook] = useState<'tracks' | 'month'>('tracks');
  const today = useToday();
  const tracks = repo.tracks().filter((x) => !x.archived);
  const calendar: Calendar = repo.setting('calendar', locale === 'he' ? 'hebrew' : 'gregorian');
  const open = tracks.find((x) => x.id === openId);

  if (tracks.length === 0) {
    return (
      <div className="card">
        <p className="empty">{t.noTracksYet}</p>
      </div>
    );
  }
  return (
    <div className="stack">
      <div className="page-head">
        <h2>{t.navProgress}</h2>
        <p className="muted small">{!open && look === 'month' ? t.progressMonthSubtitle : t.progressSubtitle}</p>
      </div>
      {!open && (
        <div className="segmented wide" role="group" aria-label={t.progressLook}>
          <button aria-pressed={look === 'tracks'} onClick={() => setLook('tracks')}>
            {t.progressByTrack}
          </button>
          <button aria-pressed={look === 'month'} onClick={() => setLook('month')}>
            {t.progressByMonth}
          </button>
        </div>
      )}
      {!open && look === 'tracks' && <Summary tracks={tracks} today={today} />}
      {open ? (
        <>
          <button className="btn" onClick={() => setOpenId(null)}>
            {t.progressAllTracks}
          </button>
          <TrackDetail track={open} today={today} calendar={calendar} onOpenDay={onOpenDay} />
        </>
      ) : look === 'month' ? (
        <MonthProgress today={today} calendar={calendar} onOpenDay={onOpenDay} />
      ) : (
        tracks.map((track) => <TrackRow key={track.id} track={track} today={today} onOpen={() => setOpenId(track.id)} />)
      )}
    </div>
  );
}
