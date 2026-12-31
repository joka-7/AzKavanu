import { getCurriculum } from './curricula';
import { addDays, type ISODate } from './dates';
import type { FixedCycle, StudyTrack, TalmudReviewsSchedule } from './model';
import { reviewDayOn } from './talmudReviews';
import { occurrence, sessionOn, walkOn, type ScheduleContext, type Session } from './schedule';

/** When the tractate or book a day belongs to is finished at the track's pace. */
export interface SectionFinish {
  readonly section: string;
  readonly sectionHe: string;
  readonly date: ISODate;
}

/** The cycles that go through whole tractates or books, a named one at a time ("Chullin 44"). */
const SECTIONED_CYCLES: ReadonlySet<FixedCycle> = new Set(['dafYomi', 'dirshuAmudYomi', 'yerushalmi-vilna', 'mishnaYomi', 'perekYomi', 'nachYomi']);
/** Longer than any tractate takes in those cycles (Bava Batra, an amud a day, takes 350 days). */
const LOOKAHEAD_DAYS = 800;

/** The words of a label before its page or chapter; the first word always belongs to the section ("Chullin 44" is in "Chullin"). */
function sectionBefore(label: string, isPlace: (word: string) => boolean): string {
  const words = label.split(' ');
  const place = words.findIndex((word, i) => i > 0 && isPlace(word));
  return place < 0 ? label : words.slice(0, place).join(' ');
}
const sectionOf = (label: string): string => sectionBefore(label, (word) => /^\d/.test(word));
/** The section in Hebrew. In a book of two parts the first numeral names the part: "שמואל א׳ ה׳" is in "שמואל א׳". */
function sectionHeOf({ label, labelHe }: Session): string {
  if (!labelHe) return sectionOf(label);
  let numeralsInName = /^II? /.test(label) ? 1 : 0;
  return sectionBefore(labelHe, (word) => word === 'דף' || word === 'פרק' || (/^(?:\d|[א-ת]{0,3}[׳״])/.test(word) && numeralsInName-- === 0));
}

/**
 * The day the section studied on `date` ends, if every session from then on is kept. Null when the track
 * has no sections, no session that day, or no fixed days to count on (so many times a week).
 */
export function sectionFinish(track: StudyTrack, date: ISODate, ctx: ScheduleContext = {}): SectionFinish | null {
  const session = sessionOn(track, date, ctx);
  if (!session || session.optional) return null;
  const s = track.schedule;
  if (s.kind === 'fixedCycle') return SECTIONED_CYCLES.has(s.cycle) ? cycleFinish(track, session, ctx) : null;
  if (s.kind === 'talmudReviews') return reviewsFinish(s, date);
  const plan = s.kind === 'sequential' ? walkOn(s, date) : null;
  if (!plan || session.firstUnit === undefined) return null;
  const { firstUnit } = session;
  const section = getCurriculum(plan.curriculum)?.sections.find((x) => firstUnit >= x.start && firstUnit < x.start + x.count);
  if (!section) return null;
  const end = Math.min(section.start + section.count - 1, plan.totalUnits ?? Infinity);
  let sessionsLeft = Math.floor((end - firstUnit) / plan.unitsPerSession);
  let last = date;
  for (let i = 1; sessionsLeft > 0; i++) {
    if (i > LOOKAHEAD_DAYS) return null;
    if (occurrence(s, addDays(date, i)) !== 'fixed') continue;
    last = addDays(date, i);
    sessionsLeft--;
  }
  return { section: section.name, sectionHe: section.nameHe, date: last };
}

function cycleFinish(track: StudyTrack, session: Session, ctx: ScheduleContext): SectionFinish | null {
  const section = sectionOf(session.label);
  let last = session.date;
  for (let i = 1; i <= LOOKAHEAD_DAYS; i++) {
    const date = addDays(session.date, i);
    const next = sessionOn(track, date, ctx);
    if (!next) continue;
    if (sectionOf(next.label) !== section) return { section, sectionHe: sectionHeOf(session), date: last };
    last = date;
  }
  return null;
}

/** The day the tractate being learned gets its last new daf; null in the days of review after that. */
function reviewsFinish(s: TalmudReviewsSchedule, date: ISODate): SectionFinish | null {
  const now = reviewDayOn(s, date);
  const unit = now && now.volume.start + now.day.learned - 1;
  const section = now?.volume.sections.find((x) => unit !== null && unit >= x.start && unit < x.start + x.count);
  if (!now || !section) return null;
  const last = section.start + section.count - now.volume.start;
  if (now.day.learned === last && now.day.role !== 'new') return null;
  for (let i = 0; i <= LOOKAHEAD_DAYS; i++) {
    const on = addDays(date, i);
    if ((reviewDayOn(s, on)?.day.learned ?? 0) >= last) return { section: section.name, sectionHe: section.nameHe, date: on };
  }
  return null;
}
