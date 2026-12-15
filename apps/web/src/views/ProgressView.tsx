import { HDate } from '@hebcal/core';
import { diffDays, groupByHebrewMonth, groupByWeek, toISODate, trackProgress, type ISODate, type StudyTrack, type TrackProgress } from '@kavanu/core';
import { useEffect, useRef, useState } from 'react';
import { useLocale, useRepo } from '../context';
import { intlFor } from '../i18n';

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

const monthLabel = (date: ISODate, locale: string) => formatter(locale, 'hebrew', { month: 'long', year: 'numeric' }).format(at(date));

function Cell({ day, calendar, locale, style }: { day: Day; calendar: Calendar; locale: string; style?: { gridRow: number } | undefined }) {
  return <span className={`hm hm-${day.state}`} title={dayLabel(day.date, locale, calendar)} style={style} />;
}

/** A year of days, one cell each. It opens scrolled to today, which is at the end. */
function Heatmap({ days, calendar, locale, label }: { days: readonly Day[]; calendar: Calendar; locale: string; label: string }) {
  const grid = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (grid.current) grid.current.scrollLeft = grid.current.scrollWidth;
  }, []);
  // The grid fills a column at a time, so a run's first day is pushed down to its weekday's row.
  const weekdayRow = (date: ISODate) => ({ gridRow: at(date).getDay() + 1 });
  return (
    <div ref={grid} className="heatmap" role="img" aria-label={label}>
      {calendar === 'hebrew' ? (
        groupByHebrewMonth(days).map((block) => (
          <div key={block.first} className="hm-month">
            <span className="hm-month-name">{monthLabel(block.first, locale)}</span>
            <div className="hm-grid">
              {block.days.map((d, i) => (
                <Cell key={d.date} day={d} calendar={calendar} locale={locale} style={i === 0 ? weekdayRow(d.date) : undefined} />
              ))}
            </div>
          </div>
        ))
      ) : (
        <div className="hm-grid">
          {days.map((d, i) => (
            <Cell key={d.date} day={d} calendar={calendar} locale={locale} style={i === 0 ? weekdayRow(d.date) : undefined} />
          ))}
        </div>
      )}
    </div>
  );
}

function useProgress(track: StudyTrack, today: ISODate): TrackProgress {
  const repo = useRepo();
  return trackProgress(track.schedule, repo.doneDates(track.id), today, { hasSession: (date) => repo.session(track, date) !== null });
}

/** The days a track missed, a week at a time, so a long gap is a few lines rather than a long list. */
function CatchUp({ track, missed, calendar }: { track: StudyTrack; missed: readonly ISODate[]; calendar: Calendar }) {
  const repo = useRepo();
  const { locale, t } = useLocale();
  const weeks = groupByWeek(missed);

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
                {t.weekOf(dayLabel(week.weekStart, locale, calendar))} · {t.missedBadge(week.dates.length)}
              </summary>
              <ul className="access-list">
                {week.dates.map((date) => (
                  <li key={date}>
                    <span>{dayLabel(date, locale, calendar)}</span>
                    <button className="btn" aria-label={`${t.markDone(track.title)} (${date})`} onClick={() => void repo.setDone(track.id, date, true)}>
                      {t.markDoneBtn}
                    </button>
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

function TrackDetail({ track, today, calendar }: { track: StudyTrack; today: ISODate; calendar: Calendar }) {
  const { locale, t } = useLocale();
  const progress = useProgress(track, today);
  const doneDays = progress.days.filter((d) => d.state === 'done').length;
  const missedDays = progress.days.filter((d) => d.state === 'missed').length;

  return (
    <section className="card progress-card" style={{ '--track': track.color }}>
      <h2>{track.title}</h2>
      <p className="muted small">
        {t.streak(progress.streak)} · {t.last30(progress.doneLast30)}
      </p>
      <Goal track={track} today={today} />
      <Heatmap key={calendar} days={progress.days} calendar={calendar} locale={locale} label={t.heatmapLabel(track.title, doneDays, missedDays)} />
      <p className="muted small">{t.heatmapLegend}</p>
      <CatchUp track={track} missed={progress.missed} calendar={calendar} />
    </section>
  );
}

const RECENT_DAYS = 30;

/** One track in the overview: its streak, the last four weeks and how many days wait to be caught up. */
function TrackRow({ track, today, onOpen }: { track: StudyTrack; today: ISODate; onOpen: () => void }) {
  const { locale, t } = useLocale();
  const progress = useProgress(track, today);
  return (
    <button className="card track-row" style={{ '--track': track.color }} onClick={onOpen}>
      <strong>{track.title}</strong>
      <span className="muted small">
        {t.streak(progress.streak)} · {t.last30(progress.doneLast30)}
      </span>
      <Goal track={track} today={today} />
      <span className="hm-strip" role="img" aria-label={t.recentDaysLabel(track.title)}>
        {progress.days.slice(-RECENT_DAYS).map((d) => (
          <Cell key={d.date} day={d} calendar="gregorian" locale={locale} />
        ))}
      </span>
      {progress.missed.length > 0 && <span className="badge-missed small">{t.missedBadge(progress.missed.length)}</span>}
    </button>
  );
}

/** The longest running streak and everything done in the last 30 days, across the tracks shown. */
function Summary({ tracks, today }: { tracks: readonly StudyTrack[]; today: ISODate }) {
  const repo = useRepo();
  const { t } = useLocale();
  const all = tracks.map((track) => trackProgress(track.schedule, repo.doneDates(track.id), today, { hasSession: (date) => repo.session(track, date) !== null }));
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

/** Every active track at a glance; opening one shows its year, and the days it missed week by week. */
export function ProgressView() {
  const repo = useRepo();
  const { locale, t } = useLocale();
  const [openId, setOpenId] = useState<string | null>(null);
  const today = toISODate(new Date());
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
        <p className="muted small">{t.progressSubtitle}</p>
      </div>
      {!open && <Summary tracks={tracks} today={today} />}
      <div className="segmented wide" role="group" aria-label={t.calendarKind}>
        {(['hebrew', 'gregorian'] as const).map((kind) => (
          <button key={kind} aria-pressed={calendar === kind} onClick={() => void repo.setSetting('calendar', kind)}>
            {kind === 'hebrew' ? t.calHebrew : t.calGregorian}
          </button>
        ))}
      </div>
      {open ? (
        <>
          <button className="btn" onClick={() => setOpenId(null)}>
            {t.progressAllTracks}
          </button>
          <TrackDetail track={open} today={today} calendar={calendar} />
        </>
      ) : (
        tracks.map((track) => <TrackRow key={track.id} track={track} today={today} onOpen={() => setOpenId(track.id)} />)
      )}
    </div>
  );
}
