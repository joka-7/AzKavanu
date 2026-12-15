import { describe, expect, it } from 'vitest';
import { weeklySummary, type MemberView } from '../src';

const week = (marks: (boolean | null)[]) => marks.map((done, i) => ({ date: `2026-11-0${i + 1}`, done }));
const member = (displayName: string, marks: (boolean | null)[], isMe = false): MemberView => ({
  memberId: displayName,
  displayName,
  isMe,
  lastDays: week(marks),
  doneLast30: 0,
  streak: 0,
});

describe('weeklySummary', () => {
  it('counts each member\'s days studied in the last 7 days and the group total, in the members\' own order', () => {
    const summary = weeklySummary([
      member('Dana', [true, true, true, false, true, null, true], true),
      member('Eli', [true, false, false, false, false, null, false]),
    ]);

    expect(summary.rows).toEqual([
      { memberId: 'Dana', displayName: 'Dana', isMe: true, doneDays: 5 },
      { memberId: 'Eli', displayName: 'Eli', isMe: false, doneDays: 1 },
    ]);
    expect(summary.totalDoneDays).toBe(6);
  });

  it('counts the last 30 days from each member\'s 30-day total', () => {
    const summary = weeklySummary([{ ...member('Dana', [true, false, false, false, false, false, false], true), doneLast30: 21 }, { ...member('Eli', [false, false, false, false, false, false, false]), doneLast30: 4 }], 30);

    expect(summary.rows.map((r) => r.doneDays)).toEqual([21, 4]);
    expect(summary.totalDoneDays).toBe(25);
  });

  it.each([
    ['no members', [], 0],
    ['a member who did nothing', [member('Noa', [false, false, false, false, false, false, false])], 0],
  ])('is empty for %s', (_name, members, total) => {
    const summary = weeklySummary(members);
    expect(summary.totalDoneDays).toBe(total);
    expect(summary.rows.every((r) => r.doneDays === 0)).toBe(true);
  });
});
