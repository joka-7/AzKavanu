import type { MemberView } from './groups';

export interface WeeklySummary {
  /** In the members' own order: a count, not a ranking. */
  readonly rows: readonly { readonly memberId: string; readonly displayName: string; readonly isMe: boolean; readonly doneDays: number }[];
  readonly totalDoneDays: number;
}

/** Days studied in the last 7 days (each member's `lastDays`) per member and in all, from what the group already shares. */
export function weeklySummary(members: readonly MemberView[]): WeeklySummary {
  const rows = members.map((m) => ({
    memberId: m.memberId,
    displayName: m.displayName,
    isMe: m.isMe,
    doneDays: m.lastDays.filter((d) => d.done === true).length,
  }));
  return { rows, totalDoneDays: rows.reduce((sum, r) => sum + r.doneDays, 0) };
}
