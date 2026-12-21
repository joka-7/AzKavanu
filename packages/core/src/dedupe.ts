import type { ReminderRule, StudyTrack } from './model';
import type { Repository } from './repository';

/** Tracks that describe the same study; `keep` is the one that survives a merge. */
export interface DuplicateSet {
  readonly keep: StudyTrack;
  readonly extras: readonly StudyTrack[];
}

/** JSON with object keys sorted, so two devices that wrote the same schedule compare equal. */
function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value !== null && typeof value === 'object') {
    const entries = Object.entries(value)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : 1));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonical(v)}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

/** What makes two tracks the same study. Colour, reminders and ids are left out: they differ between copies. */
function signature(t: StudyTrack): string {
  return canonical({
    title: t.title.trim(),
    schedule: t.schedule,
    link: t.link,
    time: t.time,
    extraLinks: t.extraLinks,
    notes: t.notes,
    archived: t.archived,
  });
}

/**
 * Groups of active tracks with the same title, schedule and links, usually the same track created
 * on two devices before they synced. The lowest id is kept so every device picks the same survivor.
 */
export function findDuplicateTracks(repo: Repository): DuplicateSet[] {
  const bySignature = new Map<string, StudyTrack[]>();
  for (const t of repo.tracks()) {
    const key = signature(t);
    bySignature.set(key, [...(bySignature.get(key) ?? []), t]);
  }
  const sets: DuplicateSet[] = [];
  for (const group of bySignature.values()) {
    if (group.length < 2) continue;
    const [keep, ...extras] = [...group].sort((a, b) => (a.id < b.id ? -1 : 1));
    if (keep) sets.push({ keep, extras });
  }
  return sets.sort((a, b) => (a.keep.id < b.keep.id ? -1 : 1));
}

const dayKey = (r: ReminderRule) => [...(r.days ?? [])].sort((x, y) => x - y).join(',');

// A Friday-only 14:00 and an every-day 14:00 are different rules, so the days take part in the comparison.
const sameReminder = (a: ReminderRule, b: ReminderRule) => a.time === b.time && a.onlyIfNotDone === b.onlyIfNotDone && dayKey(a) === dayKey(b);

/** The kept track's reminders plus any the extra had that it lacks, up to the track limit of 10. */
function mergeReminders(kept: readonly ReminderRule[], extra: readonly ReminderRule[]): ReminderRule[] {
  const out = [...kept];
  for (const r of extra) if (out.length < 10 && !out.some((k) => sameReminder(k, r))) out.push(r);
  return out;
}

/**
 * Merges every duplicate set into its kept track and returns how many tracks were removed.
 * Nothing the person recorded is lost: done days, notes and day links move to the kept track
 * (which wins when both have one), group memberships follow it, and reminders are combined.
 * Safe to repeat, and to run on two devices at once: both choose the same survivor.
 */
export async function mergeDuplicateTracks(repo: Repository): Promise<number> {
  let removed = 0;
  for (const { keep, extras } of findDuplicateTracks(repo)) {
    for (const extra of extras) {
      await repo.adoptProgress(extra.id, keep.id);
      for (const [groupId, m] of Object.entries(repo.memberships())) {
        if (m.trackId !== extra.id) continue;
        // Every other field moves with it: without `ownerKey` a signed group's file would be refused as unverifiable.
        const { hlc: _stamp, ...membership } = m;
        await repo.saveMembership(groupId, { ...membership, trackId: keep.id });
      }
      const current = repo.track(keep.id);
      if (current) {
        const reminders = mergeReminders(current.reminders, extra.reminders);
        if (reminders.length !== current.reminders.length) await repo.saveTrack({ ...current, reminders });
      }
      await repo.deleteTrack(extra.id);
      removed++;
    }
  }
  return removed;
}
