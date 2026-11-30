import {
  addDays,
  buildIcs,
  eventsIcs,
  planReminders,
  toISODate,
  toLocalDate,
  type DesiredNotification,
  type EventSpec,
  type Repository,
  type StudyTrack,
} from '@kavanu/core';
import { saveFile } from './download';

function save(text: string, name: string): void {
  saveFile(text, name, 'text/calendar;charset=utf-8');
}

/** Some browsers discard a file name made only of non-Latin letters, so keep the name ASCII. */
function fileName(title: string): string {
  const slug = title.replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '').toLowerCase();
  return `az-kavanu${slug ? `-${slug}` : ''}.ics`;
}

/** Download the track's upcoming reminders as a calendar file (works with the app closed). */
export function downloadCalendarFile(repo: Repository, track: StudyTrack, locale: string, appName: string): void {
  const plan = planReminders([track], repo.context, new Date(), { windowDays: 60, locale });
  save(buildIcs(plan, `${appName}: ${track.title}`), fileName(track.title || 'reminders'));
}

/**
 * One event per study day for the next 60 days, each with that day's material and link: at each
 * of `starts`, and only on `days` of the week when any are given.
 */
export function downloadDailyEvents(
  repo: Repository,
  track: StudyTrack,
  opts: {
    locale: string;
    appName: string;
    starts: readonly string[];
    days: readonly number[];
    durationMin: number;
    alarmMinutes: number | null;
    from: string;
    link: (date: string) => string | null;
  },
): number {
  const items: DesiredNotification[] = [];
  const now = Date.now();
  for (let i = 0; i < 60; i++) {
    const date = addDays(opts.from, i);
    const s = repo.session(track, date);
    if (!s || s.optional) continue;
    if (opts.days.length > 0 && !opts.days.includes(toLocalDate(date).getDay())) continue;
    for (const start of opts.starts) {
      const [h, m] = start.split(':').map(Number);
      const fireAt = toLocalDate(date, h, m).getTime();
      if (fireAt <= now) continue;
      items.push({
        id: `${track.id}|${date}|${start}|cal`,
        fireAt,
        title: track.title,
        body: (opts.locale === 'he' && s.labelHe) || s.label,
        url: opts.link(date),
        trackId: track.id,
        date,
      });
    }
  }
  save(buildIcs(items, `${opts.appName}: ${track.title}`, now, { durationMin: opts.durationMin, alarmMinutes: opts.alarmMinutes }), fileName(track.title));
  return items.length;
}

/** One calendar file with these events: one per time of day chosen. */
export function downloadEvents(specs: readonly EventSpec[]): void {
  const first = specs[0];
  if (!first) return;
  save(eventsIcs(specs), fileName(first.title));
}

export const todayISO = (): string => toISODate(new Date());
