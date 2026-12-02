import { toISODate, trackProgress, type ISODate, type StudyTrack } from '@kavanu/core';
import { useEffect, useRef } from 'react';
import { useLocale, useRepo } from '../context';
import { intlFor } from '../i18n';

const dayLabel = (date: ISODate, locale: string) =>
  new Intl.DateTimeFormat(intlFor(locale), { weekday: 'short', day: 'numeric', month: 'short' }).format(
    new Date(`${date}T12:00:00`),
  );

/** A year of days, one cell each. It opens scrolled to today, which is at the end. */
function Heatmap({ days, firstWeekday, label }: { days: readonly { date: ISODate; state: string }[]; firstWeekday: number; label: string }) {
  const grid = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (grid.current) grid.current.scrollLeft = grid.current.scrollWidth;
  }, []);
  return (
    <div ref={grid} className="heatmap" role="img" aria-label={label}>
      {days.map((d, i) => (
        <span key={d.date} className={`hm hm-${d.state}`} title={d.date} style={i === 0 ? { gridRow: firstWeekday + 1 } : undefined} />
      ))}
    </div>
  );
}

function TrackProgressCard({ track, today }: { track: StudyTrack; today: ISODate }) {
  const repo = useRepo();
  const { locale, t } = useLocale();
  const progress = trackProgress(track.schedule, repo.doneDates(track.id), today, { hasSession: (date) => repo.session(track, date) !== null });
  const doneDays = progress.days.filter((d) => d.state === 'done').length;
  const missedDays = progress.days.filter((d) => d.state === 'missed').length;
  // The grid fills a column at a time, so the first day is pushed down to its weekday's row.
  const firstWeekday = new Date(`${progress.days[0]?.date ?? today}T12:00:00`).getDay();

  return (
    <section className="card progress-card" style={{ '--track': track.color }}>
      <h2>{track.title}</h2>
      <p className="muted small">
        {t.streak(progress.streak)} · {t.last30(progress.doneLast30)}
      </p>
      <Heatmap days={progress.days} firstWeekday={firstWeekday} label={t.heatmapLabel(track.title, doneDays, missedDays)} />
      <p className="muted small">{t.heatmapLegend}</p>
      <h3 className="section-label">{t.catchUp}</h3>
      {progress.missed.length === 0 ? (
        <p className="muted small">{t.catchUpNone}</p>
      ) : (
        <ul className="access-list">
          {progress.missed.map((date) => (
            <li key={date}>
              <span>{dayLabel(date, locale)}</span>
              <button className="btn" aria-label={`${t.markDone(track.title)} (${date})`} onClick={() => void repo.setDone(track.id, date, true)}>
                {t.markDoneBtn}
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** How each active track has gone: its streak, a year of days at a glance, and the recent days it missed. */
export function ProgressView() {
  const repo = useRepo();
  const { t } = useLocale();
  const today = toISODate(new Date());
  const tracks = repo.tracks().filter((x) => !x.archived);

  if (tracks.length === 0) {
    return (
      <div className="card">
        <p className="empty">{t.noTracksYet}</p>
      </div>
    );
  }
  return (
    <div className="stack">
      {tracks.map((track) => (
        <TrackProgressCard key={track.id} track={track} today={today} />
      ))}
    </div>
  );
}
