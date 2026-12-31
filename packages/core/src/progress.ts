import { HDate } from '@hebcal/core';
import { addDays, dayOfWeek, toLocalDate, type ISODate } from './dates';
import type { Schedule } from './model';
import { firstDay, occurrence } from './schedule';

/** `off`: the track expects nothing that day. `due`: expected today, still open. `missed`: expected and not done. */
export type DayState = 'done' | 'missed' | 'due' | 'off';

export interface TrackProgress {
  /** The last `weeks` weeks, oldest first, ending today. */
  readonly days: readonly { readonly date: ISODate; readonly state: DayState }[];
  /** Days in a row done, counting only days the track expects; today stays open until it is done. */
  readonly streak: number;
  readonly doneLast30: number;
  /** Expected days in the last `catchUpDays` days (not today) that were not done, oldest first. */
  readonly missed: readonly ISODate[];
}

const STREAK_LOOKBACK_DAYS = 400;

/**
 * The first day the track can have been missed: its start date, or else the first day marked done. A track taken
 * from a group began before the person did, so `adopted`, the day they took it, comes instead of its start.
 */
export function trackingSince(schedule: Schedule, doneDates: readonly ISODate[], today: ISODate, adopted?: ISODate): ISODate {
  const firstDone = doneDates.reduce<ISODate | undefined>((first, date) => (first === undefined || date < first ? date : first), undefined);
  const began = firstDay(schedule);
  const start = began !== undefined && adopted !== undefined && adopted > began ? adopted : began;
  return [firstDone, start].filter((d): d is ISODate => d !== undefined).sort()[0] ?? today;
}

interface ProgressOptions {
  readonly hasSession?: (date: ISODate) => boolean;
  readonly adopted?: ISODate | undefined;
}

/** What any one day was for a track. A day still ahead is `off`: nothing can be said of it yet. */
export function dayStates(schedule: Schedule, doneDates: readonly ISODate[], today: ISODate, { hasSession = () => true, adopted }: ProgressOptions = {}): (date: ISODate) => DayState {
  const done = new Set(doneDates);
  const since = trackingSince(schedule, doneDates, today, adopted);
  return (date) => {
    if (done.has(date)) return 'done';
    if (date > today || date < since || occurrence(schedule, date) !== 'fixed' || !hasSession(date)) return 'off';
    return date === today ? 'due' : 'missed';
  };
}

/**
 * How a track has gone, from its schedule and the days marked done. Pure: `today` is passed in.
 * Nothing counts as missed before the track was in use, and `hasSession` (default: every day has one)
 * lets the caller say that a day offers nothing to study, as after a finished curriculum.
 */
export function trackProgress(
  schedule: Schedule,
  doneDates: readonly ISODate[],
  today: ISODate,
  { weeks = 53, catchUpDays = 14, ...options }: ProgressOptions & { weeks?: number; catchUpDays?: number } = {},
): TrackProgress {
  const done = new Set(doneDates);
  const stateOf = dayStates(schedule, doneDates, today, options);

  const days = Array.from({ length: weeks * 7 }, (_, i) => {
    const date = addDays(today, i - (weeks * 7 - 1));
    return { date, state: stateOf(date) };
  });

  let doneLast30 = 0;
  for (let i = 0; i < 30; i++) if (done.has(addDays(today, -i))) doneLast30++;

  const missed: ISODate[] = [];
  for (let i = catchUpDays; i >= 1; i--) {
    const date = addDays(today, -i);
    if (stateOf(date) === 'missed') missed.push(date);
  }

  return { days, streak: streakOf(schedule, done, today), doneLast30, missed };
}

function streakOf(schedule: Schedule, done: ReadonlySet<ISODate>, today: ISODate): number {
  let streak = 0;
  for (let i = 0; i < STREAK_LOOKBACK_DAYS; i++) {
    const date = addDays(today, -i);
    if (done.has(date)) streak++;
    // A flexible track expects no particular day ('optional'), so it is the days in a row that count.
    else if (i > 0 && occurrence(schedule, date) !== null) break;
  }
  return streak;
}

/** A run of consecutive days that share a Hebrew month. */
export interface MonthBlock<D extends { readonly date: ISODate }> {
  readonly first: ISODate;
  readonly days: readonly D[];
}

/** Splits days (in date order) into runs by Hebrew month; the first and last run may be partial. */
export function groupByHebrewMonth<D extends { readonly date: ISODate }>(days: readonly D[]): MonthBlock<D>[] {
  const blocks: { first: ISODate; key: string; days: D[] }[] = [];
  for (const day of days) {
    const hd = new HDate(toLocalDate(day.date));
    const key = `${hd.getFullYear()}-${hd.getMonth()}`;
    const last = blocks.at(-1);
    if (last?.key === key) last.days.push(day);
    else blocks.push({ first: day.date, key, days: [day] });
  }
  return blocks.map(({ first, days: inMonth }) => ({ first, days: inMonth }));
}

export interface WeekGroup {
  /** The Sunday that starts the week. */
  readonly weekStart: ISODate;
  readonly dates: readonly ISODate[];
}

/** Groups ascending dates by Sunday-to-Saturday week, the newest week first. */
export function groupByWeek(dates: readonly ISODate[]): WeekGroup[] {
  const weeks = new Map<ISODate, ISODate[]>();
  for (const date of dates) {
    const weekStart = addDays(date, -dayOfWeek(date));
    weeks.set(weekStart, [...(weeks.get(weekStart) ?? []), date]);
  }
  return [...weeks].map(([weekStart, inWeek]) => ({ weekStart, dates: inWeek })).sort((a, b) => b.weekStart.localeCompare(a.weekStart));
}
