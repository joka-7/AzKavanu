import { describe, expect, it } from 'vitest';
import { addDays, sectionFinish, sessionOn, type Schedule, type StudyTrack } from '../src';

const track = (schedule: Schedule) => ({ id: 't', title: 'T', color: '#27408b', schedule, link: { provider: 'none' }, reminders: [], archived: false, deleted: false, hlc: '' }) as StudyTrack;
const daily = { type: 'daily' } as const;
const talmud = (extra: object) => ({ kind: 'sequential', startDate: '2026-12-24', curriculum: 'talmud', unitLabel: '', startUnit: 1, unitsPerSession: 1, recurrence: daily, advance: 'calendar', ...extra }) as Schedule;

describe('sectionFinish', () => {
  it('ends a Daf Yomi tractate on its last daf', () => {
    const daf = track({ kind: 'fixedCycle', cycle: 'dafYomi' });

    const finish = sectionFinish(daf, '2026-12-24')!;

    expect(finish).toMatchObject({ section: 'Temurah', sectionHe: 'תמורה' });
    expect(sessionOn(daf, finish.date)!.label).toBe('Temurah 34');
  });

  it.each([
    ['nachYomi', 'I Samuel 5', 'I Samuel', 'שְׁמוּאֵל א׳'],
    ['nachYomi', 'II Kings 2', 'II Kings', 'מְלָכִים ב׳'],
    ['nachYomi', 'Psalms 15', 'Psalms', 'תְּהִלִּים'],
    ['mishnaYomi', 'Rosh Hashanah 1:2-3', 'Rosh Hashanah', 'ראש השנה'],
  ] as const)('names the section of %s on %s', (cycle, label, section, sectionHe) => {
    const t = track({ kind: 'fixedCycle', cycle });
    const date = Array.from({ length: 2500 }, (_, i) => addDays('2024-01-01', i)).find((d) => sessionOn(t, d)?.label === label);

    expect(sectionFinish(t, date!)).toMatchObject({ section, sectionHe });
  });

  it.each([
    ['every day', {}, '2027-02-24'], // Berachot has 63 dapim
    ['two a day', { unitsPerSession: 2 }, '2027-01-24'],
    ['Thursdays only', { recurrence: { type: 'weekly', daysOfWeek: [4] }, startUnit: 61 }, '2027-01-07'],
    ['stopping before the end of the tractate', { totalUnits: 10 }, '2027-01-02'],
  ])('counts the sessions left in a tractate: %s', (_name, extra, date) => {
    expect(sectionFinish(track(talmud(extra)), '2026-12-24')).toEqual({ section: 'Berachot', sectionHe: 'ברכות', date });
  });

  it.each([
    ['a cycle without tractates', { kind: 'fixedCycle', cycle: 'parasha' }],
    ['so many times a week', talmud({ recurrence: { type: 'flexible', times: 2, per: 'week' } })],
    ['numbered units', { ...talmud({}), curriculum: 'custom' } as Schedule],
    ['sessions with no material', { kind: 'freeform', startDate: '2026-12-24', recurrence: daily }],
  ] satisfies [string, Schedule][])('has no date for %s', (_name, schedule) => {
    expect(sectionFinish(track(schedule), '2026-12-24')).toBeNull();
  });
});
