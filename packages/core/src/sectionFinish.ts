import { getCurriculum } from './curricula';
import { addDays, type ISODate } from './dates';
import type { FixedCycle, StudyTrack } from './model';
import { occurrence, sessionOn, type ScheduleContext, type Session } from './schedule';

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

/** The label without its place in the section: "Chullin 44" is in "Chullin". */
const sectionOf = (label: string): string => /^(.+?)\s+\d/.exec(label)?.[1] ?? label;
/** The Hebrew label's section: what comes before the page or chapter. */
const sectionHeOf = (label: string): string => label.replace(/\s+(?:דף|פרק)\s.*$/, '').replace(/\s+\d.*$/, '').replace(/\s+[א-ת]{0,3}[׳״][א-ת]?.*$/, '');

/**
 * The day the section studied on `date` ends, if every session from then on is kept. Null when the track
 * has no sections, no session that day, or no fixed days to count on (so many times a week).
 */
export function sectionFinish(track: StudyTrack, date: ISODate, ctx: ScheduleContext = {}): SectionFinish | null {
  const session = sessionOn(track, date, ctx);
  if (!session || session.optional) return null;
  const s = track.schedule;
  if (s.kind === 'fixedCycle') return SECTIONED_CYCLES.has(s.cycle) ? cycleFinish(track, session, ctx) : null;
  if (s.kind !== 'sequential' || session.firstUnit === undefined) return null;
  const { firstUnit } = session;
  const section = getCurriculum(s.curriculum)?.sections.find((x) => firstUnit >= x.start && firstUnit < x.start + x.count);
  if (!section) return null;
  const end = Math.min(section.start + section.count - 1, s.totalUnits ?? Infinity);
  let sessionsLeft = Math.floor((end - firstUnit) / s.unitsPerSession);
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
    if (sectionOf(next.label) !== section) return { section, sectionHe: sectionHeOf(session.labelHe ?? session.label), date: last };
    last = date;
  }
  return null;
}
