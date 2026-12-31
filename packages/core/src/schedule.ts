import { DailyLearning, HDate, HebrewCalendar, ParshaEvent } from '@hebcal/core';
import { DafPage, MishnaYomiEvent } from '@hebcal/learning';
import { amudRef, mishnahDayRef, parashaRef, studyRef, talmudRef, tanakhRef, type AppRef } from './apps';
import { getCurriculum } from './curricula';
import { addDays, dayOfWeek, diffDays, parseISODate, toLocalDate, type ISODate } from './dates';
import type { FixedCycle, PartRun, Recurrence, Schedule, SequentialSchedule, StudyTrack, TalmudReviewsSchedule } from './model';
import { reviewDayOn, type ReviewVolume } from './talmudReviews';

/** One thing to go over on a day that has several, in the order they are studied. */
export interface SessionPart {
  /** `previous`: the last weekday's dapim. `new` and `again`: the new daf and its review. `review`: a review day's own. `week`: the week's. */
  readonly role: 'previous' | 'new' | 'again' | 'review' | 'week';
  /** How many dapim it is. */
  readonly count: number;
  /** The place without the tractate where that is the session's own, e.g. "50". */
  readonly label: string;
  readonly labelHe: string;
}

export interface Session {
  trackId: string;
  date: ISODate;
  /** 1-based ordinal of this session within the track (absent for fixed cycles). */
  sessionIndex?: number;
  /** Human-readable description of the day's material, e.g. "Berachot 5" or "Chapter 3–4". */
  label: string;
  labelHe?: string;
  firstUnit?: number;
  lastUnit?: number;
  /** Link supplied by the curriculum itself, if any. */
  builtinUrl?: string | undefined;
  /** A Hebrew-language page for the same material, where it differs from the localised main link. */
  builtinUrlHe?: string;
  /** A link the user attached to this day; takes priority over the built-in link. */
  customUrl?: string | undefined;
  /** Where this day's page is in the user's own Talmud and Tanakh apps, when it has one. */
  appRef?: AppRef | undefined;
  /** True for flexible tracks: the day is available for a session, not assigned one. */
  optional: boolean;
  /** What the day is made of, on a track with built-in reviews. */
  parts?: readonly SessionPart[];
  /** On such a track: the day only goes over what was learned, after a block's last new daf. */
  reviewing?: boolean;
  /** On such a track, on Friday and Shabbat: whether the two days go over the same dapim or share the week's between them. */
  weekend?: 'same' | 'split' | 'newOnBoth';
}

/** What the schedule engine needs to know beyond the track definition. */
export interface ScheduleContext {
  /** Dates this track was completed, ascending. Needed for flexible and completion-paced tracks. */
  doneDates?: readonly ISODate[];
  /** Follow the Israeli Torah-reading calendar for the weekly parasha. */
  israel?: boolean;
}

const DAILY: Recurrence = { type: 'daily' };

/** One plan a sequential track follows or followed: `until` is the day it was replaced, absent on the plan in force. */
export type Walk = Omit<SequentialSchedule, 'kind' | 'earlier'> & { until?: ISODate };

function walksOf(s: SequentialSchedule): readonly Walk[] {
  return [...(s.earlier ?? []), s];
}

/** Which of a track's plans a date falls under; -1 before the first and while paused between two. */
function walkIndexOn(walks: readonly Walk[], date: ISODate): number {
  return walks.findIndex((w) => date >= w.startDate && (w.until === undefined || date < w.until));
}

/** The plan a sequential track follows on a date, or null when it has none that day. */
export function walkOn(s: SequentialSchedule, date: ISODate): Walk | null {
  const walks = walksOf(s);
  return walks[walkIndexOn(walks, date)] ?? null;
}

/** The day a track began, before any change of its plan; undefined for a fixed cycle, which has no start of its own. */
export function firstDay(s: Schedule): ISODate | undefined {
  return s.kind === 'fixedCycle' ? undefined : s.kind === 'sequential' ? (s.earlier?.[0]?.startDate ?? s.startDate) : s.startDate;
}

/** The latest recurrence of a schedule: how often it repeats from now on. */
export function recurrenceOf(s: Schedule): Recurrence {
  switch (s.kind) {
    case 'fixedCycle':
      return s.recurrence ?? DAILY;
    case 'talmudReviews':
      return DAILY;
    case 'sequential':
    case 'freeform':
      return s.recurrence;
  }
}

function matches(rec: Recurrence, date: ISODate): boolean {
  switch (rec.type) {
    case 'daily':
    case 'flexible':
      return true;
    case 'weekly':
      return rec.daysOfWeek.includes(dayOfWeek(date));
    case 'monthly':
      return rec.daysOfMonth.includes(
        rec.calendar === 'hebrew' ? new HDate(toLocalDate(date)).getDate() : parseISODate(date).d,
      );
  }
}

function recurrenceOn(schedule: Schedule, date: ISODate): Recurrence | null {
  if (schedule.kind === 'sequential') return walkOn(schedule, date)?.recurrence ?? null;
  return schedule.kind !== 'fixedCycle' && date < schedule.startDate ? null : recurrenceOf(schedule);
}

/**
 * Whether a track has a session on a date, independent of progress:
 * `fixed` = assigned to that day, `optional` = flexible track, any day counts.
 */
export function occurrence(schedule: Schedule, date: ISODate): 'fixed' | 'optional' | null {
  const rec = recurrenceOn(schedule, date);
  if (!rec) return null;
  if (rec.type === 'flexible') return 'optional';
  return matches(rec, date) ? 'fixed' : null;
}

function daysInMonth(y: number, m: number): number {
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

/**
 * How many units to take per session to get through `units` by `finishBy` (inclusive), or null when no
 * session falls in that span. A flexible recurrence counts its target number of sessions, rounded down.
 */
export function unitsPerSessionToFinish(units: number, rec: Recurrence, start: ISODate, finishBy: ISODate): number | null {
  if (finishBy < start) return null;
  const span = diffDays(finishBy, start) + 1;
  const sessions =
    rec.type === 'flexible' ? Math.floor((rec.times * span) / (rec.per === 'week' ? 7 : 30)) : occurrencesThrough(rec, start, finishBy);
  return sessions < 1 ? null : Math.ceil(units / sessions);
}

/** Number of occurrences from `start` through `date`, inclusive. Assumes `date >= start`. */
function occurrencesThrough(rec: Recurrence, start: ISODate, date: ISODate): number {
  const span = diffDays(date, start) + 1;
  if (rec.type === 'daily' || rec.type === 'flexible') return span;
  if (rec.type === 'weekly') {
    const days = new Set(rec.daysOfWeek);
    let count = Math.floor(span / 7) * days.size;
    const startDow = dayOfWeek(start);
    for (let i = 0; i < span % 7; i++) if (days.has((startDow + i) % 7)) count++;
    return count;
  }
  if (rec.calendar === 'hebrew') {
    // Walk Hebrew months from the start; each contributes its chosen days that fall in range.
    const first = new HDate(toLocalDate(start)).abs();
    const last = new HDate(toLocalDate(date)).abs();
    let count = 0;
    let month = new HDate(first);
    month = new HDate(1, month.getMonth(), month.getFullYear());
    while (month.abs() <= last) {
      const length = month.daysInMonth();
      for (const d of rec.daysOfMonth) {
        const abs = month.abs() + d - 1;
        if (d <= length && abs >= first && abs <= last) count++;
      }
      month = new HDate(month.abs() + length);
    }
    return count;
  }
  const a = parseISODate(start);
  const b = parseISODate(date);
  let count = 0;
  for (let y = a.y, m = a.m; y < b.y || (y === b.y && m <= b.m); m === 12 ? (y++, (m = 1)) : m++) {
    const from = y === a.y && m === a.m ? a.d : 1;
    const to = y === b.y && m === b.m ? b.d : daysInMonth(y, m);
    for (const d of rec.daysOfMonth) if (d >= from && d <= to) count++;
  }
  return count;
}

/** Index of the first element >= value in a sorted array. */
function lowerBound(sorted: readonly string[], value: string): number {
  let lo = 0;
  let hi = sorted.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if ((sorted[mid] ?? Infinity) < value) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

export function isDoneOn(doneDates: readonly ISODate[] | undefined, date: ISODate): boolean {
  if (!doneDates) return false;
  return doneDates[lowerBound(doneDates, date)] === date;
}

/** Whether a plan moves on by the days marked done, as flexible plans always do, or by the calendar. */
function byCompletion(w: Walk): boolean {
  return w.recurrence.type === 'flexible' || w.advance === 'completion';
}

/** How many sessions of a plan come before `date`. A plan the track started with counts every day done, however early. */
function sessionsBefore(w: Walk, date: ISODate, doneDates: readonly ISODate[]): number {
  if (byCompletion(w)) return doneBefore(w, date, doneDates);
  return date <= w.startDate ? 0 : occurrencesThrough(w.recurrence, w.startDate, addDays(date, -1));
}
function doneBefore(w: Walk, date: ISODate, doneDates: readonly ISODate[]): number {
  const since = w.continues === undefined ? 0 : lowerBound(doneDates, w.startDate);
  return Math.max(0, lowerBound(doneDates, date) - since);
}

/** The unit a plan starts from. One that goes on from the plan before follows it, so marking an old day done still moves the track. */
function firstUnitOf(walks: readonly Walk[], index: number, doneDates: readonly ISODate[]): number {
  const w = walks[index];
  if (!w) return 1;
  const previous = w.continues ? walks[index - 1] : undefined;
  if (previous?.until === undefined) return w.startUnit;
  return unitBefore(walks, index - 1, previous.until, doneDates);
}

/** The unit plan `index` has got to when `date` comes, counting what was studied before that day. */
function unitBefore(walks: readonly Walk[], index: number, date: ISODate, doneDates: readonly ISODate[]): number {
  const w = walks[index];
  if (!w) return 1;
  const next = firstUnitOf(walks, index, doneDates) + sessionsBefore(w, date, doneDates) * w.unitsPerSession;
  return Math.min(next, lastUnitOf(w) + 1);
}

function lastUnitOf(w: Walk): number {
  return Math.min(w.totalUnits ?? Infinity, getCurriculum(w.curriculum)?.units.length ?? Infinity);
}

/** The unit a sequential track is up to on `date`: the first one of that day's session, or one past the end once it is finished. */
export function unitOn(s: SequentialSchedule, date: ISODate, doneDates: readonly ISODate[] = []): number {
  const walks = walksOf(s);
  const at = walkIndexOn(walks, date);
  // Before the start it is up to its first unit, and while paused to the one it will go on from.
  const next = at >= 0 ? at : walks.findIndex((w) => w.startDate > date);
  return at >= 0 ? unitBefore(walks, at, date, doneDates) : firstUnitOf(walks, next, doneDates);
}

/**
 * The last unit studied so far. Each day done counts the units its own plan gave it, so a new pace changes only
 * the days after it. Zero while no day is done.
 */
export function learnedThrough(s: SequentialSchedule, doneDates: readonly ISODate[]): number {
  if (doneDates.length === 0) return 0;
  return walksOf(s).reduce((through, w) => {
    const from = w.continues ? through : w.startUnit - 1;
    return Math.min(from + doneBefore(w, w.until ?? '9999-12-31', doneDates) * w.unitsPerSession, lastUnitOf(w));
  }, 0);
}

/** First and last date of the week (Sunday–Saturday) or calendar month containing `date`. */
export function periodBounds(per: 'week' | 'month', date: ISODate): [ISODate, ISODate] {
  if (per === 'week') {
    const start = addDays(date, -dayOfWeek(date));
    return [start, addDays(start, 6)];
  }
  const { y, m } = parseISODate(date);
  const prefix = `${y}-${String(m).padStart(2, '0')}-`;
  return [`${prefix}01`, `${prefix}${String(daysInMonth(y, m)).padStart(2, '0')}`];
}

/** For a flexible track: sessions completed in the period containing `date`, against the target. */
export function periodProgress(
  schedule: Schedule,
  date: ISODate,
  doneDates: readonly ISODate[] = [],
): { done: number; target: number; per: 'week' | 'month' } | null {
  const rec = recurrenceOf(schedule);
  if (rec.type !== 'flexible') return null;
  const [from, to] = periodBounds(rec.per, date);
  const done = lowerBound(doneDates, addDays(to, 1)) - lowerBound(doneDates, from);
  return { done, target: rec.times, per: rec.per };
}

/** Prefixes the calendar library adds that merely repeat the track's own title. */
const STRIP_PREFIX: ReadonlySet<FixedCycle> = new Set(['dafYomi', 'dirshuAmudYomi', 'dirshuDafHalacha', 'tanyaYomi']);

function stripPrefix(cycle: FixedCycle, text: string): string {
  return STRIP_PREFIX.has(cycle) ? text.replace(/^[^:]{1,40}:\s*/, '') : text;
}

/** The calendar library leaves a few Hebrew renderings partly in English; finish the job. */
function polishHebrew(cycle: FixedCycle, text: string): string {
  switch (cycle) {
    case 'kitzurShulchanAruch':
      return text.replace(/^Kitzur Shulchan Aru[ck]h\s*/, '');
    case 'shemiratHaLashon':
      return text
        .replace(/^Book II\b/, 'חלק ב')
        .replace(/^Book I\b/, 'חלק א')
        .replace(/Footnote_in_/g, 'הערה בסעיף ')
        .replace(/Footnote/g, 'הערה');
    case 'seferHaMitzvot':
      return text
        .replace(/^Day (\d+)/, 'יום $1')
        .replace(/Maimonides.? Introduction to Sefer Hamitzvot/g, 'הקדמת הרמב״ם לספר המצוות')
        .replace(/Positive Commandments?/g, 'מצוות עשה')
        .replace(/Negative Commandments?/g, 'מצוות לא תעשה')
        .replace(/Principles?/g, 'שורש')
        .replace(/Nusach HaTefila/g, 'נוסח התפילה')
        .replace(/Order of Prayer/g, 'סדר התפילה')
        .replace(/Text of the Haggadah/g, 'נוסח ההגדה')
        .replace(/Laws of Megillah and Chanukah Chapters/g, 'הלכות מגילה וחנוכה, פרקים')
        .replace(/Note About Varying Customs/g, 'הערה על חילופי מנהגים');
    default:
      return text;
  }
}

/** Hebrew tractate name for a Talmud page, in the spelling the Talmud app uses. */
function hebrewTractate(english: string, daf: number): string {
  const he = new DafPage(english, daf).render('he').replace(/[\u0591-\u05C7]/g, ''); // the library adds vowel marks to a few names
  const cut = he.lastIndexOf(' דף ');
  return cut > 0 ? he.slice(0, cut) : he;
}

/* eslint-disable @typescript-eslint/no-explicit-any */
function appRefFor(cycle: FixedCycle, ev: any, date: ISODate): AppRef | null {
  try {
    switch (cycle) {
      case 'dafYomi':
      case 'dafWeekly':
        return talmudRef(hebrewTractate(ev.daf.name, ev.daf.blatt), ev.daf.blatt, 'a');
      case 'dirshuAmudYomi':
        return amudRef(hebrewTractate(ev.amud.name, ev.amud.amud), ev.amud.amud, ev.amud.side === 'b' ? 'b' : 'a');
      case 'mishnaYomi': {
        // A day can cross into the next tractate, so the tractate is the first mishna's: "נגעים 4:3-3".
        const first = ev.mishnaYomi[0];
        const last = ev.mishnaYomi[ev.mishnaYomi.length - 1];
        const he: string = new MishnaYomiEvent(ev.date, [first, first]).render('he');
        return mishnahDayRef(he.slice(0, he.lastIndexOf(' ')), first.v, last.v, first.k === last.k);
      }
      case 'nachYomi':
        return tanakhRef(ev.k, parseInt(ev.v, 10));
      case '929':
        return tanakhRef(ev.reading.book, ev.reading.bookChap);
      case 'tanakhYomi': {
        const m = /^(.*?) (\d+):/.exec(ev.daf.verses);
        return m?.[1] ? tanakhRef(m[1], Number(m[2])) : null;
      }
      case 'psalms':
        return tanakhRef('Psalms', Array.isArray(ev.reading) ? parseInt(String(ev.reading[0]), 10) : NaN);
      default:
        return studyRef(cycle, date);
    }
  } catch {
    return null;
  }
}
/* eslint-enable @typescript-eslint/no-explicit-any */

function fixedCycleMaterial(cycle: FixedCycle, date: ISODate, israel: boolean): Pick<Session, 'label' | 'labelHe' | 'builtinUrl' | 'builtinUrlHe' | 'appRef'> | null {
  const hd = new HDate(toLocalDate(date));
  try {
    if (cycle === 'parasha') {
      // The parasha read on the Shabbat on or after this date.
      const result = HebrewCalendar.getSedra(hd.getFullYear(), israel).lookup(hd);
      const parsha = result.parsha?.[0];
      if (result.chag || !parsha) return null;
      const ev = new ParshaEvent(result);
      return {
        label: ev.render('en'),
        labelHe: ev.render('he'),
        builtinUrl: ev.url(),
        // Sefaria resolves a parasha name to its Torah reading and has a Hebrew edition.
        builtinUrlHe: `https://www.sefaria.org.il/Parashat_${encodeURIComponent(parsha.replace(/ /g, '_'))}?lang=he`,
        appRef: parashaRef(parsha) ?? undefined,
      };
    }
    const ev = DailyLearning.lookup(cycle, hd, israel);
    if (!ev) return null;
    return {
      label: stripPrefix(cycle, ev.render('en')),
      labelHe: polishHebrew(cycle, stripPrefix(cycle, ev.render('he'))),
      builtinUrl: ev.url() ?? undefined,
      appRef: appRefFor(cycle, ev, date) ?? undefined,
    };
  } catch {
    return null; // Date outside the cycle's defined range.
  }
}

function range(a: string, b: string): string {
  return a === b ? a : `${a}–${b}`;
}

interface UnitNames {
  readonly label: string;
  readonly labelHe: string;
}

/** Names runs of dapim, counted from the start of their volume. With `within`, that tractate's own name is left out. */
function dapimNames(volume: ReviewVolume, runs: readonly PartRun[], within?: string): UnitNames {
  const units = getCurriculum('talmud')?.units ?? [];
  let section = within;
  const names = runs.flatMap((run) => {
    const a = units[volume.start + run.from - 2];
    const b = units[volume.start + run.to - 2];
    if (!a || !b) return [];
    if (a.section !== b.section) {
      section = b.section;
      return [{ label: `${a.section} ${a.ref} – ${b.section} ${b.ref}`, labelHe: `${a.sectionHe} ${a.refHe} – ${b.sectionHe} ${b.refHe}` }];
    }
    const known = a.section === section;
    section = a.section;
    return [{ label: `${known ? '' : `${a.section} `}${range(a.ref, b.ref)}`, labelHe: `${known ? '' : `${a.sectionHe} `}${range(a.refHe, b.refHe)}` }];
  });
  return { label: names.map((n) => n.label).join(', '), labelHe: names.map((n) => n.labelHe).join(', ') };
}

function reviewsSession(s: TalmudReviewsSchedule, date: ISODate): Omit<Session, 'trackId' | 'date' | 'optional'> | null {
  const placed = reviewDayOn(s, date);
  if (!placed) return null;
  const { volume, day, previousVolume = volume } = placed;
  const [first] = day.dapim;
  const a = first && getCurriculum('talmud')?.units[volume.start + first.from - 2];
  if (!first || !a) return null;
  const b = getCurriculum('talmud')?.units[volume.start + first.to - 2];
  const count = (runs: readonly PartRun[]): number => runs.reduce((n, r) => n + r.to - r.from + 1, 0);
  const own = { count: count(day.dapim), ...dapimNames(volume, day.dapim, a.section) };
  return {
    sessionIndex: diffDays(date, s.startDate) + 1,
    firstUnit: volume.start + first.from - 1,
    lastUnit: volume.start + first.to - 1,
    ...dapimNames(volume, day.dapim),
    builtinUrl: a.url || undefined,
    appRef: talmudRef(a.sectionHe, Number(a.ref), 'a', b?.section === a.section ? Number(b.ref) : undefined) ?? undefined,
    parts: [
      ...(day.previous ? [{ role: 'previous' as const, count: count([day.previous]), ...dapimNames(previousVolume, [day.previous], a.section) }] : []),
      { role: day.role, ...own },
      ...(day.role === 'new' ? [{ role: 'again' as const, ...own }] : []),
    ],
    reviewing: day.reviewing && day.role !== 'new',
    ...(day.weekend ? { weekend: day.weekend } : {}),
  };
}

/** The session a track offers on a date, or null if none. Pure and deterministic given the context. */
export function sessionOn(track: StudyTrack, date: ISODate, ctx: ScheduleContext = {}): Session | null {
  const s = track.schedule;
  const kind = occurrence(s, date);
  if (!kind) return null;
  const optional = kind === 'optional';
  const base = { trackId: track.id, date, optional };

  if (s.kind === 'fixedCycle') {
    const material = fixedCycleMaterial(s.cycle, date, ctx.israel ?? true);
    return material ? { ...base, ...material } : null;
  }

  if (s.kind === 'talmudReviews') {
    const material = reviewsSession(s, date);
    return material ? { ...base, ...material } : null;
  }

  const doneDates = ctx.doneDates ?? [];
  if (s.kind === 'freeform') {
    const sessionIndex = optional ? lowerBound(doneDates, date) + 1 : occurrencesThrough(s.recurrence, s.startDate, date);
    return { ...base, sessionIndex, label: `#${sessionIndex}` };
  }

  const walks = walksOf(s);
  const at = walkIndexOn(walks, date);
  const w = walks[at];
  if (!w) return null;
  // The ordinal counts the sessions of the track's earlier plans too.
  const sessionIndex = walks.slice(0, at).reduce((n, past) => n + sessionsBefore(past, past.until ?? date, doneDates), 0) + sessionsBefore(w, date, doneDates) + 1;
  const curriculum = getCurriculum(w.curriculum);
  const end = lastUnitOf(w);
  const firstUnit = unitBefore(walks, at, date, doneDates);
  if (firstUnit > end) return null;
  const lastUnit = Math.min(firstUnit + w.unitsPerSession - 1, end);

  const a = curriculum?.units[firstUnit - 1];
  const b = curriculum?.units[lastUnit - 1];
  if (a && b) {
    const same = a.section === b.section;
    return {
      ...base,
      sessionIndex,
      firstUnit,
      lastUnit,
      label: same ? `${a.section} ${range(a.ref, b.ref)}` : `${a.section} ${a.ref} – ${b.section} ${b.ref}`,
      labelHe: same ? `${a.sectionHe} ${range(a.refHe, b.refHe)}` : `${a.sectionHe} ${a.refHe} – ${b.sectionHe} ${b.refHe}`,
      builtinUrl: a.url || undefined,
      appRef:
        (w.curriculum === 'talmud'
          ? talmudRef(a.sectionHe, Number(a.ref), 'a', same ? Number(b.ref) : undefined)
          : w.curriculum === 'mishnah'
            ? mishnahDayRef(a.sectionHe, a.ref, b.ref, same) // a.ref is "chapter:mishna"
            : null) ?? undefined,
    };
  }

  const first = track.steps?.[firstUnit - 1]?.title;
  if (first !== undefined) {
    const last = track.steps?.[lastUnit - 1]?.title;
    return { ...base, sessionIndex, firstUnit, lastUnit, label: last === undefined || last === first ? first : `${first} – ${last}` };
  }
  const numbers = range(String(firstUnit), String(lastUnit));
  return { ...base, sessionIndex, firstUnit, lastUnit, label: w.unitLabel ? `${w.unitLabel} ${numbers}` : numbers };
}
