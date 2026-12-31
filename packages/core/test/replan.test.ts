import { describe, expect, it } from 'vitest';
import {
  MemoryStore,
  Repository,
  SchemaTooNewError,
  TRACK_EARLIER_SCHEMA_VERSION,
  TRACK_REVIEWS_SCHEMA_VERSION,
  addDays,
  adoptPlan,
  getCurriculum,
  learnedThrough,
  occurrence,
  parseDoc,
  planToEdit,
  replan,
  sectionFinish,
  sessionOn,
  trackProgress,
  unitOn,
  type PlanEdit,
  type SequentialSchedule,
  type StudyTrack,
} from '../src';

const START = '2026-12-01';
const bavaMetzia = getCurriculum('talmud')!.sections.find((s) => s.nameHe === 'בבא מציעא')!;
const plan = (extra: Partial<SequentialSchedule> = {}): SequentialSchedule => ({
  kind: 'sequential',
  startDate: START,
  curriculum: 'talmud',
  unitLabel: '',
  startUnit: bavaMetzia.start,
  unitsPerSession: 1,
  recurrence: { type: 'daily' },
  advance: 'completion',
  ...extra,
});
const days = (count: number, from = START) => Array.from({ length: count }, (_, i) => addDays(from, i));
const track = (schedule: SequentialSchedule): StudyTrack => ({ id: 't', title: 'x', color: '#27408b', schedule, link: { provider: 'builtin' }, reminders: [], archived: false, deleted: false, hlc: '000000000000001-00000-a' });
/** The dapim of a day, counted from the start of the tractate (2 is its first daf). */
const dapim = (s: SequentialSchedule, date: string, doneDates: readonly string[]) => {
  const session = sessionOn(track(s), date, { doneDates });
  return session && [session.firstUnit! - bavaMetzia.start + 2, session.lastUnit! - bavaMetzia.start + 2];
};
const edit = (s: SequentialSchedule, patch: Partial<PlanEdit>, doneDates: readonly string[], today: string) => {
  const opened = planToEdit(s, doneDates, today);
  return replan(s, opened, { ...opened, ...patch }, doneDates, today);
};
const TODAY = addDays(START, 7);

describe('changing the pace of a track under way', () => {
  it.each(['completion', 'calendar'] as const)('goes on from the unit it is up to, by %s', (advance) => {
    const done = days(7);
    const before = plan({ advance });
    expect(dapim(before, TODAY, done)).toEqual([9, 9]);

    const after = edit(before, { unitsPerSession: 2 }, done, TODAY);

    expect(dapim(after, TODAY, done)).toEqual([9, 10]);
    expect(dapim(after, addDays(TODAY, 1), [...done, TODAY])).toEqual([11, 12]);
    // What was studied keeps the daf it had.
    expect(days(7).map((d) => dapim(after, d, done))).toEqual(days(7).map((d) => dapim(before, d, done)));
    expect(sessionOn(track(after), TODAY, { doneDates: done })!.sessionIndex).toBe(8);
  });

  it('takes effect tomorrow once today is done, and holds when today is then unmarked', () => {
    const done = days(8);
    const after = edit(plan(), { unitsPerSession: 3 }, done, TODAY);

    expect(dapim(after, TODAY, done)).toEqual([9, 9]);
    expect(dapim(after, addDays(TODAY, 1), done)).toEqual([10, 12]);
    expect(dapim(after, addDays(TODAY, 1), days(7))).toEqual([9, 11]);
  });

  it('can be changed again and again', () => {
    let s = plan();
    let done = days(2);
    s = edit(s, { unitsPerSession: 2 }, done, addDays(START, 2));
    s = edit(s, { unitsPerSession: 5 }, done, addDays(START, 2));
    expect(s.earlier).toHaveLength(1);
    done = days(4);
    s = edit(s, { unitsPerSession: 1 }, done, addDays(START, 4));

    expect(s.earlier).toHaveLength(2);
    expect(days(5).map((d) => dapim(s, d, done))).toEqual([[2, 2], [3, 3], [4, 8], [9, 13], [14, 14]]);
  });

  it('moves on when a day missed before the change is made up', () => {
    const after = edit(plan(), { unitsPerSession: 2 }, days(6), TODAY);
    expect(dapim(after, TODAY, days(6))).toEqual([8, 9]);
    expect(dapim(after, TODAY, days(7))).toEqual([9, 10]);
  });

  it('keeps the place of a calendar track when its study days change, and what it expected before', () => {
    const done = days(7);
    const after = edit(plan({ advance: 'calendar' }), { recurrence: { type: 'weekly', daysOfWeek: [1] } }, done.slice(1), TODAY);

    expect(TODAY).toBe('2026-12-08');
    expect(dapim(after, '2026-12-14', done)).toEqual([9, 9]);
    expect(occurrence(after, TODAY)).toBeNull();
    expect(trackProgress(after, done.slice(1), TODAY).missed).toEqual([START]);
  });

  it('finishes the tractate by the pace of the plan in force', () => {
    const after = edit(plan(), { unitsPerSession: 2 }, days(7), TODAY);
    const left = bavaMetzia.count - 7;
    expect(sectionFinish(track(after), TODAY, { doneDates: days(7) })!.date).toBe(addDays(TODAY, Math.ceil(left / 2) - 1));
  });
});

describe('the place an edit form shows', () => {
  it('is where the track is now, and saving it unchanged changes nothing', () => {
    const s = plan();
    const opened = planToEdit(s, days(7), TODAY);
    expect(opened).toMatchObject({ startUnit: bavaMetzia.start + 7, startDate: START });
    expect(replan(s, opened, { ...opened }, days(7), TODAY)).toBe(s);
  });

  it('becomes the place the track goes on from, without adding the days already done', () => {
    const after = edit(plan(), { startUnit: bavaMetzia.start + 20 }, days(7), TODAY);
    expect(dapim(after, TODAY, days(7))).toEqual([22, 22]);
    expect(dapim(after, addDays(TODAY, 1), [...days(7), TODAY])).toEqual([23, 23]);
    expect(dapim(after, START, days(7))).toEqual([2, 2]);
  });

  it('sets the start of a track that has not begun', () => {
    const s = plan({ startDate: TODAY });
    expect(edit(s, { startUnit: bavaMetzia.start + 3, unitsPerSession: 2 }, [], TODAY)).toEqual({ ...s, startUnit: bavaMetzia.start + 3, unitsPerSession: 2 });
  });

  it('holds when only the first day is corrected, and a later one pauses the track', () => {
    const earlier = edit(plan(), { startDate: addDays(START, -5) }, days(7), TODAY);
    expect(earlier).toEqual(plan({ startDate: addDays(START, -5) }));

    const paused = edit(plan(), { startDate: addDays(TODAY, 10) }, days(7), TODAY);
    expect(dapim(paused, TODAY, days(7))).toBeNull();
    expect(dapim(paused, addDays(TODAY, 10), days(7))).toEqual([9, 9]);
    expect(unitOn(paused, TODAY, days(7))).toBe(bavaMetzia.start + 7);
    expect(dapim(paused, START, days(7))).toEqual([2, 2]);
  });

  it('starts another text at its own place and keeps the days of the one before', () => {
    const after = edit(plan(), { curriculum: 'mishnah', startUnit: 1 }, days(7), TODAY);
    expect(sessionOn(track(after), TODAY, { doneDates: days(7) })).toMatchObject({ firstUnit: 1, label: 'Berakhot 1:1' });
    expect(dapim(after, START, days(7))).toEqual([2, 2]);
  });
});

describe('what a track has learned', () => {
  it('counts each day at the pace it was studied', () => {
    const s = plan({ curriculum: 'mishnah', startUnit: 1, totalUnits: 19 });
    const done = days(4);
    expect(learnedThrough(s, done)).toBe(4);
    const after = edit(s, { unitsPerSession: 5 }, done, addDays(START, 4));
    expect(learnedThrough(after, done)).toBe(4);
    expect(learnedThrough(after, days(5))).toBe(9);
    expect(learnedThrough(after, days(30))).toBe(19);
    expect(learnedThrough(s, [])).toBe(0);
  });
});

describe('taking on a group\'s new plan', () => {
  const groups = (extra: Partial<SequentialSchedule>) => plan({ startDate: TODAY, startUnit: bavaMetzia.start + 7, unitsPerSession: 3, advance: 'calendar', ...extra });

  it('keeps the place of a member who studies at their own pace', () => {
    const after = adoptPlan(plan(), groups({}), days(4), TODAY);
    expect(dapim(after, TODAY, days(4))).toEqual([6, 8]);
    expect(after.advance).toBe('completion');
  });

  it('puts a member who follows the calendar where the group is, and keeps the days before', () => {
    const after = adoptPlan(plan({ advance: 'calendar' }), groups({}), days(4), TODAY);
    expect(dapim(after, TODAY, days(4))).toEqual([9, 11]);
    expect(dapim(after, addDays(START, 3), days(4))).toEqual([5, 5]);
  });

  it('starts a member who has done nothing from the plan itself', () => {
    expect(adoptPlan(plan(), groups({}), [], TODAY)).toEqual(groups({ advance: 'completion' }));
  });
});

describe('a track saved by an earlier version', () => {
  const saved = { schemaVersion: 1, records: { t: { ...track(plan()), schedule: plan() } } };

  it('keeps its place and its document version until its plan is changed', async () => {
    const store = new MemoryStore();
    await store.set('doc:tracks', saved);
    const repo = new Repository(store, 'a');
    await repo.load();
    for (const d of days(7)) await repo.setDone('t', d, true);
    const before = repo.track('t')!;
    expect(repo.session(before, TODAY)).toMatchObject({ firstUnit: bavaMetzia.start + 7 });

    await repo.saveTrack({ ...before, color: '#256858' });
    expect(repo.getDoc('tracks').schemaVersion).toBe(1);

    const schedule = edit(plan(), { unitsPerSession: 2 }, repo.doneDates('t'), TODAY);
    const after = await repo.saveTrack({ ...before, schedule });
    expect(repo.session(after, TODAY)).toMatchObject({ firstUnit: bavaMetzia.start + 7, lastUnit: bavaMetzia.start + 8 });
    // An older app would drop the earlier plan and jump, so it must refuse the document.
    expect(repo.getDoc('tracks').schemaVersion).toBe(TRACK_EARLIER_SCHEMA_VERSION);
    expect(() => parseDoc('tracks', { ...saved, schemaVersion: TRACK_REVIEWS_SCHEMA_VERSION + 1 })).toThrow(SchemaTooNewError);
  });
});
