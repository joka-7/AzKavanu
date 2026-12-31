import { addDays, dayOfWeek, toISODate, toLocalDate } from './dates';
import { resolveLink } from './links';
import type { ReminderRule, StudyTrack } from './model';
import { isRestTime } from './restDays';
import { isDoneOn, periodProgress, sessionOn, type ScheduleContext } from './schedule';

export interface DesiredNotification {
  /** Stable across re-planning, so platform schedulers can diff. */
  id: string;
  fireAt: number;
  title: string;
  body: string;
  url: string | null;
}

/** A reminder of one study day of a track. */
export interface TrackNotification extends DesiredNotification {
  trackId: string;
  date: string;
}

export interface PlanOptions {
  windowDays?: number;
  locale?: string;
  /** Leave out what falls on Shabbat and holidays, by the calendar `contextFor` says the person keeps. */
  quietOnRestDays?: boolean;
}

/**
 * The rules that apply on a weekday (0 = Sunday). A rule limited to weekdays replaces the every-day rules on those
 * days, so "20:00 daily, but 14:00 on Fridays" fires once on a Friday, not twice.
 */
export function rulesOnWeekday(rules: readonly ReminderRule[], weekday: number): ReminderRule[] {
  const chosen = rules.filter((r) => r.days?.length && r.days.includes(weekday));
  return chosen.length > 0 ? chosen : rules.filter((r) => !r.days?.length);
}

/**
 * Materialise the concrete notifications wanted in the coming window.
 * Platform adapters reconcile this set against what the OS has scheduled.
 */
export function planReminders(
  tracks: Iterable<StudyTrack>,
  contextFor: (trackId: string) => ScheduleContext,
  now: Date,
  opts: PlanOptions = {},
): TrackNotification[] {
  const windowDays = opts.windowDays ?? 14;
  const he = opts.locale === 'he';
  const today = toISODate(now);
  const out: TrackNotification[] = [];

  for (const track of tracks) {
    if (track.deleted || track.archived || track.reminders.length === 0) continue;
    const ctx = contextFor(track.id);
    for (let i = 0; i < windowDays; i++) {
      const date = addDays(today, i);
      const session = sessionOn(track, date, ctx);
      if (!session) continue;
      // A flexible track stops nudging once the week's or month's target is met.
      const quota = periodProgress(track.schedule, date, ctx.doneDates);
      if (quota && quota.done >= quota.target) continue;
      const done = isDoneOn(ctx.doneDates, date);
      for (const rule of rulesOnWeekday(track.reminders, dayOfWeek(date))) {
        if (rule.onlyIfNotDone && done) continue;
        if (opts.quietOnRestDays && isRestTime(date, rule.time, ctx.israel ?? true)) continue;
        const [h, m] = rule.time.split(':').map(Number);
        const fireAt = toLocalDate(date, h, m).getTime();
        if (fireAt <= now.getTime()) continue;
        out.push({
          id: `${track.id}|${date}|${rule.id}`,
          fireAt,
          title: track.title,
          body: (he && session.labelHe) || session.label,
          url: resolveLink(track, session, opts.locale),
          trackId: track.id,
          date,
        });
      }
    }
  }
  return out.sort((a, b) => a.fireAt - b.fireAt);
}
