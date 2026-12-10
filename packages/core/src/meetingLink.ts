import { z } from 'zod';
import { meetingSchema } from './model';

/** A fragment is attacker-controlled text; the longest valid link is far shorter than this. */
const MAX_HASH_LENGTH = 2000;

/** What a `#meeting=1&…` link may pre-fill: the meeting's own time rules, plus the group name. */
/** Control characters and the bidi overrides: a name is shown and shared, and these would reorder or break it. */
const UNSAFE_NAME_CHARACTER = /[\p{Cc}\u202A-\u202E\u2066-\u2069]/u;

export const meetingDraftSchema = z.object({
  name: z.string().trim().min(1).max(80).refine((v) => !UNSAFE_NAME_CHARACTER.test(v)),
  ...meetingSchema.pick({ startsAt: true, timeZone: true, durationMinutes: true }).shape,
});
export type MeetingDraft = z.infer<typeof meetingDraftSchema>;

/**
 * A meeting link from LetsTalk, `…/#meeting=1&name=…&start=YYYY-MM-DDTHH:MM&tz=<IANA zone>&dur=<minutes>`.
 * It only pre-fills a form; null for anything that is not a valid version-1 meeting link.
 */
export function parseMeetingLink(hash: string): MeetingDraft | null {
  if (hash.length > MAX_HASH_LENGTH || !hash.startsWith('#')) return null;
  const params = new URLSearchParams(hash.slice(1));
  if (params.get('meeting') !== '1') return null;
  const dur = params.get('dur') ?? '';
  const parsed = meetingDraftSchema.safeParse({
    name: params.get('name'),
    startsAt: params.get('start'),
    timeZone: params.get('tz'),
    durationMinutes: /^\d{1,4}$/.test(dur) ? Number(dur) : null,
  });
  return parsed.success ? parsed.data : null;
}
