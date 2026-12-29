import { addDays, type ISODate } from './dates';
import { MAX_EARLIER_WALKS, type SequentialSchedule } from './model';
import { firstDay, isDoneOn, unitOn, type Walk } from './schedule';

/** The day a change of plan takes effect: today, or tomorrow once today's session is done. */
export function changesFrom(doneDates: readonly ISODate[], today: ISODate): ISODate {
  return isDoneOn(doneDates, today) ? addDays(today, 1) : today;
}

/** A plan as an edit form shows it: the start is the track's first day, and `startUnit` the unit it is up to now. */
export type PlanEdit = Omit<Walk, 'continues' | 'until'>;

/** What an edit form opens with. */
export function planToEdit(s: SequentialSchedule, doneDates: readonly ISODate[], today: ISODate): PlanEdit {
  const { kind: _kind, earlier: _earlier, continues: _continues, ...plan } = s;
  return { ...plan, startDate: firstDay(s) ?? s.startDate, startUnit: unitOn(s, changesFrom(doneDates, today), doneDates) };
}

/** Whether a session was studied, or passed by the calendar, under the plan in force before `from`. */
function hasBegun(s: SequentialSchedule, from: ISODate, doneDates: readonly ISODate[]): boolean {
  if (from <= s.startDate) return false;
  // The plan a track started with counts every day done, so its own first unit is where it stood with none.
  return unitOn(s, from, doneDates) !== unitOn(s, s.startDate, s.continues === undefined ? [] : doneDates);
}

const samePlan = (a: PlanEdit, b: PlanEdit): boolean =>
  a.startDate === b.startDate && a.startUnit === b.startUnit && sameWalk(a, b);
const sameWalk = (a: PlanEdit, b: PlanEdit): boolean =>
  a.curriculum === b.curriculum &&
  a.unitLabel === b.unitLabel &&
  a.unitsPerSession === b.unitsPerSession &&
  a.totalUnits === b.totalUnits &&
  a.advance === b.advance &&
  JSON.stringify(a.recurrence) === JSON.stringify(b.recurrence);

/**
 * A track's schedule after its plan was edited. What was studied so far keeps the days and units it had: a new
 * pace or recurrence goes on from the unit the track is up to, and a new place starts there. `opened` is the
 * plan as the form showed it (`planToEdit`), so that only what the person changed is changed.
 */
export function replan(current: SequentialSchedule, opened: PlanEdit, wanted: PlanEdit, doneDates: readonly ISODate[], today: ISODate): SequentialSchedule {
  if (samePlan(opened, wanted)) return current;
  const from = changesFrom(doneDates, today);
  const { kind: _kind, earlier = [], ...plan } = current;
  const moved = wanted.startUnit !== opened.startUnit || wanted.curriculum !== opened.curriculum;
  const restarted = wanted.startDate !== opened.startDate;

  if (!hasBegun(current, from, doneDates)) {
    const last = earlier[earlier.length - 1];
    if (!last) return { kind: 'sequential', ...wanted };
    const later = restarted && wanted.startDate > plan.startDate;
    return {
      kind: 'sequential',
      ...wanted,
      startDate: later ? wanted.startDate : plan.startDate,
      startUnit: moved ? wanted.startUnit : plan.startUnit,
      continues: moved ? false : (plan.continues ?? false),
      earlier: restarted && !later ? startingOn(earlier, wanted.startDate) : earlier,
    };
  }

  const paused = restarted && wanted.startDate > from;
  // A track that moves by the days done stands where it did, whatever its first day is said to be.
  if (restarted && !paused && !moved && plan.advance === 'completion' && sameWalk(opened, wanted)) {
    return earlier.length > 0 ? { ...current, earlier: startingOn(earlier, wanted.startDate) } : { ...current, startDate: wanted.startDate };
  }
  const past = [...earlier, { ...plan, until: from }];
  return {
    kind: 'sequential',
    ...wanted,
    startDate: paused ? wanted.startDate : from,
    startUnit: moved ? wanted.startUnit : unitOn(current, from, doneDates),
    continues: !moved,
    earlier: (restarted && !paused ? startingOn(past, wanted.startDate) : past).slice(-MAX_EARLIER_WALKS),
  };
}

type EarlierWalks = NonNullable<SequentialSchedule['earlier']>;

/** The earlier plans with the track's first day moved, though not past the day the first of them was replaced. */
function startingOn(earlier: EarlierWalks, date: ISODate): EarlierWalks {
  return earlier.map((w, i) => (i === 0 ? { ...w, startDate: date < w.until ? date : addDays(w.until, -1) } : w));
}

/**
 * My schedule after taking on a group's plan. A track that moves by the days I do keeps the unit I am up to and
 * takes the rest; one that moves by the calendar joins the group where the plan puts everyone, and what I
 * studied under the plan before stays as it was.
 */
export function adoptPlan(mine: SequentialSchedule, plan: SequentialSchedule, doneDates: readonly ISODate[], today: ISODate): SequentialSchedule {
  const next = { ...planInForce(plan), advance: mine.advance };
  if (mine.advance === 'completion' || next.recurrence.type === 'flexible') {
    const opened = planToEdit(mine, doneDates, today);
    const { kind: _kind, ...wanted } = next;
    const sameText = next.curriculum === mine.curriculum && next.unitLabel === mine.unitLabel;
    if (doneDates.length === 0) return next;
    return replan(mine, opened, { ...wanted, startDate: opened.startDate, startUnit: sameText ? opened.startUnit : next.startUnit }, doneDates, today);
  }
  const { kind: _kind, earlier = [], ...current } = mine;
  const kept = [...earlier, { ...current, until: next.startDate }].filter((w) => w.startDate < next.startDate).map((w) => (w.until > next.startDate ? { ...w, until: next.startDate } : w));
  return kept.length > 0 ? { ...next, continues: false, earlier: kept.slice(-MAX_EARLIER_WALKS) } : next;
}

/** The plan in force on its own, as a group shares it and as another person takes it on. */
export function planInForce(s: SequentialSchedule): SequentialSchedule {
  const { earlier: _earlier, continues: _continues, ...plan } = s;
  return plan;
}
