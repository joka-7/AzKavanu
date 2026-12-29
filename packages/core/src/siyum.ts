import { getCurriculum } from './curricula';
import type { ISODate } from './dates';
import type { PartRun, Schedule, Siyum, SiyumText, Take } from './model';
import { learnedThrough } from './schedule';

/** The smallest share of a text a person can take: a chapter, or a daf in the Bavli. Numbered from 1 through the whole text. */
export interface SiyumPart {
  readonly number: number;
  readonly ref: string;
  readonly refHe: string;
  /** The curriculum's units (mishnayot, dapim, chapters) in it, numbered as the track that studies them numbers them. */
  readonly firstUnit: number;
  readonly lastUnit: number;
}

/** A tractate or book, and the parts it is made of. */
export interface SiyumSection extends PartRun {
  readonly name: string;
  readonly nameHe: string;
  readonly parts: readonly SiyumPart[];
}

const sectionsCache = new Map<SiyumText, readonly SiyumSection[]>();

/** The text by tractate or book. The Mishnah is walked by single mishnayot, so there a part gathers a chapter's. */
export function siyumSections(text: SiyumText): readonly SiyumSection[] {
  const known = sectionsCache.get(text);
  if (known) return known;
  const curriculum = getCurriculum(text);
  if (!curriculum) throw new Error(`No list of parts for ${text}`);
  let number = 0;
  const sections = curriculum.sections.map((s): SiyumSection => {
    const parts: SiyumPart[] = [];
    for (let unit = s.start; unit < s.start + s.count; unit++) {
      const u = curriculum.units[unit - 1];
      if (!u) throw new Error(`${text} has no unit ${unit}`);
      const ref = u.ref.split(':')[0] ?? u.ref;
      const last = parts[parts.length - 1];
      if (last?.ref === ref) parts[parts.length - 1] = { ...last, lastUnit: unit };
      else parts.push({ number: ++number, ref, refHe: u.refHe.split(',')[0] ?? u.refHe, firstUnit: unit, lastUnit: unit });
    }
    return { name: s.name, nameHe: s.nameHe, from: number - parts.length + 1, to: number, parts };
  });
  sectionsCache.set(text, sections);
  return sections;
}

const partsCache = new Map<SiyumText, readonly SiyumPart[]>();
function partsOf(text: SiyumText): readonly SiyumPart[] {
  const parts = partsCache.get(text) ?? siyumSections(text).flatMap((s) => s.parts);
  partsCache.set(text, parts);
  return parts;
}

/** Per order of the Mishnah, the first tractate each text has in it, as that text's list spells it; null where it has none. */
const ORDER_STARTS = {
  mishnah: ['Berakhot', 'Shabbat', 'Yevamot', 'Bava Kamma', 'Zevachim', 'Kelim'],
  talmud: ['Berachot', 'Shabbat', 'Yevamot', 'Baba Kamma', 'Zevachim', 'Niddah'],
  yerushalmi: ['Berakhot', 'Shabbat', 'Yevamot', 'Bava Kamma', null, 'Niddah'],
} as const satisfies Partial<Record<SiyumText, readonly (string | null)[]>>;

/** A run of a text's sections (indexes into `siyumSections`, `to` inclusive) that make up one of the six orders, numbered from 0. */
export interface SiyumOrder extends PartRun {
  readonly order: number;
}

/** The orders a text's tractates fall into; none for a text that is not divided by them. */
export function siyumOrders(text: SiyumText): readonly SiyumOrder[] {
  if (text !== 'mishnah' && text !== 'talmud' && text !== 'yerushalmi') return [];
  const names = siyumSections(text).map((s) => s.name);
  const starts = ORDER_STARTS[text].flatMap((name, order) => {
    if (name === null) return [];
    const from = names.indexOf(name);
    if (from < 0) throw new Error(`The ${text} list has no ${name}`);
    return [{ order, from }];
  });
  return starts.map(({ order, from }, i) => ({ order, from, to: (starts[i + 1]?.from ?? names.length) - 1 }));
}

export function partsIn(runs: readonly PartRun[]): number[] {
  return runs.flatMap((r) => Array.from({ length: r.to - r.from + 1 }, (_, i) => r.from + i));
}

/** Numbers gathered into as few runs as hold them. */
export function runsOf(numbers: readonly number[]): PartRun[] {
  const runs: PartRun[] = [];
  for (const n of [...new Set(numbers)].sort((a, b) => a - b)) {
    const last = runs[runs.length - 1];
    if (last && last.to === n - 1) runs[runs.length - 1] = { from: last.from, to: n };
    else runs.push({ from: n, to: n });
  }
  return runs;
}

/** The units a run of parts holds, or null when the text has no such parts. */
export function unitsOfRun(text: SiyumText, run: PartRun): { first: number; last: number; count: number } | null {
  const first = partsOf(text)[run.from - 1]?.firstUnit;
  const last = partsOf(text)[run.to - 1]?.lastUnit;
  return first === undefined || last === undefined ? null : { first, last, count: last - first + 1 };
}

/** How many parts of a taken run a track has got through: its sessions follow one another from the run's start, so they are the first ones. */
export function partsLearned(text: SiyumText, run: PartRun, schedule: Schedule, doneDates: readonly ISODate[]): number {
  if (schedule.kind !== 'sequential' || schedule.curriculum !== text) return 0;
  const through = learnedThrough(schedule, doneDates);
  return partsOf(text).slice(run.from - 1, run.to).filter((p) => p.lastUnit <= through).length;
}

/** A run taken by a member, or given out by the organizer (then without `key` and `at`). */
export interface Holding extends PartRun {
  readonly key?: string;
  readonly at?: string;
  /** How many of its parts, from the first, are learned. */
  readonly learned: number;
}

/**
 * Who holds each part. Two people can take a part before either sees the other's file, so the earlier
 * stamp holds it (then the lower place in the file), which every device works out alike. Of a run the
 * organizer freed, the parts already learned stay so, unless someone else has them by now.
 */
export function partHolders(siyum: Siyum, takes: readonly { key: string; takes: readonly Take[] }[]): ReadonlyMap<number, Holding> {
  const released = new Set(siyum.released);
  const taken = takes
    .flatMap((m) => m.takes.map((x) => ({ ...x, key: m.key })))
    .sort((a, b) => (a.at === b.at ? (a.key < b.key ? -1 : 1) : a.at < b.at ? -1 : 1));
  const holdings: Holding[] = [
    ...(siyum.given ?? []).map((g) => ({ from: g.from, to: g.to, learned: g.learned ? g.to - g.from + 1 : 0 })),
    ...taken.filter((x) => !released.has(x.at)),
    ...taken.filter((x) => released.has(x.at) && x.learned > 0).map((x) => ({ ...x, to: Math.min(x.to, x.from + x.learned - 1) })),
  ];
  const holders = new Map<number, Holding>();
  for (const h of holdings) for (const n of partsIn([h])) if (!holders.has(n)) holders.set(n, h);
  return holders;
}

export type PartState = 'free' | 'taken' | 'learned';

/** The parts of a shared siyum that its text really has, in order: the scope comes from a shared file. */
export function scopeParts(siyum: Siyum): number[] {
  const count = partsOf(siyum.curriculum).length;
  return partsIn(runsOf(partsIn(siyum.scope))).filter((n) => n <= count);
}

export function partState(holder: Holding | undefined, part: number): PartState {
  if (!holder) return 'free';
  return part - holder.from < holder.learned ? 'learned' : 'taken';
}

/** What the organizer gave out, with one run set to a new state. */
export function givenWith(given: Siyum['given'], run: PartRun, state: PartState): NonNullable<Siyum['given']> {
  const kept = (given ?? []).flatMap((g) => runsOf(partsIn([g]).filter((n) => n < run.from || n > run.to)).map((r) => ({ ...r, learned: g.learned })));
  return (state === 'free' ? kept : [...kept, { ...run, learned: state === 'learned' }]).sort((a, b) => a.from - b.from);
}

/** The plan that studies a taken run: every day, and a missed day is made up by the next. */
export function siyumSchedule(text: SiyumText, run: PartRun, unitsPerSession: number, startDate: ISODate): Schedule {
  const units = unitsOfRun(text, run);
  if (!units) throw new Error('That is not a part of this text');
  return { kind: 'sequential', startDate, curriculum: text, unitLabel: '', startUnit: units.first, unitsPerSession, totalUnits: units.last, recurrence: { type: 'daily' }, advance: 'completion' };
}
