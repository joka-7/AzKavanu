import { addDays, type ISODate } from './dates';
import type { Schedule } from './model';
import { occurrence } from './schedule';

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

/** The first day the track can have been missed: its start date, or else the first day marked done. */
function trackingSince(schedule: Schedule, doneDates: readonly ISODate[], today: ISODate): ISODate {
  const firstDone = doneDates.reduce<ISODate | undefined>((first, date) => (first === undefined || date < first ? date : first), undefined);
  const start = schedule.kind === 'fixedCycle' ? undefined : schedule.startDate;
  return [firstDone, start].filter((d): d is ISODate => d !== undefined).sort()[0] ?? today;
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
  { weeks = 53, catchUpDays = 14, hasSession = () => true }: { weeks?: number; catchUpDays?: number; hasSession?: (date: ISODate) => boolean } = {},
): TrackProgress {
  const done = new Set(doneDates);
  const since = trackingSince(schedule, doneDates, today);
  const stateOf = (date: ISODate): DayState => {
    if (done.has(date)) return 'done';
    if (date < since || occurrence(schedule, date) !== 'fixed' || !hasSession(date)) return 'off';
    return date === today ? 'due' : 'missed';
  };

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
