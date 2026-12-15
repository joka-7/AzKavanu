import type { MemberView } from './groups';

export interface WeeklySummary {
  /** In the members' own order: a count, not a ranking. */
  readonly rows: readonly { readonly memberId: string; readonly displayName: string; readonly isMe: boolean; readonly doneDays: number }[];
  readonly totalDoneDays: number;
}

/** The periods a summary can cover. */
export const SUMMARY_PERIODS = [7, 30] as const;
export type SummaryPeriod = (typeof SUMMARY_PERIODS)[number];

/** Days studied in the last 7 or 30 days (each member's `lastDays` or `doneLast30`) per member and in all, from what the group already shares. */
export function weeklySummary(members: readonly MemberView[], period: SummaryPeriod = 7): WeeklySummary {
  const rows = members.map((m) => ({
    memberId: m.memberId,
    displayName: m.displayName,
    isMe: m.isMe,
    doneDays: period === 7 ? m.lastDays.filter((d) => d.done === true).length : m.doneLast30,
  }));
  return { rows, totalDoneDays: rows.reduce((sum, r) => sum + r.doneDays, 0) };
}
