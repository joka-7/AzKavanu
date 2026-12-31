import { z } from 'zod';
import { mergeDocs, type RecordDoc } from './crdt';
import { addDays, type ISODate } from './dates';
import { HlcClock, parseHlc } from './hlc';
import {
  APPROVAL_GROUP_SCHEMA_VERSION,
  CALL_LINK_GROUP_SCHEMA_VERSION,
  RECURRING_MEETING_SCHEMA_VERSION,
  GROUP_NOTE_MAX,
  GROUP_SCHEMA_VERSION,
  MEETING_GROUP_SCHEMA_VERSION,
  MEETING_POLL_SCHEMA_VERSION,
  PRIVATE_GROUP_SCHEMA_VERSION,
  RSVP_ANSWERS,
  REMOVAL_GROUP_SCHEMA_VERSION,
  REVIEWS_GROUP_SCHEMA_VERSION,
  SCHEDULE_GROUP_SCHEMA_VERSION,
  SCHEMA_VERSION,
  SIGNED_GROUP_SCHEMA_VERSION,
  SIYUM_GROUP_SCHEMA_VERSION,
  TEXT_GROUP_SCHEMA_VERSION,
  followsListedText,
  meetingSchema,
  parseGroupDoc,
  sealedPayloadSchema,
  type GroupMember,
  type GroupMeta,
  type GroupMode,
  type GroupRecord,
  type Meeting,
  type Membership,
  type PartRun,
  type Siyum,
  type Take,
  type LinkConfig,
  type RsvpAnswer,
  type Schedule,
  type SealedGroupMember,
  type SealedPayload,
  type TrackTemplate,
} from './model';
import type { LocalStorePort } from './ports';
import type { Repository } from './repository';
import { occurrence } from './schedule';
import type { GroupSealer } from './sealing';
import { adoptPlan, planInForce } from './replan';
import { givenWith, partHolders, partsIn, partsLearned, partState, runsOf, scopeParts, siyumSchedule, type Holding, type PartState } from './siyum';
import { canonicalJson, KeysLockedError, type GroupSigner, type KeyLock } from './signing';

/** How many days of completion history a member publishes to a group. */
export const GROUP_WINDOW_DAYS = 60;
const CACHE_PREFIX = 'group:';
/** A device-local note of a group plan I chose to keep my own track over, so it is not offered again. */
const PLAN_KEPT_PREFIX = 'plan-kept:';
/** The synced note of the group plan my track last took on: at my own pace I am elsewhere in it, which is no difference. */
const APPLIED_PLAN_PREFIX = 'plan-applied:';
/** Where a device kept its answers before they were synced; read once, to move them. */
const LOCAL_ANSWER_PREFIXES = { rsvp: 'rsvp:', contact: 'contact:', votes: 'votes:', takeOver: 'takeover:' } as const;

/** What I told a group about myself, published in my section. Kept in my synced documents: each of my devices writes the same section, so one that did not know an answer would erase it. */
const answersSchema = z.object({
  rsvp: z.enum(RSVP_ANSWERS).optional().catch(undefined),
  /** The contact (a phone number) I gave a group that approves its members. */
  contact: z.string().min(3).max(40).optional().catch(undefined),
  votes: z.record(z.string(), z.enum(RSVP_ANSWERS)).optional().catch(undefined),
  /** The stamp of the owner's offer of the group that I accepted, until the handover completes. */
  takeOver: z.string().optional().catch(undefined),
});
type Answers = z.infer<typeof answersSchema>;
/**
 * A run of parts I took in a group that divides a text, kept in my synced documents one record to a run
 * (`take:<group>:<from>-<to>`), so runs taken on two devices do not replace each other.
 */
const myTakeSchema = z.object({
  at: z.string(),
  /** The track that studies it; a run whose track was deleted keeps the count below. */
  trackId: z.string().optional(),
  learned: z.number().int().min(0),
  /** I said I learned all of it, whatever the track says. */
  finished: z.literal(true).optional(),
});
type SavedTake = z.infer<typeof myTakeSchema> & PartRun;
/** What my section of an owner-only group last held, so an unchanged section is not sealed and uploaded again by any of my devices. */
const sealedNoteSchema = z.object({ digest: z.string(), hlc: z.string() });
/** A device-local note of the member id, with a backed-up key, that is about to replace one whose key is only on this device. */
const REKEY_PREFIX = 'rekey:';
/** The schema's limit on the chain of owners. */
const MAX_OWNERS = 20;

/** The slice of Drive needed for shared group files (visible files, not the app-data folder). */
export interface GroupFilePort {
  create(name: string, content: unknown): Promise<{ id: string; version: string }>;
  /** Give one named Google account access; Drive emails them `message`. */
  share(id: string, email: string, role: GroupRole, message: string): Promise<void>;
  /** Let anyone with the file's link open it at `role`, or stop that with `null`. */
  setLinkAccess(id: string, role: GroupRole | null): Promise<void>;
  /** Cheap change check. Rejects if the file is gone or access was revoked. */
  version(id: string): Promise<string>;
  download(id: string): Promise<unknown>;
  update(id: string, content: unknown): Promise<{ version: string }>;
}

/** `reader` can only view the file; `writer` can also change it. */
export type GroupRole = 'reader' | 'writer';

/** Who may open a new schedule-only group: anyone with the link, or only the listed Google accounts. */
export type GroupAccess = { kind: 'link' } | { kind: 'accounts'; emails: readonly string[] };

type GroupDoc = RecordDoc<GroupRecord>;

export interface GroupPreview {
  id: string;
  name: string;
  description?: string | undefined;
  /** Where the group meets online, when its owner gave an address. */
  callLink?: string | undefined;
  maxMembers?: number | undefined;
  /** A study group's track; a meeting group has `meeting` instead. */
  track?: TrackTemplate | undefined;
  meeting?: Meeting | undefined;
  siyum?: Siyum | undefined;
  mode: GroupMode;
  visibility: 'members' | 'owner-only';
  /** The owner's public key, for a signed group; an invitation carries it so a joiner can check it. */
  ownerKey?: string;
  /** The file's entries are signed, so a joiner sees only those whose signature checks. */
  signed: boolean;
  memberCount: number;
  /** The owner approves every member, so a joiner waits and may give a number to be recognised by. */
  approval: boolean;
}

/** Failures a card can explain in its own words instead of showing the raw message. */
export type GroupErrorCode = 'signingKeyMissing' | 'keysLocked';

interface CachedGroup {
  doc: GroupDoc;
  version: string | null;
  error?: string;
  errorCode?: GroupErrorCode;
}

export interface MemberView {
  memberId: string;
  /** Owner-only group: this member's data is sealed to a key this device does not hold, or was sealed to an earlier owner and not yet sealed again. `displayName` is empty. */
  unreadable?: true;
  displayName: string;
  isMe: boolean;
  /** Oldest first; `null` where the group's track has no session that day. */
  lastDays: { date: ISODate; done: boolean | null }[];
  doneLast30: number;
  streak: number;
  /** A meeting group: what this member answered, if they did. */
  rsvp?: RsvpAnswer;
  /** A meeting with candidate times: this member's answer per option id, for options that still exist. */
  votes?: Readonly<Record<string, RsvpAnswer>>;
}

/** A run of parts someone else, or I, hold in a group that divides a text. */
export interface TakeView extends PartRun {
  /** Absent when the organizer gave it out. */
  at?: string;
  learned: number;
  isMe: boolean;
  /** Only where this device may know it: everyone's in an ordinary group, for the organizer in an owner-only one. */
  displayName?: string;
}

/** A run I took, with the parts of it I do not hold after all. */
export interface MyTake extends PartRun {
  at: string;
  trackId?: string;
  learned: number;
  finished: boolean;
  /** Parts someone took before me. */
  lost: readonly number[];
  /** The organizer freed it for others. */
  released: boolean;
}

export interface SiyumView extends Pick<Siyum, 'curriculum' | 'goal' | 'dedication'> {
  /** Every part the group finishes, in order. */
  parts: readonly { readonly number: number; readonly state: PartState; readonly mine: boolean }[];
  takes: readonly TakeView[];
  mine: readonly MyTake[];
}

export interface GroupView {
  id: string;
  name: string;
  description?: string | undefined;
  /** Where the group meets online, when its owner gave an address. */
  callLink?: string | undefined;
  maxMembers?: number | undefined;
  /** A study group's track; a meeting group has `meeting` instead. */
  track?: TrackTemplate | undefined;
  meeting?: Meeting | undefined;
  /** A group that divides a text between its members, instead of `track`. */
  siyum?: SiyumView | undefined;
  mode: GroupMode;
  /** Set for schedule-only groups created with a choice: `link` opens for anyone, `accounts` only for those listed. */
  access?: GroupMeta['access'];
  /** Shared-progress groups: entries are signed, so another member's change to one is ignored. */
  signed: boolean;
  /** For a signed group, the owner's key that invitations carry. */
  ownerKey?: string;
  role: Membership['role'];
  driveFileId: string;
  /** `owner-only`: only the organizer's device can read members' names, progress and answers; a member's list holds only themselves. */
  visibility: 'members' | 'owner-only';
  /** Members in the file that count (including me), which a member of an owner-only group cannot list. */
  memberCount: number;
  members: MemberView[];
  /** Owner of a group that needs approval: members waiting for it. Empty otherwise. */
  pending: { memberId: string; displayName: string; contact?: string; unreadable?: true }[];
  /** My section waits for the owner's approval, so the others do not see it yet. */
  awaitingApproval: boolean;
  /** The owner removed my section, so the others no longer see it. */
  removed: boolean;
  /**
   * Owner: my track's schedule or link changed since the group's plan was written. Member: the
   * group's plan differs from my track, and I have not chosen to keep mine for this plan.
   */
  planDiffers: boolean;
  /** The member the owner offered the group to, until they accept or the offer is withdrawn. */
  successor?: { memberId: string; displayName: string; isMe: boolean; accepted: boolean };
  /** The organizer's device no longer holds the key members seal to, so their data cannot be read here. */
  sealKeyLost?: true;
  /** Organizer of an owner-only group: the key members seal to is backed up under a passphrase, which opens it on another device. */
  sealKeyBackedUp?: true;
  error?: string | undefined;
  errorCode?: GroupErrorCode;
  /** The error behind `error`, from this session's last sync; absent after a restart. */
  failure?: unknown;
}

/** An unsigned file predates sealing: a sealed section in it is not one a member's app wrote. */
/** The trimmed address of an online meeting place, or undefined when there is none; anything but a web address is refused. */
function checkedCallLink(text: string | undefined): string | undefined {
  const link = text?.trim();
  if (!link) return undefined;
  if (link.length > 300 || !/^https?:\/\/\S+$/.test(link)) throw new Error('The call link is a web address starting with http:// or https://');
  return link;
}

function withoutSealed(doc: GroupDoc): GroupDoc {
  return { ...doc, records: Object.fromEntries(Object.entries(doc.records).filter(([, r]) => r.kind !== 'sealedMember')) };
}

function isSchedule(doc: GroupDoc): boolean {
  const meta = doc.records.meta;
  return meta?.kind === 'meta' && meta.mode === 'schedule';
}

/** A meeting from untrusted input, with blank place and note left out; throws when it is not a valid one. */
function parseMeeting(input: {
  startsAt: string;
  timeZone: string;
  durationMinutes: number;
  where?: string | undefined;
  note?: string | undefined;
  options?: Meeting['options'];
  chosen?: string | undefined;
  recurrence?: Meeting['recurrence'];
  dayStarts?: Meeting['dayStarts'];
}): Meeting {
  const where = input.where?.trim();
  const note = input.note?.trim();
  return meetingSchema.parse({
    startsAt: input.startsAt,
    timeZone: input.timeZone,
    durationMinutes: input.durationMinutes,
    ...(where ? { where } : {}),
    ...(note ? { note } : {}),
    ...(input.options ? { options: input.options } : {}),
    ...(input.chosen !== undefined ? { chosen: input.chosen } : {}),
    ...(input.recurrence ? { recurrence: input.recurrence } : {}),
    ...(input.dayStarts && Object.keys(input.dayStarts).length > 0 ? { dayStarts: input.dayStarts } : {}),
  });
}

/** The votes in `votes` that name one of the meeting's options. */
function votesForOptions(votes: Readonly<Record<string, RsvpAnswer>> | undefined, meeting: Meeting | undefined): Record<string, RsvpAnswer> {
  const ids = new Set(meeting?.options?.map((o) => o.id));
  return Object.fromEntries(Object.entries(votes ?? {}).filter(([id]) => ids.has(id)));
}

function definedOnly<T extends object>(value: T): Partial<T> {
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- dropping entries leaves a part of T
  return Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined)) as Partial<T>;
}

/** A member's place in the file: plain, or sealed to the organizer in an owner-only group. */
type Section = GroupMember | SealedGroupMember;

function isSection(rec: GroupRecord | undefined): rec is Section {
  return rec?.kind === 'member' || rec?.kind === 'sealedMember';
}

function isOwnerOnly(meta: GroupRecord | undefined): meta is GroupMeta & { visibility: 'owner-only'; sealKey: string } {
  return meta?.kind === 'meta' && meta.visibility === 'owner-only' && meta.sealKey !== undefined;
}

function sealedPayloadOf(plain: Omit<GroupMember, 'hlc'>): SealedPayload {
  return { displayName: plain.displayName, recent: plain.recent, ...(plain.contact ? { contact: plain.contact } : {}), ...(plain.rsvp ? { rsvp: plain.rsvp } : {}), ...(plain.votes ? { votes: plain.votes } : {}) };
}

/** Sealed sections are sized in blocks, so the length of a blob does not show how many days a member completed. JSON ignores the trailing spaces when it is opened. */
const SEAL_BLOCK = 2048;
function padded(json: string): string {
  const bytes = new TextEncoder().encode(json).length;
  return json + ' '.repeat(Math.ceil(bytes / SEAL_BLOCK) * SEAL_BLOCK - bytes);
}

/** A hash of what a section holds, so the note kept to skip unchanged writes does not hold the content itself. */
async function digestOf(value: unknown): Promise<string> {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(canonicalJson(value)));
  return Array.from(new Uint8Array(hash), (b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Members seal to the key the group record names, so a section sealed to another key after the record's
 * own stamp means the record was replaced by an older one (for example from before a handover) and
 * would send new members' data to the former organizer.
 */
function isRolledBack(meta: GroupMeta & { sealKey: string }, doc: GroupDoc): boolean {
  return Object.values(doc.records).some((r) => r.kind === 'sealedMember' && !r.left && r.to !== meta.sealKey && r.hlc > meta.hlc);
}

function memberKey(memberId: string): string {
  return `member:${memberId}`;
}

/** A shared-progress group made since entries were signed names the owner's public key in its group record. */
function isSigned(doc: GroupDoc): boolean {
  const meta = doc.records.meta;
  // A shared-progress file at the signed version counts as signed even if its key was stripped.
  return meta?.kind === 'meta' && (meta.pub !== undefined || (meta.mode === 'progress' && doc.schemaVersion >= SIGNED_GROUP_SCHEMA_VERSION));
}

/**
 * A group with a size limit, or whose owner chose to approve everyone, lets in only the members its
 * owner approved, so made-up sections cannot fill it. An older limited group without the list
 * counts everyone until its owner's app writes one.
 */
function needsApproval(meta: GroupMeta): boolean {
  return meta.mode === 'progress' && meta.admitted !== undefined;
}

/** Whether a member section counts: shown to others and counted against the limit. */
function counts(meta: GroupMeta, key: string, rec: Section): boolean {
  if (meta.removed?.includes(key)) return false;
  return !needsApproval(meta) || (rec.pub !== undefined && meta.admitted?.[key] === rec.pub);
}

function countedMembers(meta: GroupMeta, doc: GroupDoc): number {
  return Object.entries(doc.records).filter(([k, r]) => isSection(r) && !r.left && counts(meta, k, r)).length;
}

/**
 * The part of a track a group shares: what is studied, when, and the link. The pacing ("if I miss a
 * session"), title and colour stay each member's own, so they never make plans differ.
 */
function planKey(schedule: Schedule, link: LinkConfig): string {
  const { advance: _advance, ...shared } = schedule.kind === 'sequential' ? planInForce(schedule) : { ...schedule, advance: undefined };
  return canonicalJson({ schedule: shared, link });
}

/** `planKey` without where the plan starts, which a member who studies at their own pace has of their own. */
function paceKey(schedule: Schedule, link: LinkConfig): string {
  return planKey(schedule.kind === 'sequential' ? { ...schedule, startDate: '', startUnit: 1 } : schedule, link);
}

/** A track's schedule as a group shares it: what is studied from now on, without the plans it had before. */
function sharedSchedule(schedule: Schedule): Schedule {
  return schedule.kind === 'sequential' ? planInForce(schedule) : schedule;
}

/** The group version a plan of the Talmud with reviews asks for; 0 for any other plan, and for a group without one. */
function reviewsVersion(track: { schedule: Schedule } | undefined): number {
  return track?.schedule.kind === 'talmudReviews' ? REVIEWS_GROUP_SCHEMA_VERSION : 0;
}

/** What an owner signs to make the holder of `pub` the group's owner number `index` (the first owner is 0). */
export function chainMessage(groupId: string, index: number, pub: string): string {
  return canonicalJson({ v: 1, group: groupId, owner: index, pub });
}

/** The group's owners so far, first to current. */
function owners(meta: GroupMeta): { pub: string; sig?: string | undefined }[] {
  return meta.chain ?? (meta.pub !== undefined ? [{ pub: meta.pub }] : []);
}

/** What a record's signature covers: the group, the record's place in the file and everything in it but the signature. */
export function recordMessage(groupId: string, key: string, record: GroupRecord): string {
  const { sig: _sig, ...unsigned } = record;
  return canonicalJson({ v: 1, group: groupId, key, record: unsigned });
}

function sameContent(a: GroupRecord | undefined, b: Omit<GroupMember, 'hlc'>): boolean {
  if (!a || a.kind !== 'member') return false;
  const { hlc: _hlc, ...rest } = a;
  const norm = (m: Omit<GroupMember, 'hlc'>) =>
    JSON.stringify([m.displayName, m.contact ?? null, m.left, Object.keys(m.recent).sort(), m.takeOver ?? null, m.rsvp ?? null, Object.entries(m.votes ?? {}).sort(([x], [y]) => (x < y ? -1 : x > y ? 1 : 0)), canonicalJson(m.takes ?? null)]);
  return norm(rest) === norm(b);
}

export function memberStats(track: TrackTemplate, member: GroupMember, today: ISODate, days = 7) {
  const plan = sharedSchedule(track.schedule);
  // The plan starts anew when the owner changes it, and what members studied before that still counts.
  const occurs = (date: ISODate) => occurrence(plan.kind !== 'fixedCycle' && date < plan.startDate ? { ...plan, startDate: date } : plan, date);
  const started = (date: ISODate): boolean => plan.kind === 'fixedCycle' || date >= plan.startDate;
  const lastDays: MemberView['lastDays'] = [];
  for (let i = days - 1; i >= 0; i--) {
    const date = addDays(today, -i);
    const done = member.recent[date] === true;
    // On a flexible track no particular day is expected, so only completed days are marked.
    lastDays.push({ date, done: started(date) && occurs(date) === 'fixed' ? done : done ? true : null });
  }
  let doneLast30 = 0;
  for (let i = 0; i < 30; i++) if (member.recent[addDays(today, -i)]) doneLast30++;
  let streak = 0;
  for (let i = 0; i < GROUP_WINDOW_DAYS; i++) {
    const date = addDays(today, -i);
    // A flexible track has no fixed days, so its streak is the run of consecutive days with a session done.
    if (occurs(date) === null) continue;
    if (member.recent[date]) streak++;
    else if (i > 0) break;
  }
  return { lastDays, doneLast30, streak };
}

export class GroupFullError extends Error {
  constructor() {
    super('This group is full');
  }
}

/** Some of the parts asked for are not free (any more). */
export class PartsTakenError extends Error {
  constructor() {
    super('Some of these parts are already taken');
  }
}

/** This device has no signing key for a section that already has one: it was made on another device. */
export class SigningKeyMissingError extends Error {
  constructor() {
    super('This device has no signing key for your section of this group');
  }
}

/** Only a member can leave and join again; an owner leaving would take the group away from everyone. */
export class OwnerCannotRejoinError extends Error {
  constructor() {
    super('The owner of a group cannot leave and join it again');
  }
}

/** The link points at a different file than the group this member is already in. */
export class GroupFileChangedError extends Error {
  constructor() {
    super('This link is for a different file than the group you are already in');
  }
}

/**
 * A group joined while it was unsigned now carries a signature, and this device has no owner key
 * to check it against: anyone with the file could have signed it. Only an invitation that carries
 * the owner's key can vouch for it; until one is opened the group is left as it was.
 */
export class GroupUpgradedError extends Error {
  constructor() {
    super('This group file is now signed by someone this device cannot check; open an invitation from the owner');
  }
}

/** The file is valid JSON of the right shape but holds no group. */
export class NotAGroupFileError extends Error {
  constructor() {
    super('Not a Kavanu group file');
  }
}

/** The group file is signed by a different owner key than the invitation or the earlier join named. */
export class GroupKeyMismatchError extends Error {
  constructor(what: 'invitation' | 'membership') {
    super(what === 'invitation' ? 'This group file is not signed by the key in the invitation' : 'This group file is not signed by the key this group was joined with');
  }
}

/** An owner-only group is opened only from an invitation that names the organizer's key, since that key decides who can read members' data. */
export class GroupInvitationRequiredError extends Error {
  constructor() {
    super('This group keeps members\' data to its organizer: open the invitation link the organizer sent');
  }
}

/** An owner-only group file holds sections sealed to a newer key than its group record names: the record was put back to before the group changed hands. */
export class GroupStaleError extends Error {
  constructor() {
    super('This group file looks older than the group is: ask the organizer for a new invitation');
  }
}

/** A signed group file has no group record that checks out and there is no earlier copy to rely on instead. */
export class GroupVerificationError extends Error {
  constructor() {
    super('The group file failed its signature check');
  }
}

/**
 * Study groups on Drive alone. Each group is one shared file holding a section
 * per member. A section is a projection of that member's private progress, so
 * a section lost to a write race or damaged by another member is simply
 * republished on its owner's next sync.
 */
export class GroupManager {
  /** Stamps group files only. It follows stamps other people wrote, so it must never be the clock that stamps private data. */
  private readonly clock: HlcClock;
  private cache = new Map<string, CachedGroup>();
  /** The errors behind the cached messages; kept in memory, since an error object does not survive storage. */
  private failures = new Map<string, unknown>();
  /** Group plans I chose to keep my own track over, by group. */
  private keptPlans = new Map<string, string>();
  /** Owner-only groups I organize: what each member's section held when last opened, by place in the file. Kept in memory only, so members' data never lands in the device's storage in the clear. */
  private opened = new Map<string, Map<string, { hlc: string; to: string; data: SealedPayload | null }>>();
  /** Owner-only groups I organize whose sealing key is not on this device. */
  private keyLost = new Set<string>();
  private listeners = new Set<() => void>();
  private revision = 0;
  private inFlight: Promise<void> | null = null;

  constructor(
    private readonly repo: Repository,
    private readonly store: LocalStorePort,
    private readonly files: GroupFilePort,
    private readonly signer: GroupSigner,
    private readonly today: () => ISODate,
    /** Needed to create or join an owner-only group. */
    private readonly sealer?: GroupSealer,
  ) {
    this.clock = new HlcClock(repo.deviceId, () => Date.now());
  }

  async load(): Promise<void> {
    await this.moveLocalAnswers();
    for (const key of await this.store.keys()) {
      if (key.startsWith(PLAN_KEPT_PREFIX)) {
        const plan = await this.store.get<unknown>(key);
        if (typeof plan === 'string') this.keptPlans.set(key.slice(PLAN_KEPT_PREFIX.length), plan);
      }
      if (!key.startsWith(CACHE_PREFIX)) continue;
      const cached = await this.store.get<CachedGroup>(key);
      try {
        if (!cached) continue;
        const doc = parseGroupDoc(cached.doc);
        this.cache.set(key.slice(CACHE_PREFIX.length), { ...cached, doc });
        for (const rec of Object.values(doc.records)) this.clock.observe(rec.hlc);
      } catch {
        // Unreadable cache entry: it will be re-downloaded.
      }
    }
    this.emit();
  }

  subscribe = (l: () => void): (() => void) => {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  };
  getRevision = (): number => this.revision;

  // ---- reads -------------------------------------------------------------

  groups(): GroupView[] {
    const out: GroupView[] = [];
    const today = this.today();
    for (const [id, m] of Object.entries(this.repo.memberships())) {
      if (m.left) continue;
      const cached = this.cache.get(id);
      const meta = cached?.doc.records.meta;
      if (!cached || meta?.kind !== 'meta') continue;
      const members: MemberView[] = [];
      const pending: GroupView['pending'] = [];
      let awaitingApproval = false;
      let removed = false;
      const shown = this.viewRecords(id, m, cached.doc, meta);
      for (const [key, rec] of Object.entries(shown.records)) {
        if (meta.mode === 'schedule' || rec.kind !== 'member' || rec.left) continue;
        const memberId = key.slice('member:'.length);
        const isMe = memberId === m.memberId;
        if (meta.removed?.includes(key)) {
          if (isMe) removed = true;
          continue;
        }
        if (!counts(meta, key, rec)) {
          if (isMe) awaitingApproval = true;
          else {
            if (m.role === 'owner') pending.push({ memberId, displayName: rec.displayName, ...(rec.contact ? { contact: rec.contact } : {}), ...(shown.unreadable.has(key) ? { unreadable: true as const } : {}) });
            continue;
          }
        }
        members.push({
          memberId,
          displayName: rec.displayName,
          ...(shown.unreadable.has(key) ? { unreadable: true as const } : {}),
          isMe: memberId === m.memberId,
          ...(meta.track ? memberStats(meta.track, rec, today) : { lastDays: [], doneLast30: 0, streak: 0 }),
          ...(rec.rsvp ? { rsvp: rec.rsvp } : {}),
          ...(meta.meeting?.options && rec.votes ? { votes: votesForOptions(rec.votes, meta.meeting) } : {}),
        });
      }
      members.sort((a, b) => Number(b.isMe) - Number(a.isMe) || a.displayName.localeCompare(b.displayName));
      const heir = meta.successor ? shown.records[meta.successor.key] : undefined;
      const successor =
        meta.successor && heir?.kind === 'member'
          ? {
              memberId: meta.successor.key.slice('member:'.length),
              displayName: heir.displayName,
              isMe: meta.successor.key === memberKey(m.memberId),
              accepted: heir.takeOver === meta.successor.at || this.answers(id).takeOver === meta.successor.at,
            }
          : undefined;
      out.push({ id, name: meta.name, ...(this.keyLost.has(id) ? { sealKeyLost: true as const } : {}), ...(m.role === 'owner' && isOwnerOnly(meta) && this.sealer?.hasBackup(meta.sealKey) ? { sealKeyBackedUp: true as const } : {}), description: meta.description, callLink: meta.callLink, maxMembers: meta.maxMembers, track: meta.track, meeting: meta.meeting, ...(meta.siyum ? { siyum: this.siyumView(id, m, cached.doc, meta, meta.siyum, shown) } : {}), mode: meta.mode, visibility: meta.visibility ?? 'members', memberCount: countedMembers(meta, cached.doc), signed: isSigned(cached.doc), ...(m.ownerKey ? { ownerKey: m.ownerKey } : {}), ...(meta.access ? { access: meta.access } : {}), role: m.role, driveFileId: m.driveFileId, members, pending, awaitingApproval, removed, planDiffers: this.planDiffers(id, m, meta), ...(successor ? { successor } : {}), error: cached.error, ...(cached.errorCode ? { errorCode: cached.errorCode } : {}), ...(this.failures.has(id) ? { failure: this.failures.get(id) } : {}) });
    }
    return out.sort((a, b) => a.name.localeCompare(b.name));
  }

  /** The sections whose parts count, with mine from my own documents: the file may not have it yet. */
  private takesOf(id: string, m: Membership, doc: GroupDoc, meta: GroupMeta): { key: string; takes: readonly Take[] }[] {
    if (meta.mode === 'schedule') return [];
    const own = memberKey(m.memberId);
    return Object.entries(doc.records).flatMap(([key, rec]) =>
      isSection(rec) && counts(meta, key, rec) ? [{ key, takes: key === own ? this.publishedTakes(id, meta.siyum) : (rec.takes ?? []) }] : [],
    );
  }

  private siyumView(id: string, m: Membership, doc: GroupDoc, meta: GroupMeta, siyum: Siyum, shown: { records: Record<string, GroupRecord>; unreadable: Set<string> }): SiyumView {
    const own = memberKey(m.memberId);
    const saved = this.savedTakes(id);
    const holders = partHolders(siyum, this.takesOf(id, m, doc, meta));
    const shared = meta.mode === 'progress';
    const isMine = (n: number, h: Holding | undefined) => (shared ? h?.key === own : h !== undefined && saved.some((x) => n >= x.from && n <= x.to));
    const nameOf = (key: string): string | undefined => {
      const rec = shown.records[key];
      return rec?.kind === 'member' && !rec.left && !shown.unreadable.has(key) ? rec.displayName : undefined;
    };
    return {
      curriculum: siyum.curriculum,
      ...(siyum.goal ? { goal: siyum.goal } : {}),
      ...(siyum.dedication ? { dedication: siyum.dedication } : {}),
      parts: scopeParts(siyum).map((number) => {
        const holder = holders.get(number);
        return { number, state: partState(holder, number), mine: isMine(number, holder) };
      }),
      takes: [...new Set(holders.values())]
        .map((h): TakeView => {
          const name = h.key === undefined ? undefined : nameOf(h.key);
          return { from: h.from, to: h.to, learned: h.learned, isMe: h.key === own, ...(h.at ? { at: h.at } : {}), ...(name !== undefined ? { displayName: name } : {}) };
        })
        .sort((a, b) => a.from - b.from),
      mine: saved.map((x) => ({
        from: x.from,
        to: x.to,
        at: x.at,
        ...(x.trackId && this.repo.track(x.trackId) ? { trackId: x.trackId } : {}),
        learned: this.learnedOf(siyum, x),
        finished: x.finished === true,
        lost: partsIn([x]).filter((n) => !isMine(n, holders.get(n))),
        released: siyum.released?.includes(x.at) === true,
      })),
    };
  }

  /**
   * The records as this device may show them. In an owner-only group a sealed section becomes a plain
   * one for me (from my own progress) and, on the organizer's device, for each member whose section
   * was opened; other members' sections are left out. A plain section has no place in such a file.
   */
  private viewRecords(id: string, m: Membership, doc: GroupDoc, meta: GroupMeta): { records: Record<string, GroupRecord>; unreadable: Set<string> } {
    const unreadable = new Set<string>();
    if (!isOwnerOnly(meta)) return { records: doc.records, unreadable };
    const records: Record<string, GroupRecord> = {};
    const opened = this.opened.get(id);
    for (const [key, rec] of Object.entries(doc.records)) {
      if (rec.kind === 'meta') records[key] = rec;
      if (rec.kind !== 'sealedMember') continue;
      let plain: SealedPayload | null;
      if (key === memberKey(m.memberId)) {
        const own = this.ownSection(this.repo.setting<string>('displayName', '') || 'Member', m.trackId, id, meta.meeting);
        plain = sealedPayloadOf(own);
      } else if (m.role === 'owner' && opened) {
        plain = opened.get(key)?.data ?? null;
      } else continue;
      const base = { kind: 'member' as const, left: rec.left, ...(rec.takes ? { takes: rec.takes } : {}), ...(rec.takeOver ? { takeOver: rec.takeOver } : {}), pub: rec.pub, sig: rec.sig, hlc: rec.hlc };
      if (plain) records[key] = { ...base, ...plain };
      else {
        records[key] = { ...base, displayName: '', recent: {} };
        unreadable.add(key);
      }
    }
    return { records, unreadable };
  }

  private planDiffers(groupId: string, m: Membership, meta: GroupMeta): boolean {
    const mine = m.trackId ? this.repo.track(m.trackId) : undefined;
    if (!mine || !meta.track) return false;
    const groupPlan = planKey(meta.track.schedule, meta.track.link);
    if (groupPlan === planKey(mine.schedule, mine.link)) return false;
    const applied = this.repo.manifestValue(APPLIED_PLAN_PREFIX + groupId) === groupPlan;
    if (m.role !== 'owner' && applied && paceKey(mine.schedule, mine.link) === paceKey(meta.track.schedule, meta.track.link)) return false;
    return m.role === 'owner' || this.keptPlans.get(groupId) !== groupPlan;
  }

  // ---- actions -----------------------------------------------------------

  /**
   * Owner: write my track's current schedule and link into the group as its plan. The group's own
   * title and colour stay as they are. Members are offered the new plan; stats follow it at once.
   */
  async updatePlan(groupId: string): Promise<void> {
    const m = this.repo.memberships()[groupId];
    if (!m || m.left) throw new Error('Not a member of this group');
    if (m.role !== 'owner') throw new Error('Only the owner can change the group\'s plan');
    const track = m.trackId ? this.repo.track(m.trackId) : undefined;
    if (!track) throw new Error('Track not found');
    await this.changeMeta(groupId, m, (meta) => {
      if (!meta.track) throw new Error('A meeting has no plan to update');
      return { ...meta, track: { ...meta.track, schedule: sharedSchedule(track.schedule), link: track.link } };
    });
  }

  /** Owner: set where the group meets online (a web address), or clear it with empty text. */
  async updateCallLink(groupId: string, text: string): Promise<void> {
    const callLink = checkedCallLink(text);
    const m = this.owner(groupId, 'settings');
    await this.changeMeta(groupId, m, ({ callLink: _old, ...rest }) => (callLink ? { ...rest, callLink } : rest));
  }

  /** Owner: set the note every member sees on the group, or clear it with empty text. */
  async updateNote(groupId: string, text: string): Promise<void> {
    const note = text.trim();
    if (note.length > GROUP_NOTE_MAX) throw new Error(`A group note is at most ${GROUP_NOTE_MAX} characters`);
    const m = this.repo.memberships()[groupId];
    if (!m || m.left) throw new Error('Not a member of this group');
    if (m.role !== 'owner') throw new Error('Only the owner can change the group\'s note');
    await this.changeMeta(groupId, m, ({ description: _old, ...rest }) => (note ? { ...rest, description: note } : rest));
  }

  /**
   * Owner: change the group's name or size limit (`null` lifts the limit). A limit cannot be set
   * below the members already in, and means nothing in a schedule-only group.
   */
  async updateGroup(groupId: string, input: { name?: string; maxMembers?: number | null }): Promise<void> {
    const m = this.owner(groupId, 'settings');
    const name = input.name?.trim();
    if (name !== undefined && (name.length < 1 || name.length > 80)) throw new Error('A group name is 1 to 80 characters');
    const max = input.maxMembers;
    if (typeof max === 'number' && (!Number.isInteger(max) || max < 2 || max > 100)) throw new Error('A group holds 2 to 100 members');
    const meta = this.cache.get(groupId)?.doc.records.meta;
    if (meta?.kind !== 'meta') throw new Error('This device has no copy of the group file');
    if (typeof max === 'number') {
      if (meta.mode === 'schedule') throw new Error('A schedule-only group has no size limit');
      const doc = this.cache.get(groupId)?.doc;
      if (doc && max < countedMembers(meta, doc)) throw new Error('The group already has more members than that');
    }
    await this.changeMeta(groupId, m, ({ maxMembers: _old, ...rest }) => ({
      ...rest,
      ...(name !== undefined ? { name } : {}),
      ...(max === undefined ? (meta.maxMembers !== undefined ? { maxMembers: meta.maxMembers } : {}) : max === null ? {} : { maxMembers: max }),
    }));
  }

  /** Owner: open the group to anyone with the link, or close it to the Google accounts added to its file. */
  async setAccess(groupId: string, kind: 'link' | 'accounts'): Promise<void> {
    const m = this.owner(groupId, 'settings');
    const meta = this.cache.get(groupId)?.doc.records.meta;
    if (meta?.kind !== 'meta') throw new Error('This device has no copy of the group file');
    await this.files.setLinkAccess(m.driveFileId, kind === 'link' ? (meta.mode === 'schedule' ? 'reader' : 'writer') : null);
    await this.changeMeta(groupId, m, (current) => ({ ...current, access: kind }));
  }

  /**
   * Owner of a signed shared-progress group: take a member out. Their section stays in the file
   * (only they can sign it) but is no longer shown or counted. Closing the group's access keeps
   * them from coming back with the link.
   */
  async removeMember(groupId: string, memberId: string): Promise<void> {
    const { m, doc, meta } = await this.owned(groupId);
    if (meta.mode !== 'progress') throw new Error('Only shared-progress groups have members to remove');
    const key = memberKey(memberId);
    if (memberId === m.memberId) throw new Error('Leave the group instead of removing yourself');
    if (!isSection(doc.records[key])) throw new Error('Choose a member of this group');
    const { [key]: _gone, ...admitted } = meta.admitted ?? {};
    const { admitted: _old, ...rest } = meta;
    await this.writeMeta(groupId, m, doc, {
      ...rest,
      ...(meta.admitted ? { admitted } : {}),
      removed: [...new Set([...(meta.removed ?? []), key])],
    });
  }

  private owner(groupId: string, what: string): Membership {
    const m = this.repo.memberships()[groupId];
    if (!m || m.left) throw new Error('Not a member of this group');
    if (m.role !== 'owner') throw new Error(`Only the owner can change the group's ${what}`);
    return m;
  }

  /** Owner: write a changed group record, signed when the group is, so members are offered the change. */
  private async changeMeta(groupId: string, m: Membership, change: (meta: GroupMeta) => GroupMeta): Promise<void> {
    // With no saved copy, whether the file is signed is only known once it has been fetched.
    if (!this.cache.get(groupId)?.doc) await this.syncGroup(groupId, m);
    const cachedDoc = this.cache.get(groupId)?.doc;
    if (cachedDoc && isSigned(cachedDoc)) {
      const { m: owner, doc, meta } = await this.owned(groupId);
      return this.writeMeta(groupId, owner, doc, change(meta));
    }
    // An unsigned file: schedule-only groups (members may only read it) and groups made before signing.
    await this.syncGroup(groupId, m);
    const doc = this.cache.get(groupId)?.doc;
    const meta = doc?.records.meta;
    if (!doc || meta?.kind !== 'meta') throw new Error('This device has no copy of the group file');
    const next = { ...change(meta), hlc: this.clock.tick() };
    const updated = parseGroupDoc({ schemaVersion: next.callLink ? Math.max(doc.schemaVersion, CALL_LINK_GROUP_SCHEMA_VERSION) : doc.schemaVersion, records: { ...doc.records, meta: next } });
    const { version } = await this.files.update(m.driveFileId, updated);
    await this.setCache(groupId, { doc: updated, version });
  }

  /** Member: take the group's plan into my track, keeping my own title, colour and pacing, and what I studied so far. */
  async applyPlan(groupId: string): Promise<void> {
    const m = this.repo.memberships()[groupId];
    const meta = this.cache.get(groupId)?.doc.records.meta;
    const mine = m?.trackId ? this.repo.track(m.trackId) : undefined;
    if (!m || !mine || meta?.kind !== 'meta' || !meta.track) throw new Error('Not a member of this group');
    const next = meta.track.schedule;
    const schedule = next.kind === 'sequential' && mine.schedule.kind === 'sequential' ? adoptPlan(mine.schedule, next, this.repo.doneDates(mine.id), this.today()) : sharedSchedule(next);
    await this.repo.saveTrack({ ...mine, schedule, link: meta.track.link });
    await this.repo.setManifestValue(APPLIED_PLAN_PREFIX + groupId, planKey(next, meta.track.link));
    await this.forgetKeptPlan(groupId);
    this.emit();
  }

  /** Member: keep my own track; the group's plan is not offered again until it changes. */
  async keepOwnPlan(groupId: string): Promise<void> {
    const meta = this.cache.get(groupId)?.doc.records.meta;
    if (meta?.kind !== 'meta' || !meta.track) throw new Error('Not a member of this group');
    const plan = planKey(meta.track.schedule, meta.track.link);
    this.keptPlans.set(groupId, plan);
    await this.store.set(PLAN_KEPT_PREFIX + groupId, plan);
    this.emit();
  }

  private async forgetSealed(groupId: string): Promise<void> {
    await this.sealer?.forget(groupId);
    this.opened.delete(groupId);
    this.keyLost.delete(groupId);
    if (this.repo.manifestValue(`sealed:${groupId}`) != null) await this.repo.setManifestValue(`sealed:${groupId}`, null);
  }

  /** My answers to a group. Another device or a hand-edited export may have written them, so they are checked. */
  private answers(groupId: string): Answers {
    const parsed = answersSchema.safeParse(this.repo.manifestValue(`answers:${groupId}`) ?? {});
    return parsed.success ? parsed.data : {};
  }

  private async saveAnswers(groupId: string, patch: Answers): Promise<void> {
    await this.repo.setManifestValue(`answers:${groupId}`, { ...this.answers(groupId), ...patch });
  }

  private async forgetAnswers(groupId: string): Promise<void> {
    if (Object.values(this.answers(groupId)).some((v) => v !== undefined)) await this.repo.setManifestValue(`answers:${groupId}`, {});
  }

  /** The groups in which I took a part that this track studies. */
  groupsDividedBy(trackId: string): string[] {
    return this.groups().filter((g) => g.siyum?.mine.some((x) => x.trackId === trackId)).map((g) => g.name);
  }

  private savedTakes(groupId: string): SavedTake[] {
    return this.repo
      .manifestValues(`take:${groupId}:`)
      .flatMap(([key, value]) => {
        const run = /^(\d{1,4})-(\d{1,4})$/.exec(key);
        const parsed = myTakeSchema.safeParse(value);
        return run && parsed.success ? [{ ...parsed.data, from: Number(run[1]), to: Number(run[2]) }] : [];
      })
      .sort((a, b) => a.from - b.from);
  }

  private async saveTake(groupId: string, run: PartRun, value: z.infer<typeof myTakeSchema> | null): Promise<void> {
    await this.repo.setManifestValue(`take:${groupId}:${run.from}-${run.to}`, value);
  }

  private async forgetTakes(groupId: string): Promise<void> {
    for (const x of this.savedTakes(groupId)) await this.saveTake(groupId, x, null);
  }

  private learnedOf(siyum: Siyum, x: SavedTake): number {
    if (x.finished) return x.to - x.from + 1;
    const track = x.trackId ? this.repo.track(x.trackId) : undefined;
    return track ? partsLearned(siyum.curriculum, x, track.schedule, this.repo.doneDates(track.id)) : Math.min(x.learned, x.to - x.from + 1);
  }

  private publishedTakes(groupId: string, siyum: Siyum | undefined): Take[] {
    return siyum ? this.savedTakes(groupId).map((x) => ({ from: x.from, to: x.to, at: x.at, learned: this.learnedOf(siyum, x) })) : [];
  }

  /** Keep how far each track got, so deleting the track later does not take it back from the group. */
  private async noteLearned(groupId: string, siyum: Siyum): Promise<void> {
    for (const { from, to, ...x } of this.savedTakes(groupId)) {
      const learned = this.learnedOf(siyum, { from, to, ...x });
      if (learned !== x.learned) await this.saveTake(groupId, { from, to }, { ...x, learned });
    }
  }

  private siyumOf(groupId: string): { m: Membership; meta: GroupMeta; siyum: Siyum; view: SiyumView; full: GroupView } {
    const m = this.repo.memberships()[groupId];
    const meta = this.cache.get(groupId)?.doc.records.meta;
    const full = this.groups().find((g) => g.id === groupId);
    if (!m || m.left || meta?.kind !== 'meta' || !full) throw new Error('Not a member of this group');
    if (!meta.siyum || !full.siyum) throw new Error('This group does not divide a text');
    return { m, meta, siyum: meta.siyum, view: full.siyum, full };
  }

  /**
   * Take a run of parts, and make the track that studies it. Where members write nothing (a
   * schedule-only group) the organizer gave the parts out, and this only adds mine to my tracks.
   */
  async takeParts(groupId: string, run: PartRun, plan: { title: string; color: string; unitsPerSession: number }): Promise<void> {
    const member = this.siyumOf(groupId).m;
    // The file first: someone may have taken a part since this device last looked.
    await this.syncGroup(groupId, member);
    const { m, meta, siyum, view, full } = this.siyumOf(groupId);
    if (full.awaitingApproval || full.removed) throw new Error('Only a member of the group can take a part');
    const wanted = partsIn([run]).map((n) => view.parts.find((p) => p.number === n));
    const available: PartState = meta.mode === 'schedule' ? 'taken' : 'free';
    if (wanted.length === 0 || wanted.some((p) => p?.state !== available || p.mine)) throw new PartsTakenError();
    await this.startTake(groupId, siyum, run, this.clock.tick(), plan);
    if (meta.mode === 'progress') await this.syncGroup(groupId, m);
    this.emit();
  }

  private async startTake(groupId: string, siyum: Siyum, run: PartRun, at: string, plan: { title: string; color: string; unitsPerSession: number }): Promise<void> {
    const today = this.today();
    const track = await this.repo.saveTrack({
      title: plan.title.slice(0, 120),
      color: plan.color,
      schedule: siyumSchedule(siyum.curriculum, run, plan.unitsPerSession, today),
      link: { provider: 'builtin' },
      ...(siyum.goal && siyum.goal >= today ? { goal: { date: siyum.goal, kind: 'finish' as const } } : {}),
      reminders: [],
      archived: false,
    });
    await this.saveTake(groupId, run, { at, trackId: track.id, learned: 0 });
  }

  private async dropTake(groupId: string, x: SavedTake): Promise<void> {
    await this.saveTake(groupId, x, null);
    if (!x.trackId || !this.repo.track(x.trackId)) return;
    // Days already learned are mine whoever holds the part, so such a track is only put away.
    if (this.repo.doneDates(x.trackId).length > 0) await this.repo.setArchived(x.trackId, true);
    else await this.repo.deleteTrack(x.trackId);
  }

  private takeAt(groupId: string, run: PartRun): SavedTake {
    const x = this.savedTakes(groupId).find((y) => y.from === run.from && y.to === run.to);
    if (!x) throw new Error('You did not take these parts');
    return x;
  }

  /** Give back what is left of a run I took; in a shared-progress group, what I learned of it stays mine. */
  async returnParts(groupId: string, run: PartRun): Promise<void> {
    const { m, meta, siyum, view } = this.siyumOf(groupId);
    const x = this.takeAt(groupId, run);
    const lost = new Set(view.mine.find((y) => y.from === run.from && y.to === run.to)?.lost);
    const learned = meta.mode === 'progress' ? partsIn([run]).slice(0, this.learnedOf(siyum, x)).filter((n) => !lost.has(n)) : [];
    await this.dropTake(groupId, x);
    // A stamp of its own, as the organizer may have freed the old one.
    for (const done of runsOf(learned)) await this.saveTake(groupId, done, { at: this.clock.tick(), learned: done.to - done.from + 1, finished: true });
    if (meta.mode === 'progress') await this.syncGroup(groupId, m);
    this.emit();
  }

  /** Keep only what I hold of a run when someone took parts of it before me. `titleOf` names the track of each run left. */
  async keepHeldParts(groupId: string, run: PartRun, plan: { titleOf: (run: PartRun) => string; color: string; unitsPerSession: number }): Promise<void> {
    const { m, siyum, view } = this.siyumOf(groupId);
    const x = this.takeAt(groupId, run);
    const lost = new Set(view.mine.find((y) => y.from === run.from && y.to === run.to)?.lost);
    const held = partsIn([run]).filter((n) => !lost.has(n));
    const firstUnlearned = run.from + this.learnedOf(siyum, x);
    await this.dropTake(groupId, x);
    // What I already learned needs no new track.
    for (const done of runsOf(held.filter((n) => n < firstUnlearned))) await this.saveTake(groupId, done, { at: x.at, learned: done.to - done.from + 1, finished: true });
    for (const left of runsOf(held.filter((n) => n >= firstUnlearned))) await this.startTake(groupId, siyum, left, x.at, { ...plan, title: plan.titleOf(left) });
    await this.syncGroup(groupId, m);
    this.emit();
  }

  /** Say that I learned all of a run I took, or take that back and follow its track again. */
  async setPartsFinished(groupId: string, run: PartRun, finished: boolean): Promise<void> {
    const { m, meta, siyum } = this.siyumOf(groupId);
    const { from, to, finished: _was, ...rest } = this.takeAt(groupId, run);
    const next = { ...rest, ...(finished ? { finished: true as const } : {}) };
    await this.saveTake(groupId, run, { ...next, learned: finished || rest.trackId ? this.learnedOf(siyum, { from, to, ...next }) : 0 });
    if (meta.mode === 'progress') await this.syncGroup(groupId, m);
    this.emit();
  }

  /** Organizer of a schedule-only group: say that a run was given to someone, that it was learned, or that it is free again. */
  async setGiven(groupId: string, run: PartRun, state: PartState): Promise<void> {
    const m = this.owner(groupId, 'parts');
    await this.changeMeta(groupId, m, (meta) => {
      if (!meta.siyum || meta.mode !== 'schedule') throw new Error('Members of this group take parts themselves');
      return { ...meta, siyum: { ...meta.siyum, given: givenWith(meta.siyum.given, run, state) } };
    });
  }

  /** Organizer: free a run a member took and will not learn, by the stamp it was taken at. */
  async releaseMemberParts(groupId: string, at: string): Promise<void> {
    const m = this.owner(groupId, 'parts');
    await this.changeMeta(groupId, m, (meta) => {
      if (!meta.siyum || meta.mode !== 'progress') throw new Error('Members of this group do not take parts themselves');
      // Only stamps still in the file need remembering.
      const present = new Set(Object.values(this.cache.get(groupId)?.doc.records ?? {}).flatMap((r) => (isSection(r) ? (r.takes ?? []).map((x) => x.at) : [])));
      return { ...meta, siyum: { ...meta.siyum, released: [...new Set([...(meta.siyum.released ?? []), at])].filter((x) => present.has(x)) } };
    });
  }

  /** Organizer: change the target date or the dedication; empty clears it. */
  async updateSiyum(groupId: string, patch: { goal: string; dedication: string }): Promise<void> {
    const m = this.owner(groupId, 'target');
    await this.changeMeta(groupId, m, (meta) => {
      if (!meta.siyum) throw new Error('This group does not divide a text');
      const { goal: _goal, dedication: _dedication, ...rest } = meta.siyum;
      const dedication = patch.dedication.trim();
      return { ...meta, siyum: { ...rest, ...(patch.goal ? { goal: patch.goal } : {}), ...(dedication ? { dedication } : {}) } };
    });
  }

  /** Answers an earlier version kept on this device alone move to the synced documents. */
  private async moveLocalAnswers(): Promise<void> {
    for (const key of await this.store.keys()) {
      if (key.startsWith('sealed:')) await this.store.delete(key);
      for (const [field, prefix] of Object.entries(LOCAL_ANSWER_PREFIXES)) {
        if (!key.startsWith(prefix)) continue;
        const groupId = key.slice(prefix.length);
        const old = answersSchema.safeParse({ [field]: await this.store.get<unknown>(key) });
        const m = this.repo.memberships()[groupId];
        if (old.success && m && !m.left) await this.saveAnswers(groupId, { ...old.data, ...definedOnly(this.answers(groupId)) });
        await this.store.delete(key);
      }
    }
  }

  private async forgetKeptPlan(groupId: string): Promise<void> {
    if (!this.keptPlans.delete(groupId)) return;
    await this.store.delete(PLAN_KEPT_PREFIX + groupId);
  }

  async createGroup(input: {
    name: string;
    displayName: string;
    /** What the group studies: one of my tracks, or a text its members divide between them. */
    trackId?: string;
    siyum?: Pick<Siyum, 'curriculum' | 'scope' | 'goal' | 'dedication'>;
    description?: string;
    /** Where the group meets online; a web address. */
    callLink?: string;
    maxMembers?: number;
    /** `schedule`: the file holds only the plan and members keep their progress private. Default `progress`. */
    mode?: GroupMode;
    /** Who may open the group: view-only in a schedule-only group, able to edit in a shared-progress one. Without it the file is shared with nobody yet. */
    access?: GroupAccess;
    /** The text of the email Drive sends to each listed account, given the new file's id and, for a signed group, the owner's key. */
    inviteMessage?: (fileId: string, ownerKey?: string) => string;
    /** `owner-only`: members' names, days and answers are sealed so only this device can read them. Shared-progress groups only. */
    visibility?: 'owner-only';
    /** Every member waits for the owner's approval, with or without a size limit. Shared-progress groups only. */
    approval?: boolean;
  }): Promise<string> {
    const track = input.trackId ? this.repo.track(input.trackId) : undefined;
    if (!track && !input.siyum) throw new Error('Track not found');
    const mode = input.mode ?? 'progress';
    if (input.visibility === 'owner-only' && mode !== 'progress') throw new Error('Only shared-progress groups can keep members\' data to the organizer');
    if (input.approval && mode !== 'progress') throw new Error('Only shared-progress groups have members to approve');
    const callLink = checkedCallLink(input.callLink);
    const id = `g_${crypto.randomUUID()}`;
    const memberId = `m_${crypto.randomUUID()}`;
    const sealKey = input.visibility === 'owner-only' ? await this.requireSealer().publicKey(id) : undefined;
    const meta: GroupMeta = {
      kind: 'meta',
      id,
      name: input.name.trim(),
      ...(input.description?.trim() ? { description: input.description.trim() } : {}),
      ...(callLink ? { callLink } : {}),
      // Nobody joins a schedule-only group in a way the file can count, so a size limit means nothing there.
      ...(mode === 'progress' && input.maxMembers ? { maxMembers: input.maxMembers } : {}),
      ...(input.siyum ? { siyum: input.siyum } : track ? { track: { title: track.title, color: track.color, schedule: sharedSchedule(track.schedule), link: track.link } } : {}),
      mode,
      ...(input.access ? { access: input.access.kind } : {}),
      hlc: this.clock.tick(),
    };
    const records: Record<string, GroupRecord> = { meta };
    let ownerKey: string | undefined;
    if (mode === 'progress') {
      // Members' progress is in the file, so every record is signed and the owner's key is pinned in the group record.
      const pub = await this.signer.publicKey(memberId);
      ownerKey = pub;
      // A limited group admits its members one by one, starting with the owner.
      const admitted = meta.maxMembers !== undefined || input.approval ? { admitted: { [memberKey(memberId)]: pub } } : {};
      records.meta = await this.signRecord(id, 'meta', memberId, { ...meta, ...admitted, ...(sealKey ? { visibility: 'owner-only' as const, sealKey } : {}), pub });
      const own = this.ownSection(input.displayName, input.siyum ? undefined : input.trackId, id, undefined);
      records[memberKey(memberId)] = sealKey
        ? await this.sealedSection(id, memberKey(memberId), memberId, sealKey, own, pub)
        : await this.signRecord(id, memberKey(memberId), memberId, { ...own, hlc: this.clock.tick(), pub });
    }
    const base = mode === 'schedule' ? SCHEDULE_GROUP_SCHEMA_VERSION : GROUP_SCHEMA_VERSION;
    const written = sealKey ? PRIVATE_GROUP_SCHEMA_VERSION : track && followsListedText(track.schedule) ? TEXT_GROUP_SCHEMA_VERSION : base;
    const calling = callLink ? CALL_LINK_GROUP_SCHEMA_VERSION : 0;
    const doc = parseGroupDoc({ schemaVersion: Math.max(written, calling, reviewsVersion(track), input.approval ? APPROVAL_GROUP_SCHEMA_VERSION : 0, input.siyum ? SIYUM_GROUP_SCHEMA_VERSION : 0), records });
    const file = await this.files.create(`Kavanu group - ${meta.name}`, doc);
    await this.repo.saveMembership(id, { driveFileId: file.id, memberId, role: 'owner', ...(track && !input.siyum ? { trackId: track.id } : {}), left: false, ...(ownerKey ? { ownerKey } : {}) });
    await this.setCache(id, { doc, version: file.version });
    // The group exists from here on, so a failure while sharing leaves it in place for the owner to retry.
    if (input.access) await this.applyAccess(file.id, input.access, mode === 'schedule' ? 'reader' : 'writer', input.inviteMessage?.(file.id, ownerKey) ?? '');
    return id;
  }

  /**
   * Make a group for one meeting. It is a signed group like a shared-progress one, so each member's
   * answer is signed with their key, but it has no study track behind it.
   */
  async createMeeting(input: {
    name: string;
    displayName: string;
    startsAt: string;
    timeZone: string;
    durationMinutes: number;
    where?: string;
    note?: string;
    /** Several candidate times (2 to `MAX_MEETING_OPTIONS`) for members to vote on; `startsAt` is then replaced by the earliest. */
    options?: string[];
    /** A meeting that repeats: `startsAt` is its first date. Not combined with `options`. */
    recurrence?: Meeting['recurrence'];
    /** A weekly meeting's own time on some weekdays (0 = Sunday), where it differs from `startsAt`'s. */
    dayStarts?: Meeting['dayStarts'];
    access?: GroupAccess;
    inviteMessage?: (fileId: string, ownerKey?: string) => string;
    /** `owner-only`: members' answers are sealed so only this device can read them. */
    visibility?: 'owner-only';
    /** Every member waits for the owner's approval. */
    approval?: boolean;
  }): Promise<string> {
    const name = input.name.trim();
    if (name.length < 1 || name.length > 80) throw new Error('A meeting name is 1 to 80 characters');
    const { options: times, ...single } = input;
    const { visibility, approval, ...forMeeting } = single;
    const meeting = parseMeeting({ ...forMeeting, ...(times ? pollFields(times) : {}) });
    const id = `g_${crypto.randomUUID()}`;
    const memberId = `m_${crypto.randomUUID()}`;
    const pub = await this.signer.publicKey(memberId);
    const sealKey = visibility === 'owner-only' ? await this.requireSealer().publicKey(id) : undefined;
    const meta: GroupMeta = { kind: 'meta', id, name, meeting, mode: 'progress', ...(input.access ? { access: input.access.kind } : {}), hlc: this.clock.tick() };
    const own = this.ownSection(input.displayName, undefined, id, undefined);
    const records: Record<string, GroupRecord> = {
      meta: await this.signRecord(id, 'meta', memberId, { ...meta, ...(approval ? { admitted: { [memberKey(memberId)]: pub } } : {}), ...(sealKey ? { visibility: 'owner-only' as const, sealKey } : {}), pub }),
      [memberKey(memberId)]: sealKey
        ? await this.sealedSection(id, memberKey(memberId), memberId, sealKey, own, pub)
        : await this.signRecord(id, memberKey(memberId), memberId, { ...own, hlc: this.clock.tick(), pub }),
    };
    if (meeting.options && (meeting.recurrence || meeting.dayStarts)) throw new Error('A meeting with times to vote on does not repeat until one is chosen');
    const repeating = meeting.recurrence || meeting.dayStarts ? RECURRING_MEETING_SCHEMA_VERSION : 0;
    const written = Math.max(repeating, sealKey ? PRIVATE_GROUP_SCHEMA_VERSION : meeting.options ? MEETING_POLL_SCHEMA_VERSION : MEETING_GROUP_SCHEMA_VERSION);
    const doc = parseGroupDoc({ schemaVersion: approval ? Math.max(written, APPROVAL_GROUP_SCHEMA_VERSION) : written, records });
    const file = await this.files.create(`Kavanu meeting - ${name}`, doc);
    await this.repo.saveMembership(id, { driveFileId: file.id, memberId, role: 'owner', left: false, ownerKey: pub });
    await this.setCache(id, { doc, version: file.version });
    if (input.access) await this.applyAccess(file.id, input.access, 'writer', input.inviteMessage?.(file.id, pub) ?? '');
    return id;
  }

  /** Owner: change when or where the meeting is. An empty `where` or `note` clears it. */
  async updateMeeting(
    groupId: string,
    patch: Partial<Pick<Meeting, 'startsAt' | 'timeZone' | 'durationMinutes'>> & { where?: string; note?: string; recurrence?: Meeting['recurrence'] | null; dayStarts?: Meeting['dayStarts'] | null },
  ): Promise<void> {
    const m = this.owner(groupId, 'meeting');
    await this.changeMeta(groupId, m, (meta) => {
      if (!meta.meeting) throw new Error('This group has no meeting');
      const { where: _where, note: _note, options, chosen, recurrence: kept, dayStarts: keptStarts, ...rest } = meta.meeting;
      const recurrence = patch.recurrence === undefined ? kept : (patch.recurrence ?? undefined);
      const dayStarts = patch.dayStarts === undefined ? keptStarts : (patch.dayStarts ?? undefined);
      const moved = patch.startsAt !== undefined && patch.startsAt !== meta.meeting.startsAt;
      if (moved && options && chosen === undefined) throw new Error('Choose a time before moving the meeting');
      // Moving a meeting whose time was chosen makes it an ordinary meeting at the new time.
      const poll = !moved ? { ...(options ? { options } : {}), ...(chosen !== undefined ? { chosen } : {}) } : {};
      const where = patch.where === undefined ? meta.meeting.where : patch.where.trim();
      const note = patch.note === undefined ? meta.meeting.note : patch.note.trim();
      const { where: _w, note: _n, recurrence: _r, dayStarts: _d, ...fields } = { ...rest, ...patch };
      return { ...meta, meeting: parseMeeting({ ...fields, ...(where ? { where } : {}), ...(note ? { note } : {}), ...poll, ...(recurrence ? { recurrence } : {}), ...(dayStarts ? { dayStarts } : {}) }) };
    });
  }

  /** Answer whether I am coming to a meeting. The answer is part of my signed section, so others see it after they sync. */
  async setRsvp(groupId: string, answer: RsvpAnswer): Promise<void> {
    if (!RSVP_ANSWERS.includes(answer)) throw new Error('An answer is yes, no or maybe');
    const m = this.repo.memberships()[groupId];
    if (!m || m.left) throw new Error('Not a member of this group');
    const meta = this.cache.get(groupId)?.doc.records.meta;
    if (meta?.kind !== 'meta' || !meta.meeting) throw new Error('This group has no meeting to answer');
    await this.saveAnswers(groupId, { rsvp: answer });
    await this.syncGroup(groupId, m);
  }

  /** Answer whether a candidate time suits me. Like an RSVP it is part of my signed section. */
  async setVote(groupId: string, optionId: string, answer: RsvpAnswer): Promise<void> {
    if (!RSVP_ANSWERS.includes(answer)) throw new Error('An answer is yes, no or maybe');
    const m = this.repo.memberships()[groupId];
    if (!m || m.left) throw new Error('Not a member of this group');
    const meta = this.cache.get(groupId)?.doc.records.meta;
    const meeting = meta?.kind === 'meta' ? meta.meeting : undefined;
    if (!meeting?.options) throw new Error('This meeting has no times to vote on');
    if (meeting.chosen !== undefined) throw new Error('A time has been chosen already');
    if (!meeting.options.some((o) => o.id === optionId)) throw new Error('That is not one of the times');
    const next = { ...votesForOptions(this.answers(groupId).votes, meeting), [optionId]: answer };
    await this.saveAnswers(groupId, { votes: next });
    await this.syncGroup(groupId, m);
  }

  /** Owner: pick the time the meeting happens at. From then on it is an ordinary meeting that members answer yes, no or maybe to. */
  async chooseTime(groupId: string, optionId: string): Promise<void> {
    const m = this.owner(groupId, 'meeting');
    await this.changeMeta(groupId, m, (meta) => {
      const option = meta.meeting?.options?.find((o) => o.id === optionId);
      if (!meta.meeting || !option) throw new Error('That is not one of the times');
      if (meta.meeting.chosen !== undefined) throw new Error('A time has been chosen already');
      return { ...meta, meeting: { ...meta.meeting, startsAt: option.startsAt, chosen: option.id } };
    });
  }

  private async applyAccess(fileId: string, access: GroupAccess, role: GroupRole, message: string): Promise<void> {
    if (access.kind === 'link') return this.files.setLinkAccess(fileId, role);
    for (const email of access.emails) await this.files.share(fileId, email, role, message);
  }

  /**
   * Read a group file before joining, to show what is being joined. With the owner's key from
   * the invitation the file must be signed by exactly that key, so a member cannot make it
   * pass for unsigned or swap in another owner.
   */
  async peek(fileId: string, ownerKey?: string): Promise<GroupPreview> {
    const doc = parseGroupDoc(await this.files.download(fileId));
    const meta = doc.records.meta;
    if (meta?.kind !== 'meta') throw new NotAGroupFileError();
    if (meta.visibility === 'owner-only' && ownerKey === undefined) throw new GroupInvitationRequiredError();
    const signed = isSigned(doc);
    // An invitation from before a handover names an earlier owner, from whom the chain of handovers must lead here.
    if (ownerKey !== undefined && meta.pub !== ownerKey && !(await this.chainLeads(meta.id, meta, ownerKey))) throw new GroupKeyMismatchError('invitation');
    const checked = signed ? await this.verified(meta.id, undefined, doc, ownerKey) : doc;
    const checkedMeta = checked.records.meta;
    if (isOwnerOnly(checkedMeta) && isRolledBack(checkedMeta, checked)) throw new GroupStaleError();
    const memberCount = checkedMeta?.kind === 'meta' ? countedMembers(checkedMeta, checked) : 0;
    return {
      id: meta.id,
      name: meta.name,
      description: meta.description,
      callLink: meta.callLink,
      maxMembers: meta.maxMembers,
      track: meta.track,
      meeting: meta.meeting,
      siyum: meta.siyum,
      mode: meta.mode,
      visibility: meta.visibility ?? 'members',
      ...(meta.pub ? { ownerKey: meta.pub } : {}),
      signed,
      memberCount,
      approval: checkedMeta?.kind === 'meta' && needsApproval(checkedMeta),
    };
  }

  /** `trackId: null` adopts the group's track as a new local track. */
  async joinGroup(input: { fileId: string; displayName: string; trackId: string | null; ownerKey?: string; switchFile?: boolean; contact?: string }): Promise<string> {
    const known = Object.values(this.repo.memberships()).find((x) => !x.left && x.driveFileId === input.fileId);
    const info = await this.peek(input.fileId, input.ownerKey ?? known?.ownerKey);
    const existing = this.repo.memberships()[info.id];
    const rejoining = existing !== undefined && !existing.left;
    // A copy of the file with the same signed records would otherwise take a member away from the real group.
    if (rejoining && existing.driveFileId !== input.fileId && !input.switchFile) throw new GroupFileChangedError();
    // The owner this group was joined with must lead to this file's owner, directly or through handovers.
    if (existing?.ownerKey !== undefined && existing.ownerKey !== info.ownerKey) {
      await this.peek(input.fileId, existing.ownerKey).catch((err: unknown) => {
        throw err instanceof GroupKeyMismatchError ? new GroupKeyMismatchError('membership') : err;
      });
    }
    if (info.visibility === 'owner-only') this.requireSealer();
    if (!rejoining && info.mode === 'progress' && info.maxMembers !== undefined && info.memberCount >= info.maxMembers) throw new GroupFullError();
    const trackId = info.track ? (input.trackId ?? (await this.adoptTrack(info.track))) : undefined;
    if (info.mode === 'progress') await this.repo.setSetting('displayName', input.displayName);
    const contact = info.approval ? input.contact?.trim() : undefined;
    if (contact) {
      await this.saveAnswers(info.id, { contact });
    }
    await this.repo.saveMembership(info.id, {
      driveFileId: input.fileId,
      // Rejoining keeps the same section instead of creating a second one. After leaving a signed
      // group the section is marked as left, so coming back starts a new one with a new key.
      memberId: (info.signed ? (rejoining ? existing.memberId : undefined) : existing?.memberId) ?? `m_${crypto.randomUUID()}`,
      role: existing?.role ?? 'member',
      ...(trackId ? { trackId } : {}),
      left: false,
      ...(info.ownerKey ? { ownerKey: info.ownerKey } : {}),
    });
    await this.sync();
    return info.id;
  }

  /** The group's track as a new one of mine. The group may have begun long ago; I begin today. */
  private async adoptTrack(track: TrackTemplate): Promise<string> {
    const { id } = await this.repo.saveTrack({ ...track, schedule: sharedSchedule(track.schedule), reminders: [], archived: false });
    await this.repo.setAdopted(id, this.today());
    return id;
  }

  /**
   * For a member whose signing key is on another device: leave, then join the same file again with
   * this device's own key. The old section stays in the file until its owner removes it.
   */
  async rejoinGroup(groupId: string, displayName: string): Promise<void> {
    const m = this.repo.memberships()[groupId];
    if (!m) throw new Error('Not a member of this group');
    if (m.role === 'owner') throw new OwnerCannotRejoinError();
    await this.leaveGroup(groupId);
    await this.joinGroup({ fileId: m.driveFileId, displayName, trackId: m.trackId ?? null, ...(m.ownerKey ? { ownerKey: m.ownerKey } : {}) });
  }

  /**
   * Leave locally whatever happens; `withdrawn` says whether my days, contact and answers were also taken out of the
   * shared file. It is false when the file cannot be reached or my section's key is on another
   * device, so the person can be told their days are still there.
   */
  async leaveGroup(groupId: string): Promise<{ withdrawn: boolean }> {
    const m = this.repo.memberships()[groupId];
    if (!m) return { withdrawn: true };
    const cached = this.cache.get(groupId);
    const mine = cached?.doc.records[memberKey(m.memberId)];
    let withdrawn = !(cached && isSection(mine));
    if (cached && isSection(mine)) {
      try {
        const record = await this.leftSection(groupId, m, cached.doc, mine);
        await this.files.update(m.driveFileId, { ...cached.doc, records: { ...cached.doc.records, [memberKey(m.memberId)]: record } });
        withdrawn = true;
      } catch {
        // File gone, access revoked, or the key is on another device: reported through `withdrawn`.
      }
    }
    await this.repo.saveMembership(groupId, { ...m, left: true });
    this.cache.delete(groupId);
    await this.store.delete(CACHE_PREFIX + groupId);
    await this.forgetSealed(groupId);
    await this.forgetAnswers(groupId);
    await this.forgetTakes(groupId);
    await this.store.delete(REKEY_PREFIX + groupId);
    this.emit();
    return { withdrawn };
  }

  /** My section as it stays in the file once I leave: built from nothing rather than from the old one, so a field added to sections later is not left behind. */
  private async leftSection(groupId: string, m: Membership, doc: GroupDoc, mine: Section): Promise<Section> {
    const key = memberKey(m.memberId);
    const meta = doc.records.meta;
    // Parts I learned stay learned for the group; the rest of what I took is free again.
    const learned = this.publishedTakes(groupId, meta?.kind === 'meta' ? meta.siyum : undefined).flatMap((x) => (x.learned > 0 ? [{ ...x, to: x.from + x.learned - 1 }] : []));
    const gone = { kind: 'member' as const, displayName: 'Member', recent: {}, left: true, ...(learned.length ? { takes: learned } : {}) };
    // A sealed section keeps nothing else of mine: it is sealed again with only the fact that I left.
    if (isOwnerOnly(meta)) return this.sealedSection(groupId, key, m.memberId, meta.sealKey, gone, await this.existingKey(m.memberId));
    const left: GroupMember = { ...gone, ...(mine.kind === 'member' ? { displayName: mine.displayName } : {}), ...(mine.pub ? { pub: mine.pub } : {}), hlc: this.clock.tick() };
    return isSigned(doc) ? this.signRecord(groupId, key, m.memberId, left) : left;
  }

  /** Forget a group locally (used after the owner deletes its file). */
  async forgetGroup(groupId: string): Promise<void> {
    const m = this.repo.memberships()[groupId];
    if (m) await this.repo.saveMembership(groupId, { ...m, left: true });
    this.cache.delete(groupId);
    await this.store.delete(CACHE_PREFIX + groupId);
    await this.forgetSealed(groupId);
    await this.forgetAnswers(groupId);
    await this.forgetTakes(groupId);
    this.emit();
  }

  sync(): Promise<void> {
    this.inFlight ??= this.run().finally(() => {
      this.inFlight = null;
    });
    return this.inFlight;
  }

  /** Whether my signing keys in Drive are encrypted with a passphrase. */
  keyLock(): Promise<KeyLock> {
    return this.signer.keyLock();
  }

  /** Encrypt my signing keys in Drive with a passphrase. On a locked device this gives up the keys only the lost passphrase opens. */
  async protectKeys(passphrase: string): Promise<void> {
    await this.signer.protectKeys(passphrase);
    this.emit();
  }

  /** Give this device the passphrase set on another. @throws WrongPassphraseError */
  async unlockKeys(passphrase: string): Promise<void> {
    await this.signer.unlockKeys(passphrase);
    await this.sync();
    this.emit();
  }

  // ---- internals ---------------------------------------------------------

  private async run(): Promise<void> {
    await this.signer.lockReadableKeys();
    for (const [id, m] of Object.entries(this.repo.memberships())) {
      if (m.left) continue;
      try {
        await this.syncGroup(id, m);
      } catch (err) {
        const cached = this.cache.get(id);
        const error = err instanceof Error ? err.message : String(err);
        const errorCode = err instanceof SigningKeyMissingError ? ('signingKeyMissing' as const) : err instanceof KeysLockedError ? ('keysLocked' as const) : undefined;
        this.failures.set(id, err);
        if (cached) await this.setCache(id, { doc: cached.doc, version: cached.version, error, ...(errorCode ? { errorCode } : {}) });
      }
    }
  }

  private async syncGroup(id: string, membership: Membership): Promise<void> {
    let m = membership;
    const cached = this.cache.get(id);
    const divided = cached?.doc.records.meta;
    if (divided?.kind === 'meta' && divided.siyum) await this.noteLearned(id, divided.siyum);
    const version = await this.files.version(m.driveFileId);
    // A schedule-only group is read, never written: members keep their progress to themselves.
    if (cached && isSchedule(cached.doc) && cached.version === version) {
      if (cached.error) await this.setCache(id, { doc: cached.doc, version });
      return;
    }

    const displayName = this.repo.setting<string>('displayName', '') || 'Member';
    let mine = this.projection(displayName, m.trackId, id, cachedMeeting(cached?.doc));
    let key = memberKey(m.memberId);
    if (cached && !isSchedule(cached.doc) && cached.version === version && (await this.mineUpToDate(id, m, cached.doc, mine)) && (await this.ownsSection(cached.doc, m.memberId)) && !(await this.keysNeedWork(id, m, cached.doc)) && !this.mustOpen(id, m, cached.doc)) {
      if (cached.error) await this.setCache(id, { doc: cached.doc, version });
      return;
    }

    const downloaded = parseGroupDoc(await this.files.download(m.driveFileId));
    const knownUnsigned = cached !== undefined && !isSigned(cached.doc);
    // A membership without an owner key was made while the group was unsigned. Anyone with the file can
    // sign a group record, so only the owner's invitation can vouch for a signature there, whether or
    // not this device has a copy of the group yet.
    if (m.ownerKey === undefined && isSigned(downloaded)) throw new GroupUpgradedError();
    // Once a group is known to be signed it stays so, whatever a later copy of the file claims.
    const signed = m.ownerKey !== undefined || isSigned(cached?.doc ?? downloaded);
    // An unsigned copy says nothing a signed group can rely on: start from the file, checked against the owner key.
    const known = signed && knownUnsigned ? undefined : cached?.doc;
    const { doc: remote, rejected } = this.admit(signed ? await this.verified(id, known, downloaded, m.ownerKey) : withoutSealed(downloaded));
    // A rejected record stays in the file as it is, unless it is in my own section: writing our older
    // copy over another member's would only be undone by their next sync, round after round.
    const keepInFile = Object.fromEntries(Object.entries(rejected).filter(([k]) => k !== key));
    const merged = mergeDocs(known ?? { schemaVersion: SCHEMA_VERSION, records: {} }, remote);
    let doc = merged.merged;
    if (isSchedule(remote)) {
      await this.setCache(id, { doc, version });
      return;
    }
    // The group shows even if my own section then cannot be signed here.
    if (!cached) await this.setCache(id, { doc, version });
    let mustPush = Object.entries(doc.records).some(([k, rec]) => !(k in keepInFile) && remote.records[k]?.hlc !== rec.hlc);

    // After a handover the group record carries the new owner's key: follow it, and with it who owns the group.
    let meta = doc.records.meta;
    if (signed && meta?.kind === 'meta' && meta.pub !== undefined && (meta.pub !== m.ownerKey || this.ownsUnderAnotherId(m, meta.pub))) m = await this.repin(id, m, meta.pub);
    if (signed && meta?.kind === 'meta') {
      const step = await this.handoverStep(id, m, doc, meta);
      // An owner's app approves everyone already in a limited group made before approvals.
      const grandfather = m.role === 'owner' && meta.mode === 'progress' && meta.maxMembers !== undefined && meta.admitted === undefined;
      if (step || grandfather) {
        const base = step ?? meta;
        const admitted = grandfather
          ? Object.fromEntries(Object.entries(doc.records).flatMap(([k, r]) => (r.kind === 'member' && !r.left && r.pub !== undefined ? [[k, r.pub]] : [])))
          : base.admitted;
        const { sig: _sig, ...unsigned } = base;
        const next = await this.signRecord(id, 'meta', m.memberId, { ...unsigned, ...(admitted ? { admitted } : {}), hlc: this.clock.tick() });
        doc = parseGroupDoc({ schemaVersion: Math.max(doc.schemaVersion, GROUP_SCHEMA_VERSION), records: { ...doc.records, meta: next } });
        mustPush = true;
        meta = next;
        if (next.pub !== undefined && next.pub !== m.ownerKey) m = await this.repin(id, m, next.pub);
      }
    }

    const rekeyed = signed && meta?.kind === 'meta' ? await this.rekey(id, m, doc, meta) : null;
    if (rekeyed) {
      ({ m, doc, meta } = rekeyed);
      mustPush = true;
    }
    key = memberKey(m.memberId);

    // My section is derived from my private progress; whatever the file says, republish the truth.
    // Projected again: the handover step may have settled my acceptance.
    mine = this.projection(displayName, m.trackId, id, cachedMeeting(doc));
    const existing = doc.records[key];
    const pub = signed ? await this.ownKey(id, doc, version, m.memberId) : undefined;
    if (isOwnerOnly(meta)) {
      if (pub === undefined) throw new Error('An owner-only group is always signed');
      if (!(await this.mineUpToDate(id, m, doc, mine))) {
        doc = { ...doc, records: { ...doc.records, [key]: await this.sealedSection(id, key, m.memberId, meta.sealKey, mine, pub) } };
        mustPush = true;
      }
    } else if (!sameContent(existing, mine) || (signed && (existing?.kind === 'member' ? existing.pub : undefined) !== pub)) {
      const section = { ...mine, ...(pub ? { pub } : {}), hlc: this.clock.tick() };
      doc = { ...doc, records: { ...doc.records, [key]: signed ? await this.signRecord(id, key, m.memberId, section) : section } };
      mustPush = true;
    }
    await this.openSections(id, m, doc);

    let newVersion = version;
    if (mustPush) newVersion = (await this.files.update(m.driveFileId, { ...doc, records: { ...doc.records, ...keepInFile } })).version;
    await this.setCache(id, { doc, version: newVersion });
    // Only now: had the upload failed, the file would still name the old key. If this save is lost, `ownsUnderAnotherId` puts it right.
    if (rekeyed) {
      const { hlc: _hlc, ...fields } = m;
      await this.repo.saveMembership(id, fields);
      await this.store.delete(REKEY_PREFIX + id);
    }
  }

  /** I hold the group's owner key in my backup, but this membership does not say so: another device of mine replaced the key. */
  private ownsUnderAnotherId(m: Membership, ownerPub: string): boolean {
    const keyId = this.signer.keyIdOf(ownerPub);
    return keyId !== undefined && (keyId !== m.memberId || m.role !== 'owner');
  }

  /** The organizer's device opens members' sections when it reads the file, and keeps them in memory only: after a restart it has none to show until then. */
  private mustOpen(id: string, m: Membership, doc: GroupDoc): boolean {
    return m.role === 'owner' && isOwnerOnly(doc.records.meta) && !this.opened.has(id);
  }

  private async keysNeedWork(groupId: string, m: Membership, doc: GroupDoc): Promise<boolean> {
    const meta = doc.records.meta;
    if (meta?.kind !== 'meta' || meta.pub === undefined) return false;
    return this.ownsUnderAnotherId(m, meta.pub) || (await this.replacementId(groupId, m, meta)) !== undefined;
  }

  /**
   * An owner's key made before keys were backed up cannot leave the device that holds it. Its replacement
   * is made first and used only once it is in Drive, so no device can lose the group in between.
   */
  private async replacementId(groupId: string, m: Membership, meta: GroupMeta): Promise<string | undefined> {
    if (m.role !== 'owner' || meta.successor || owners(meta).length >= MAX_OWNERS) return undefined;
    if (this.signer.backupState(m.memberId) !== 'none' || meta.pub !== (await this.signer.existingPublicKey(m.memberId))) return undefined;
    if ((await this.signer.keyLock()) === 'locked') return undefined;
    const noted = await this.store.get<unknown>(REKEY_PREFIX + groupId);
    const next = typeof noted === 'string' ? noted : `m_${crypto.randomUUID()}`;
    if (next !== noted) {
      await this.signer.publicKey(next);
      await this.store.set(REKEY_PREFIX + groupId, next);
    }
    return this.signer.backupState(next) === 'saved' ? next : undefined;
  }

  /** Hand the group over from my device-only key to my backed-up one, by the same signed chain as a handover to another member. */
  private async rekey(groupId: string, m: Membership, doc: GroupDoc, meta: GroupMeta): Promise<{ m: Membership; doc: GroupDoc; meta: GroupMeta } | null> {
    const next = await this.replacementId(groupId, m, meta);
    if (next === undefined) return null;
    const pub = await this.signer.publicKey(next);
    const chain = owners(meta);
    const link = await this.signer.sign(m.memberId, chainMessage(groupId, chain.length, pub));
    const { [memberKey(m.memberId)]: _old, ...admitted } = meta.admitted ?? {};
    const { sig: _sig, ...unsigned } = meta;
    const signedMeta = await this.signRecord<GroupMeta>(groupId, 'meta', next, {
      ...unsigned,
      ...(meta.admitted ? { admitted: { ...admitted, [memberKey(next)]: pub } } : {}),
      pub,
      chain: [...chain, { pub, sig: link }],
      hlc: this.clock.tick(),
    });
    const old = doc.records[memberKey(m.memberId)];
    const records = { ...doc.records, meta: signedMeta, ...(isSection(old) ? { [memberKey(m.memberId)]: await this.leftSection(groupId, m, doc, old) } : {}) };
    return { m: { ...m, memberId: next, ownerKey: pub }, doc: parseGroupDoc({ schemaVersion: Math.max(doc.schemaVersion, GROUP_SCHEMA_VERSION), records }), meta: signedMeta };
  }

  /** Whether my section in `doc` is one this device can keep up to date: it is unsigned, or it carries this device's key. */
  private async ownsSection(doc: GroupDoc, memberId: string): Promise<boolean> {
    if (!isSigned(doc)) return true;
    const section = doc.records[memberKey(memberId)];
    return section?.pub !== undefined && section.pub === (await this.signer.existingPublicKey(memberId));
  }

  /**
   * This device's public key for my section. A section that already names a key this device
   * does not hold was made on another device, and writing over it would only be rejected.
   */
  private async ownKey(groupId: string, doc: GroupDoc, version: string, memberId: string): Promise<string> {
    if ((await this.signer.existingPublicKey(memberId)) === undefined && doc.records[memberKey(memberId)]?.pub !== undefined) {
      await this.setCache(groupId, { doc, version });
      throw new SigningKeyMissingError();
    }
    return this.signer.publicKey(memberId);
  }

  private async signRecord<T extends GroupRecord>(groupId: string, key: string, keyId: string, record: T): Promise<T> {
    return { ...record, sig: await this.signer.sign(keyId, recordMessage(groupId, key, record)) };
  }

  /**
   * Only the records of a signed file whose signature checks and whose key is the one already
   * known for that place in the file. The first key seen for a place is trusted; after that a
   * different key is a forgery. The others are left out, so the merge keeps the copy we have.
   */
  private async verified(groupId: string, known: GroupDoc | undefined, doc: GroupDoc, ownerKey?: string): Promise<GroupDoc> {
    const records: Record<string, GroupRecord> = {};
    for (const [key, rec] of Object.entries(doc.records)) {
      // The group record must carry the owner's key from the invitation when this device has it.
      const knownMeta = known?.records.meta;
      const approvedKey = knownMeta?.kind === 'meta' ? knownMeta.admitted?.[key] : undefined;
      const pinned = known?.records[key]?.pub ?? (key === 'meta' ? ownerKey : approvedKey);
      if (await this.trusted(groupId, key, rec, pinned)) records[key] = rec;
    }
    // A section's shape follows the group's visibility, as its owner-signed group record says: nothing else has a place in the file.
    const groupRecord = records.meta ?? known?.records.meta;
    const ownerOnly = isOwnerOnly(groupRecord);
    for (const [key, rec] of Object.entries(records)) if (ownerOnly ? rec.kind === 'member' : rec.kind === 'sealedMember') delete records[key];
    // A copy with no trustworthy group record is only fatal when we have no earlier copy to keep.
    if (records.meta?.kind !== 'meta' && known?.records.meta === undefined) throw new GroupVerificationError();
    return { ...doc, records };
  }

  private async trusted(groupId: string, key: string, rec: GroupRecord, pinned: string | undefined): Promise<boolean> {
    const placedRight = key === 'meta' ? rec.kind === 'meta' : key.startsWith('member:') && isSection(rec);
    if (!placedRight || rec.pub === undefined || rec.sig === undefined) return false;
    // A group record under a new key is accepted only with the pinned owner's signed handover to it.
    if (pinned !== undefined && pinned !== rec.pub && !(rec.kind === 'meta' && (await this.chainLeads(groupId, rec, pinned)))) return false;
    return this.signer.verify(rec.pub, recordMessage(groupId, key, rec), rec.sig);
  }

  /**
   * Whether this group record's chain of owners runs from `from` to the record's own key, each
   * handover signed by the owner before. A handover is signed only once the new owner accepted,
   * so nothing an offer leaves behind can be used to take a group over.
   */
  private async chainLeads(groupId: string, meta: GroupMeta, from: string): Promise<boolean> {
    const chain = owners(meta);
    const start = chain.findIndex((o) => o.pub === from);
    if (start < 0 || chain.at(-1)?.pub !== meta.pub) return false;
    for (let i = start + 1; i < chain.length; i++) {
      const [prev, next] = [chain[i - 1], chain[i]];
      if (!prev || !next?.sig || !(await this.signer.verify(prev.pub, chainMessage(groupId, i, next.pub), next.sig))) return false;
    }
    return true;
  }

  /** Follow the group to the owner key `pub`; this device owns the group when `pub` is its own key. */
  private async repin(groupId: string, m: Membership, pub: string): Promise<Membership> {
    const memberId = this.signer.keyIdOf(pub) ?? m.memberId;
    const role = pub === (await this.signer.existingPublicKey(memberId)) ? 'owner' : 'member';
    // No longer the organizer: the key members sealed to goes, so what was sealed to it cannot be read from here, including in Drive's old revisions.
    if (m.role === 'owner' && role === 'member') await this.sealer?.forget(groupId);
    const { hlc: _hlc, ...fields } = m;
    await this.repo.saveMembership(groupId, { ...fields, memberId, ownerKey: pub, role });
    return this.repo.memberships()[groupId] ?? m;
  }

  /** My membership in a signed group I own, with a fresh copy of its file. */
  private async owned(groupId: string): Promise<{ m: Membership; doc: GroupDoc; meta: GroupMeta }> {
    const before = this.repo.memberships()[groupId];
    if (!before || before.left) throw new Error('Not a member of this group');
    if (before.role !== 'owner') throw new Error('Only the owner can do this');
    const fresh = await this.freshSigned(groupId, before);
    // The sync may have shown that the group changed hands.
    const m = this.repo.memberships()[groupId];
    if (!m || m.role !== 'owner' || fresh.meta.pub !== m.ownerKey) throw new Error('Only the owner can do this');
    return { m, ...fresh };
  }

  private async freshSigned(groupId: string, m: Membership): Promise<{ doc: GroupDoc; meta: GroupMeta }> {
    await this.syncGroup(groupId, m);
    const doc = this.cache.get(groupId)?.doc;
    const meta = doc?.records.meta;
    if (!doc || meta?.kind !== 'meta' || !isSigned(doc)) throw new Error('This group does not sign its entries');
    return { doc, meta };
  }

  /** Sign a new group record with my key and write it, at the version that understands its fields. */
  private async writeMeta(groupId: string, m: Membership, doc: GroupDoc, meta: GroupMeta): Promise<void> {
    const { sig: _sig, ...unsigned } = meta;
    if (unsigned.pub !== (await this.signer.existingPublicKey(m.memberId))) throw new Error('Only the owner can do this');
    const next = await this.signRecord(groupId, 'meta', m.memberId, { ...unsigned, hlc: this.clock.tick() });
    // Validated before upload: a file this app cannot read back would lock every member out.
    const written = next.track && followsListedText(next.track.schedule) ? TEXT_GROUP_SCHEMA_VERSION : next.removed?.length ? REMOVAL_GROUP_SCHEMA_VERSION : GROUP_SCHEMA_VERSION;
    const approving = next.admitted !== undefined && next.maxMembers === undefined ? APPROVAL_GROUP_SCHEMA_VERSION : 0;
    const repeating = next.meeting?.recurrence || next.meeting?.dayStarts ? RECURRING_MEETING_SCHEMA_VERSION : 0;
    const calling = next.callLink ? CALL_LINK_GROUP_SCHEMA_VERSION : 0;
    const updated = parseGroupDoc({ schemaVersion: Math.max(doc.schemaVersion, written, approving, repeating, calling, reviewsVersion(next.track)), records: { ...doc.records, meta: next } });
    const { version } = await this.files.update(m.driveFileId, updated);
    await this.setCache(groupId, { doc: updated, version });
  }

  /** Owner of a group with a size limit: let a waiting member in. */
  async approveMember(groupId: string, memberId: string): Promise<void> {
    const { m, doc, meta } = await this.owned(groupId);
    if (!needsApproval(meta)) return;
    const key = memberKey(memberId);
    const rec = doc.records[key];
    if (!isSection(rec) || rec.left || rec.pub === undefined) throw new Error('This member is not waiting to join');
    if (meta.maxMembers !== undefined && countedMembers(meta, doc) >= meta.maxMembers) throw new GroupFullError();
    await this.writeMeta(groupId, m, doc, { ...meta, admitted: { ...meta.admitted, [key]: rec.pub } });
  }

  /**
   * Owner: offer the group to another member. Nothing is signed yet: once they accept, this
   * device signs the handover on its next sync, and until then the offer can be withdrawn.
   */
  async offerOwnership(groupId: string, memberId: string): Promise<void> {
    const { m, doc, meta } = await this.owned(groupId);
    const key = memberKey(memberId);
    const rec = doc.records[key];
    if (memberId === m.memberId || !isSection(rec) || rec.left || rec.pub === undefined || !counts(meta, key, rec)) throw new Error('Choose another member of this group');
    if (owners(meta).length >= MAX_OWNERS) throw new Error('This group has changed hands too many times to hand over again');
    await this.writeMeta(groupId, m, doc, { ...meta, successor: { key, pub: rec.pub, at: this.clock.tick() } });
  }

  async withdrawOwnershipOffer(groupId: string): Promise<void> {
    const { m, doc, meta } = await this.owned(groupId);
    // Once signed the link is in the file for the member to use: too late to take back.
    if (meta.successor?.link !== undefined) throw new Error('The member already accepted, and the handover is signed');
    const { successor: _successor, ...rest } = meta;
    await this.writeMeta(groupId, m, doc, rest);
  }

  /** Accept the owner's offer of a group. I become the owner once the owner's app has signed the handover. */
  async acceptOwnership(groupId: string): Promise<void> {
    const m = this.repo.memberships()[groupId];
    if (!m || m.left) throw new Error('Not a member of this group');
    const { meta } = await this.freshSigned(groupId, m);
    const offer = meta.successor;
    if (!offer || offer.key !== memberKey(m.memberId) || offer.pub !== (await this.signer.existingPublicKey(m.memberId))) throw new Error('This group was not offered to you');
    await this.saveAnswers(groupId, { takeOver: offer.at });
    await this.syncGroup(groupId, m);
  }

  /**
   * Organizer of an owner-only group: replace the key members seal to by one that is backed up under
   * `passphrase`. A key made without a passphrase cannot leave its device, so members seal again to the
   * new one on their next sync; until then what they sealed before shows as unreadable.
   */
  async backUpSealingKey(groupId: string, passphrase: string): Promise<void> {
    const { m, doc, meta } = await this.owned(groupId);
    if (!isOwnerOnly(meta)) throw new Error('Only a group whose data is sealed to the organizer has a sealing key');
    const sealer = this.requireSealer();
    const sealKey = await sealer.prepareBackedUp(groupId, passphrase);
    await this.writeMeta(groupId, m, doc, { ...meta, sealKey });
    await sealer.adoptPrepared(groupId, sealKey);
    await this.syncGroup(groupId, m);
  }

  /** Organizer on another device: bring the backed-up sealing key here. @throws WrongPassphraseError */
  async unlockSealingKey(groupId: string, passphrase: string): Promise<void> {
    const m = this.owner(groupId, 'members\' data');
    const meta = this.cache.get(groupId)?.doc.records.meta;
    if (!isOwnerOnly(meta)) throw new Error('Only a group whose data is sealed to the organizer has a sealing key');
    await this.requireSealer().unlock(groupId, meta.sealKey, passphrase);
    this.opened.delete(groupId);
    await this.syncGroup(groupId, m);
    this.emit();
  }

  private async forgetTakeover(groupId: string): Promise<void> {
    if (this.answers(groupId).takeOver !== undefined) await this.saveAnswers(groupId, { takeOver: undefined });
  }

  /**
   * The handover steps a sync carries out, as an updated group record or `null`: an owner signs the
   * handover once the chosen member accepted; that member then takes the group over under their key.
   */
  private async handoverStep(groupId: string, m: Membership, doc: GroupDoc, meta: GroupMeta): Promise<GroupMeta | null> {
    const offer = meta.successor;
    const mine = await this.signer.existingPublicKey(m.memberId);
    if (!offer || offer.key !== memberKey(m.memberId) || offer.pub !== mine || this.answers(groupId).takeOver !== offer.at) await this.forgetTakeover(groupId);
    if (!offer || meta.pub === undefined) return null;
    const chain = owners(meta);
    const index = chain.length;
    if (m.role === 'owner' && offer.link === undefined) {
      const section = doc.records[offer.key];
      // Only an acceptance of this very offer counts, not one left over from an earlier one.
      if (!isSection(section) || section.takeOver !== offer.at || section.pub !== offer.pub) return null;
      return { ...meta, successor: { ...offer, link: await this.signer.sign(m.memberId, chainMessage(groupId, index, offer.pub)) } };
    }
    if (offer.key === memberKey(m.memberId) && offer.pub === mine && offer.link !== undefined) {
      if (!(await this.signer.verify(meta.pub, chainMessage(groupId, index, offer.pub), offer.link))) return null;
      const { successor: _successor, ...rest } = meta;
      await this.forgetTakeover(groupId);
      // The members seal to whoever organizes: the new owner's own key replaces the old one, and members seal again on their next sync.
      const sealKey = isOwnerOnly(meta) ? await this.requireSealer().publicKey(groupId) : undefined;
      return { ...rest, ...(sealKey ? { sealKey } : {}), pub: offer.pub, chain: [...chain, { pub: offer.pub, sig: offer.link }] };
    }
    return null;
  }

  /**
   * Put a group file back from this device's copy. `overwrite` rewrites the existing file; if it
   * cannot be reached that fails and nothing is created. `recreate` makes a new file in the same
   * group for when the old one is gone, and the owner then shares the new link.
   */
  async restoreGroup(groupId: string, how: 'overwrite' | 'recreate'): Promise<{ driveFileId: string }> {
    const m = this.repo.memberships()[groupId];
    if (!m || m.left) throw new Error('Not a member of this group');
    if (m.role !== 'owner') throw new Error('Only the owner can restore the group file');
    const cached = this.cache.get(groupId);
    const meta = cached?.doc.records.meta;
    if (!cached || meta?.kind !== 'meta') throw new Error('This device has no copy of the group file');
    if (how === 'overwrite') {
      const { version } = await this.files.update(m.driveFileId, cached.doc);
      await this.setCache(groupId, { doc: cached.doc, version });
      return { driveFileId: m.driveFileId };
    }
    const file = await this.files.create(`Kavanu group - ${meta.name}`, cached.doc);
    await this.repo.saveMembership(groupId, { ...m, driveFileId: file.id });
    await this.setCache(groupId, { doc: cached.doc, version: file.version });
    if (meta.access === 'link') await this.files.setLinkAccess(file.id, meta.mode === 'schedule' ? 'reader' : 'writer');
    return { driveFileId: file.id };
  }

  /**
   * Stamps in a shared file come from other people. One far in the future would
   * win every merge forever, so leave that record out of the merge (our copy is what we show);
   * otherwise advance the group clock past it so that our own next write sorts later.
   * Dropping rather than failing matters: a member can sign their own section with
   * any stamp, and must not be able to stop everyone else's sync that way.
   */
  private admit(doc: GroupDoc): { doc: GroupDoc; rejected: Record<string, GroupRecord> } {
    const limit = Date.now() + 86_400_000;
    const records: Record<string, GroupRecord> = {};
    const rejected: Record<string, GroupRecord> = {};
    for (const [key, rec] of Object.entries(doc.records)) {
      const { ms } = parseHlc(rec.hlc);
      if (!Number.isFinite(ms) || ms > limit) {
        rejected[key] = rec;
        continue;
      }
      this.clock.observe(rec.hlc);
      records[key] = rec;
    }
    return { doc: { ...doc, records }, rejected };
  }

  private projection(displayName: string, trackId: string | undefined, groupId: string, meeting: Meeting | undefined): Omit<GroupMember, 'hlc'> & { hlc: string } {
    return { ...this.ownSection(displayName, trackId, groupId, meeting), hlc: this.clock.tick() };
  }

  /** My section's content, derived from my private progress. */
  private ownSection(displayName: string, trackId: string | undefined, groupId: string, meeting: Meeting | undefined): Omit<GroupMember, 'hlc'> {
    const recent: Record<string, true> = {};
    const today = this.today();
    // Votes for times that are no longer options are dead weight in a shared file.
    const { rsvp, contact, votes: given, takeOver } = this.answers(groupId);
    const votes = votesForOptions(given, meeting);
    const meta = this.cache.get(groupId)?.doc.records.meta;
    const taken = this.publishedTakes(groupId, meta?.kind === 'meta' ? meta.siyum : undefined);
    for (let i = GROUP_WINDOW_DAYS - 1; i >= 0; i--) {
      const date = addDays(today, -i);
      if (trackId && this.repo.isDone(trackId, date)) recent[date] = true;
    }
    return {
      kind: 'member',
      displayName: displayName.trim().slice(0, 60) || 'Member',
      recent,
      left: false,
      ...(contact ? { contact } : {}),
      ...(rsvp ? { rsvp } : {}),
      ...(Object.keys(votes).length ? { votes } : {}),
      ...(takeOver ? { takeOver } : {}),
      ...(taken.length ? { takes: taken } : {}),
    };
  }

  /** My signing key on this device; a section made on another device cannot be changed from here. */
  private async existingKey(memberId: string): Promise<string> {
    const key = await this.signer.existingPublicKey(memberId);
    if (key === undefined) throw new SigningKeyMissingError();
    return key;
  }

  private requireSealer(): GroupSealer {
    if (!this.sealer) throw new Error('This device cannot seal data for the organizer of an owner-only group');
    return this.sealer;
  }

  /**
   * My section of an owner-only group: my data sealed to the organizer's key, signed with my key.
   * `left`, `takeOver` and the signing key stay in the clear: the owner's checks need them.
   */
  private async sealedSection(groupId: string, key: string, memberId: string, sealKey: string, plain: Omit<GroupMember, 'hlc'>, pub: string): Promise<SealedGroupMember> {
    const payload = canonicalJson(sealedPayloadOf(plain));
    const sealed = await this.requireSealer().seal(sealKey, `${groupId}|${key}`, padded(payload));
    const section = await this.signRecord<SealedGroupMember>(groupId, key, memberId, {
      kind: 'sealedMember',
      sealed,
      to: sealKey,
      ...(plain.takes ? { takes: plain.takes } : {}),
      left: plain.left,
      ...(plain.takeOver ? { takeOver: plain.takeOver } : {}),
      pub,
      hlc: this.clock.tick(),
    });
    const note = { digest: await digestOf([payload, plain.left, plain.takeOver ?? null, ...(plain.takes ? [plain.takes] : [])]), hlc: section.hlc };
    await this.repo.setManifestValue(`sealed:${groupId}`, note);
    return section;
  }

  /** Whether my section in `doc` already holds `mine`, sealed to the group's current key and signed with this device's key. */
  private async mineUpToDate(id: string, m: Membership, doc: GroupDoc, mine: Omit<GroupMember, 'hlc'>): Promise<boolean> {
    const meta = doc.records.meta;
    const existing = doc.records[memberKey(m.memberId)];
    if (!isOwnerOnly(meta)) return sameContent(existing, mine);
    const saved = sealedNoteSchema.safeParse(this.repo.manifestValue(`sealed:${id}`));
    const note = saved.success ? saved.data : undefined;
    const digest = await digestOf([canonicalJson(sealedPayloadOf(mine)), mine.left, mine.takeOver ?? null, ...(mine.takes ? [mine.takes] : [])]);
    return (
      existing?.kind === 'sealedMember' &&
      existing.to === meta.sealKey &&
      existing.pub === (await this.signer.existingPublicKey(m.memberId)) &&
      note?.hlc === existing.hlc &&
      note.digest === digest
    );
  }

  /** The organizer's device: open every other member's section with the sealing key kept here. A section that will not open is shown as unreadable. */
  private async openSections(id: string, m: Membership, doc: GroupDoc): Promise<void> {
    const meta = doc.records.meta;
    if (!isOwnerOnly(meta) || m.role !== 'owner' || !this.sealer) {
      this.opened.delete(id);
      this.keyLost.delete(id);
      // Handed over from another device of mine: the key goes from this one too.
      if (m.role !== 'owner' && (await this.sealer?.existingPublicKey(id)) !== undefined) await this.sealer?.forget(id);
      return;
    }
    // The file already names the new key, but the app closed before this device switched to it.
    if ((await this.sealer.existingPublicKey(id)) !== meta.sealKey) await this.sealer.adoptPrepared(id, meta.sealKey);
    // Without the private half of the key members seal to, nothing will ever open: say so rather than suggest waiting.
    if ((await this.sealer.existingPublicKey(id)) === meta.sealKey) this.keyLost.delete(id);
    else this.keyLost.add(id);
    const before = this.opened.get(id);
    const next = new Map<string, { hlc: string; to: string; data: SealedPayload | null }>();
    for (const [key, rec] of Object.entries(doc.records)) {
      if (rec.kind !== 'sealedMember' || key === memberKey(m.memberId)) continue;
      const known = before?.get(key);
      next.set(key, known && known.hlc === rec.hlc && known.to === rec.to ? known : { hlc: rec.hlc, to: rec.to, data: await this.openSection(id, key, rec, meta.sealKey) });
    }
    this.opened.set(id, next);
  }

  private async openSection(id: string, key: string, rec: SealedGroupMember, sealKey: string): Promise<SealedPayload | null> {
    if (rec.to !== sealKey) return null;
    try {
      const text = await this.requireSealer().open(id, `${id}|${key}`, rec.sealed);
      const parsed = sealedPayloadSchema.safeParse(JSON.parse(text));
      return parsed.success ? parsed.data : null;
    } catch {
      // Not openable with this device's key, or not what a member's app writes: shown as unreadable, never as a failed sync.
      return null;
    }
  }

  private async setCache(id: string, value: CachedGroup): Promise<void> {
    if (value.error === undefined) this.failures.delete(id);
    this.cache.set(id, value);
    await this.store.set(CACHE_PREFIX + id, value);
    this.emit();
  }

  private emit(): void {
    this.revision++;
    for (const l of this.listeners) l();
  }
}

/** The meeting fields a list of candidate times stands for: ids by order, times by date, and the earliest as the start. */
function pollFields(times: string[]): { startsAt: string; options: Meeting['options'] } {
  if (new Set(times).size !== times.length) throw new Error('Each time can be listed once');
  const sorted = [...times].sort();
  return { startsAt: sorted[0] ?? '', options: sorted.map((startsAt, i) => ({ id: `o${i + 1}`, startsAt })) };
}

function cachedMeeting(doc: GroupDoc | undefined): Meeting | undefined {
  const meta = doc?.records.meta;
  return meta?.kind === 'meta' ? meta.meeting : undefined;
}
