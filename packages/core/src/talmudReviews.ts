// The Talmud studied a daf on every weekday with its reviews built in. A block is 20 dapim over four weeks and a
// week of review. What is left at the end of a tractate joins the 20 before it, and their review starts the next weekday.
import { getCurriculum, type CurriculumSection } from './curricula';
import { addDays, diffDays, type ISODate } from './dates';
import type { PartRun, TalmudReviewsSchedule } from './model';

const BLOCK_DAPIM = 20;
const WEEKDAYS = 5;

/** The order many study together: Sanhedrin 2 was on this Sunday, so 31 December 2026 is Sanhedrin 51. */
export const SHARED_REVIEW_ORDER = { date: '2026-10-11', tractate: 'Sanhedrin' } as const;

/** One or more tractates studied as one: a tractate shorter than a block joins the one before it. */
export interface ReviewVolume {
  readonly sections: readonly CurriculumSection[];
  /** 1-based index in the Talmud curriculum of its first daf. */
  readonly start: number;
  readonly count: number;
}

/** What one day goes over, in dapim counted from the first one of its volume. */
export interface ReviewDay {
  /** `new`: a new daf, studied and gone over again. `review`: a weekday of review. `week`: Friday or Shabbat. */
  readonly role: 'new' | 'review' | 'week';
  readonly dapim: readonly PartRun[];
  /** The dapim of the weekday before, gone over first. */
  readonly previous?: PartRun;
  /** Whether the week has days of review, after the block's last new daf. */
  readonly reviewing: boolean;
  /** How many dapim of the volume are learned by the end of the day. */
  readonly learned: number;
  /**
   * On Friday and Shabbat: both go over the same dapim, each over a part of them, or, in the week the last new daf
   * is learned midway, both over the new ones and each over a part of the reviewed ones.
   */
  readonly weekend?: 'same' | 'split' | 'newOnBoth';
}

let volumes: readonly ReviewVolume[] | null = null;

/** The Talmud's volumes in order. */
export function reviewVolumes(): readonly ReviewVolume[] {
  volumes ??= (getCurriculum('talmud')?.sections ?? []).reduce<ReviewVolume[]>((out, section) => {
    const before = out.at(-1);
    if (!before || section.count >= BLOCK_DAPIM) return [...out, { sections: [section], start: section.start, count: section.count }];
    return [...out.slice(0, -1), { ...before, sections: [...before.sections, section], count: before.count + section.count }];
  }, []);
  return volumes;
}

/** Splits a run in whole dapim over `days`, as evenly as it goes, the larger parts first. */
function split({ from, to }: PartRun, days: number): PartRun[] {
  const count = to - from + 1;
  const small = Math.floor(count / days);
  const larger = count % days;
  return Array.from({ length: days }, (_, i) => {
    const start = from + i * small + Math.min(i, larger);
    return { from: start, to: start + small - (i < larger ? 0 : 1) };
  });
}

/** The first `count` dapim of some runs, and the rest. */
function cutRuns(runs: readonly PartRun[], count: number): [PartRun[], PartRun[]] {
  const head: PartRun[] = [];
  const tail: PartRun[] = [];
  let left = count;
  for (const run of runs) {
    const taken = Math.min(left, run.to - run.from + 1);
    if (taken > 0) head.push({ from: run.from, to: run.from + taken - 1 });
    if (run.from + taken <= run.to) tail.push({ from: run.from + taken, to: run.to });
    left -= taken;
  }
  return [head, tail];
}

/** Runs that touch, as one. */
function joined(runs: readonly PartRun[]): PartRun[] {
  return runs.reduce<PartRun[]>((out, run) => {
    const last = out.at(-1);
    return last?.to === run.from - 1 ? [...out.slice(0, -1), { from: last.from, to: run.to }] : [...out, run];
  }, []);
}

const size = (runs: readonly PartRun[]): number => runs.reduce((n, r) => n + r.to - r.from + 1, 0);

/**
 * How many weekdays the last block is reviewed over when `left` dapim joined it: the rest of the week in which it
 * ends and one more week, or two where one would take more than four dapim a day.
 */
function closingReviewDays(left: number): number {
  const restOfWeek = (WEEKDAYS - (left % WEEKDAYS)) % WEEKDAYS;
  const oneMoreWeek = restOfWeek + WEEKDAYS;
  return left <= 8 && BLOCK_DAPIM + left <= 4 * oneMoreWeek ? oneMoreWeek : oneMoreWeek + WEEKDAYS;
}

/** The days of a volume of `count` dapim, from a Sunday; whole weeks. */
function buildDays(count: number): ReviewDay[] {
  const left = count % BLOCK_DAPIM;
  const blocks = Math.max(1, Math.floor(count / BLOCK_DAPIM));
  const days: ReviewDay[] = [];
  let previous: PartRun | undefined;
  for (let b = 0; b < blocks; b++) {
    const closing = b === blocks - 1 && left > 0;
    const block = { from: b * BLOCK_DAPIM + 1, to: closing ? count : (b + 1) * BLOCK_DAPIM };
    const learning = split(block, block.to - block.from + 1);
    const weekdays = [...learning.map((run) => ({ role: 'new' as const, run })), ...split(block, closing ? closingReviewDays(left) : WEEKDAYS).map((run) => ({ role: 'review' as const, run }))];
    for (let i = 0; i < weekdays.length; i += WEEKDAYS) {
      const week = weekdays.slice(i, i + WEEKDAYS);
      const reviewing = week.some((d) => d.role === 'review');
      const learnedBy = (day: number): number => Math.min(block.from + i + day, block.to);
      week.forEach(({ role, run }, day) => {
        days.push({ role, dapim: [run], ...(previous ? { previous } : {}), reviewing, learned: learnedBy(day) });
        previous = run;
      });
      const runsOf = (role: 'new' | 'review'): PartRun[] => joined(week.filter((d) => d.role === role).map((d) => d.run));
      const fresh = runsOf('new');
      const reviewed = runsOf('review');
      const weekend = !reviewing ? 'same' : fresh.length > 0 ? 'newOnBoth' : 'split';
      for (const part of cutRuns(reviewed, Math.ceil(size(reviewed) / 2))) {
        days.push({ role: 'week', dapim: [...fresh, ...part], reviewing, learned: learnedBy(WEEKDAYS - 1), weekend });
      }
    }
  }
  return days;
}

const daysByCount = new Map<number, readonly ReviewDay[]>();
export function reviewDays(count: number): readonly ReviewDay[] {
  let days = daysByCount.get(count);
  if (!days) {
    days = buildDays(count);
    daysByCount.set(count, days);
  }
  return days;
}

/** A day of the order, and the volume it is in. */
export interface PlacedReviewDay {
  readonly volume: ReviewVolume;
  readonly day: ReviewDay;
  /** The volume the previous dapim are in, which on a volume's first day is the one before. */
  readonly previousVolume?: ReviewVolume;
}

/** What the order goes over on a date, or null before it starts; after Niddah it goes back to Berachot. */
export function reviewDayOn({ order }: Pick<TalmudReviewsSchedule, 'order'>, date: ISODate): PlacedReviewDay | null {
  const all = reviewVolumes();
  let at = all.findIndex((v) => v.sections.some((s) => s.name === order.tractate));
  let index = diffDays(date, order.date);
  if (at < 0 || index < 0) return null;
  let before: ReviewVolume | undefined;
  for (;;) {
    const volume = all[at];
    if (!volume) return null;
    const days = reviewDays(volume.count);
    const day = days[index];
    if (day) {
      if (index > 0 || !before) return { volume, day, previousVolume: volume };
      // Sunday goes over Thursday's dapim, also when a new tractate starts on it.
      const thursday = reviewDays(before.count).at(-3)?.dapim[0];
      return { volume, day: thursday ? { ...day, previous: thursday } : day, previousVolume: before };
    }
    index -= days.length;
    before = volume;
    at = (at + 1) % all.length;
  }
}

/** The Sunday the order starts on for someone who chose `date`: that day, or the first Sunday after it. */
export function sundayFrom(date: ISODate): ISODate {
  const day = new Date(`${date}T00:00:00Z`).getUTCDay();
  return day === 0 ? date : addDays(date, 7 - day);
}
