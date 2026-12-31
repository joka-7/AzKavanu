import { z } from 'zod';
import type { RecordDoc } from './crdt';

export const SCHEMA_VERSION = 1;
/**
 * 2 is a tracks document that holds a track with a session length or a goal date. It is written only
 * once such a track is saved: an older app would drop those fields when it saved the track, so it must
 * refuse the document instead, and until then it keeps syncing.
 */
export const TRACK_GOAL_SCHEMA_VERSION = 2;
/**
 * 3 is a tracks document that holds a track walking Yerushalmi, Tanakh, Mishneh Torah or Shulchan Arukh
 * (`schedule.curriculum`). An older app would reject the unknown value and drop the track, so it must refuse
 * the document instead; written only once such a track is saved.
 */
export const TRACK_TEXT_SCHEMA_VERSION = 3;
/**
 * 4 is a tracks document that holds a track with its own `steps` (an imported learning path). An older app
 * would drop them when it saved the track, so it must refuse the document instead; written only once such
 * a track is saved.
 */
export const TRACK_STEPS_SCHEMA_VERSION = 4;
/**
 * 5 is a tracks document that holds a track whose pace or place was changed on the way (`schedule.earlier`).
 * An older app would count the days studied before the change at the new pace, so it must refuse the document
 * instead; written only once such a track is saved.
 */
export const TRACK_EARLIER_SCHEMA_VERSION = 5;
/**
 * 6 is a tracks document that holds a track of the Talmud with built-in reviews (`schedule.kind: 'talmudReviews'`).
 * An older app does not know the kind and would find the whole document damaged, so it must refuse it as newer
 * instead; written only once such a track is saved.
 */
export const TRACK_REVIEWS_SCHEMA_VERSION = 6;
/**
 * Group files have their own version so that an app which predates a kind of group refuses it
 * rather than writing to it as if it were an older kind: 1 is a shared-progress group whose
 * entries are not signed (every group made before signing), 2 a schedule-only group, 3 a
 * shared-progress group whose entries are signed, 4 a signed group whose group record may also
 * list the members the owner approved and hand the group over to a new owner.
 */
export const GROUP_SCHEMA_VERSION = 4;
/**
 * 2 is a `keys` document whose signing keys are encrypted with a passphrase; an older app would find no key in it,
 * so it must refuse the document instead. Written only once the person sets a passphrase.
 */
export const LOCKED_KEYS_SCHEMA_VERSION = 2;
/** 5 is a signed group whose group record also lists members the owner removed; written only once someone is removed. */
export const REMOVAL_GROUP_SCHEMA_VERSION = 5;
/** 6 is a signed group made for one meeting: its group record has `meeting` instead of `track`, and members' sections may carry an answer. */
export const MEETING_GROUP_SCHEMA_VERSION = 6;
/** 7 is a meeting that lists several candidate times (`meeting.options`), with members' votes (`votes`) in their sections; written only for such a meeting. */
export const MEETING_POLL_SCHEMA_VERSION = 7;
/** 8 is a group whose plan follows a text in `LISTED_TEXTS`; an older app cannot read that curriculum, so it must refuse the file. */
export const TEXT_GROUP_SCHEMA_VERSION = 8;
/** 9 is a group whose members' data is sealed to the organizer (`meta.visibility: 'owner-only'`); an older app would show nothing useful and must refuse it. */
export const PRIVATE_GROUP_SCHEMA_VERSION = 9;
/** 10 is a group or meeting whose owner approves every member even without a size limit (`meta.admitted` without `maxMembers`), and whose members' sections may carry a phone number or other `contact` for the owner to recognise them by. */
export const APPROVAL_GROUP_SCHEMA_VERSION = 10;
/** 11 is a meeting that repeats (`meeting.recurrence`), possibly with a time of its own on some weekdays (`meeting.dayStarts`); an older app would show only its first date. */
export const RECURRING_MEETING_SCHEMA_VERSION = 11;
/** 12 is a study group with a call link (`meta.callLink`); an older app would drop it the next time it rewrote the group record. */
export const CALL_LINK_GROUP_SCHEMA_VERSION = 12;
/** 13 is a group that finishes a text together (`meta.siyum` instead of `track`), whose members' sections say which parts they took (`takes`). */
export const SIYUM_GROUP_SCHEMA_VERSION = 13;
/** 14 is a group whose plan is the Talmud with built-in reviews; an older app cannot read that schedule, so it must refuse the file. */
export const REVIEWS_GROUP_SCHEMA_VERSION = 14;
/** Most candidate times a meeting can list. */
export const MAX_MEETING_OPTIONS = 10;
/** The first version whose shared-progress entries are signed. */
export const SIGNED_GROUP_SCHEMA_VERSION = 3;
/** The version a schedule-only group file is written at. */
export const SCHEDULE_GROUP_SCHEMA_VERSION = 2;

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
/** The stamp format of `hlc.ts`: a 15-digit time, a 5-digit counter and the device. Anything else would outrank every real stamp. */
const hlc = z.string().regex(/^\d{15}-\d{5}-.+$/);
/** An ECDSA P-256 public key in uncompressed form (65 bytes) and a raw r||s signature (64 bytes), base64url without padding. */
const publicKey = z.string().regex(/^[A-Za-z0-9_-]{87}$/);
const signature = z.string().regex(/^[A-Za-z0-9_-]{86}$/);
const base64Url = z.string().regex(/^[A-Za-z0-9_-]+$/);
const timeOfDay = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
/** A time of day of its own for some weekdays (0 = Sunday), instead of the usual start. */
const dayStartsSchema = z.record(z.string().regex(/^[0-6]$/), timeOfDay);

/** The longest group note (the group's `description`). */
export const GROUP_NOTE_MAX = 300;

export const recurrenceSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('daily') }),
  z.object({ type: z.literal('weekly'), daysOfWeek: z.array(z.number().int().min(0).max(6)).min(1) }),
  /** Fixed days of the calendar month; a day the month lacks (e.g. the 31st) is skipped. */
  z.object({
    type: z.literal('monthly'),
    daysOfMonth: z.array(z.number().int().min(1).max(31)).min(1),
    /** Which calendar's month the days refer to. */
    calendar: z.enum(['gregorian', 'hebrew']).default('gregorian'),
  }),
  /** No fixed days: a target number of sessions per week or month, done whenever the learner chooses. */
  z.object({ type: z.literal('flexible'), times: z.number().int().min(1).max(31), per: z.enum(['week', 'month']) }),
]);
export type Recurrence = z.infer<typeof recurrenceSchema>;

/** Established cycles in which the material for a date is fixed world-wide. */
export const FIXED_CYCLES = [
  'dafYomi',
  'dafWeekly',
  'dirshuAmudYomi',
  'yerushalmi-vilna',
  'mishnaYomi',
  'perekYomi',
  'rambam1',
  'rambam3',
  'seferHaMitzvot',
  'dirshuDafHalacha',
  'kitzurShulchanAruch',
  'arukhHaShulchanYomi',
  'chofetzChaim',
  'shemiratHaLashon',
  'parasha',
  'nachYomi',
  'tanakhYomi',
  '929',
  'psalms',
  'tanyaYomi',
] as const;
export type FixedCycle = (typeof FIXED_CYCLES)[number];

/** Ordered texts a learner can walk through at their own pace. `custom` is plain numbered units. */
export const CURRICULA = ['custom', 'talmud', 'mishnah', 'yerushalmi', 'tanakh', 'rambam', 'shulchanArukh'] as const;
export type CurriculumId = (typeof CURRICULA)[number];
/** The curricula that need a tracks document at `TRACK_TEXT_SCHEMA_VERSION`: every one except custom, Talmud and Mishnah. */
export const LISTED_TEXTS: readonly CurriculumId[] = CURRICULA.filter((c) => c !== 'custom' && c !== 'talmud' && c !== 'mishnah');

/** Whether a plan walks a text that only apps from the version of `TRACK_TEXT_SCHEMA_VERSION` can read. */
export function followsListedText(schedule: Schedule): boolean {
  return schedule.kind === 'sequential' && [schedule, ...(schedule.earlier ?? [])].some((walk) => LISTED_TEXTS.includes(walk.curriculum));
}

const walkShape = {
  startDate: isoDate,
  curriculum: z.enum(CURRICULA).default('custom'),
  unitLabel: z.string().max(40),
  startUnit: z.number().int().min(1),
  unitsPerSession: z.number().int().min(1).max(100),
  /** Number of the last unit to study (inclusive). */
  totalUnits: z.number().int().min(1).optional(),
  recurrence: recurrenceSchema,
  /** `calendar`: a missed day is skipped. `completion`: the next session continues where the last finished. */
  advance: z.enum(['calendar', 'completion']).default('calendar'),
  /**
   * Only on a plan that took over from an earlier one: `true` goes on from wherever that one got to (`startUnit`
   * is then where that was when the plan changed), `false` starts at a `startUnit` the person chose.
   */
  continues: z.boolean().optional(),
};
/** How many plans a track remembers; past that the oldest is forgotten. */
export const MAX_EARLIER_WALKS = 100;

export const scheduleSchema = z.discriminatedUnion('kind', [
  /** The unit for a date is a pure function of the date; recurrence only chooses which days to show it. */
  z.object({ kind: z.literal('fixedCycle'), cycle: z.enum(FIXED_CYCLES), recurrence: recurrenceSchema.optional() }),
  /** Walks an ordered curriculum from a start point at N units per session. */
  z.object({
    kind: z.literal('sequential'),
    ...walkShape,
    /** The plans the track followed before this one, oldest first, each until the day (not included) it was replaced or paused. */
    earlier: z.array(z.object({ ...walkShape, until: isoDate })).min(1).max(MAX_EARLIER_WALKS).optional(),
  }),
  /** Recurrence only; sessions are simply numbered. */
  z.object({ kind: z.literal('freeform'), startDate: isoDate, recurrence: recurrenceSchema }),
  /** The Talmud, a daf a day with its reviews (`talmudReviews.ts`), every day of the week. */
  z.object({
    kind: z.literal('talmudReviews'),
    /** The person's first day, which is later than the order's own when they join it under way. */
    startDate: isoDate,
    /** The Sunday the order began, and the tractate (as `getCurriculum` names it) it began with. */
    order: z.object({ date: isoDate, tractate: z.string().min(1).max(40) }),
  }),
]);
export type Schedule = z.infer<typeof scheduleSchema>;
export type SequentialSchedule = Extract<Schedule, { kind: 'sequential' }>;
export type TalmudReviewsSchedule = Extract<Schedule, { kind: 'talmudReviews' }>;

export const linkSchema = z.discriminatedUnion('provider', [
  z.object({ provider: z.literal('none') }),
  /** Built-in link for fixed cycles. */
  z.object({ provider: z.literal('builtin') }),
  z.object({ provider: z.literal('template'), urlTemplate: z.string().max(2000) }),
]);
export type LinkConfig = z.infer<typeof linkSchema>;

export const reminderRuleSchema = z.object({
  id: z.string(),
  time: timeOfDay,
  onlyIfNotDone: z.boolean(),
  /** Days of the week (0 = Sunday) the reminder is limited to; absent or empty means every scheduled day. */
  days: z.array(z.number().int().min(0).max(6)).max(7).optional(),
});
export type ReminderRule = z.infer<typeof reminderRuleSchema>;

/** One unit of a track that has its own list of units, such as a learning path: what it is called and where its material is. */
export const trackStepSchema = z.object({ title: z.string().min(1).max(200), url: z.string().max(2000).optional() });
export type TrackStep = z.infer<typeof trackStepSchema>;

export const trackSchema = z.object({
  id: z.string(),
  title: z.string().min(1).max(120),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  schedule: scheduleSchema,
  link: linkSchema,
  reminders: z.array(reminderRuleSchema).max(10),
  notes: z.string().max(500).optional(),
  /** Time of day for the session; absent means any time of day. */
  time: z.object({ start: timeOfDay, dayStarts: dayStartsSchema.optional() }).optional(),
  /** Additional resources per session (audio, a second site); same placeholders as the link template. */
  extraLinks: z.array(z.object({ label: z.string().min(1).max(40), urlTemplate: z.string().min(1).max(2000) })).max(5).optional(),
  /** How long a session is meant to take, in minutes; it sets the default length of a calendar event. */
  sessionMinutes: z.number().int().min(1).max(600).optional(),
  /** A date the track works towards: the day of an exam, or when the material should be finished. */
  goal: z.object({ date: isoDate, kind: z.enum(['exam', 'finish']) }).optional(),
  /** Names and links of the track's units, in order; a session shows the one its unit number points at. */
  steps: z.array(trackStepSchema).max(200).optional(),
  archived: z.boolean(),
  deleted: z.boolean(),
  hlc,
});
export type StudyTrack = z.infer<typeof trackSchema>;
/** A track as written by callers: fields with defaults may be omitted. */
export type StudyTrackInput = z.input<typeof trackSchema>;

export const progressSchema = z.object({
  done: z.boolean(),
  doneAt: z.string().optional(),
  note: z.string().max(2000).optional(),
  /** A link the user attached to this particular day's session (used when none is found, or to override). */
  link: z.string().max(2000).optional(),
  hlc,
});
export type ProgressRecord = z.infer<typeof progressSchema>;

export const settingSchema = z.object({ value: z.unknown(), hlc });
export type SettingRecord = z.infer<typeof settingSchema>;

export const manifestRecordSchema = z.object({ value: z.unknown(), hlc });
export type ManifestRecord = z.infer<typeof manifestRecordSchema>;

export const membershipSchema = z.object({
  driveFileId: z.string().min(1),
  /** This user's id inside the group file; the same on all of their devices. */
  memberId: z.string().min(1),
  role: z.enum(['owner', 'member']),
  /** The local track whose progress is published to the group. */
  /** Absent for a meeting, which has no study behind it. */
  trackId: z.string().min(1).optional(),
  left: z.boolean(),
  /** A signed group: the owner's public key as the invitation named it, so no copy of the file can pose as another owner's. */
  ownerKey: publicKey.optional(),
  hlc,
});
export type Membership = z.infer<typeof membershipSchema>;

/** The track a group studies together, copied into the shared file so joiners can adopt it. */
export const RSVP_ANSWERS = ['yes', 'no', 'maybe'] as const;
export type RsvpAnswer = (typeof RSVP_ANSWERS)[number];

function isTimeZone(name: string): boolean {
  try {
    return new Intl.DateTimeFormat('en', { timeZone: name }).resolvedOptions().timeZone.length > 0;
  } catch {
    return false;
  }
}

/** One meeting of a group: the start as a wall-clock time in `timeZone`, so it means the same hour wherever a member is. */
const localDateTime = z
  .string()
  .regex(/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])T([01]\d|2[0-3]):[0-5]\d$/)
  // The pattern lets 31 February through; a date that rolls over into another day is not one.
  .refine((v) => new Date(`${v.slice(0, 10)}T00:00:00Z`).toISOString().startsWith(v.slice(0, 10)));

/** One candidate time of a meeting that is still being decided. */
export const meetingOptionSchema = z.object({ id: z.string().regex(/^[A-Za-z0-9_-]{1,40}$/), startsAt: localDateTime });
export type MeetingOption = z.infer<typeof meetingOptionSchema>;

/** Repeats a meeting can have: dates the calendar can express, so no "twice a week", and the Gregorian calendar. */
const meetingRecurrenceSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('daily') }),
  z.object({ type: z.literal('weekly'), daysOfWeek: z.array(z.number().int().min(0).max(6)).min(1) }),
  z.object({ type: z.literal('monthly'), daysOfMonth: z.array(z.number().int().min(1).max(31)).min(1), calendar: z.literal('gregorian') }),
]);

export const meetingSchema = z.object({
  /** While a poll is open, the earliest option; once a time is chosen, that option's start. */
  startsAt: localDateTime,
  timeZone: z.string().min(1).max(64).refine(isTimeZone),
  durationMinutes: z.number().int().min(1).max(1440),
  /** A place, or a link to a call. */
  where: z.string().min(1).max(300).optional(),
  note: z.string().min(1).max(GROUP_NOTE_MAX).optional(),
  /** Present for a meeting that repeats; `startsAt` is then its first date, and a number of times a week or month is not allowed. */
  recurrence: meetingRecurrenceSchema.optional(),
  /** A repeating weekly meeting's time on weekdays where it differs from `startsAt`'s. */
  dayStarts: dayStartsSchema.optional(),
  /** Candidate times members vote on; absent for a meeting with one time. */
  options: z.array(meetingOptionSchema).min(2).max(MAX_MEETING_OPTIONS).optional(),
  /** The id of the option the owner picked, which makes it an ordinary meeting at that time. */
  chosen: z.string().optional(),
});
export type Meeting = z.infer<typeof meetingSchema>;

export const trackTemplateSchema = z.object({
  title: z.string().min(1).max(120),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  schedule: scheduleSchema,
  link: linkSchema,
});
export type TrackTemplate = z.infer<typeof trackTemplateSchema>;

/** The texts a group can divide between its members. */
export const SIYUM_TEXTS = ['mishnah', 'talmud', 'yerushalmi', 'tanakh', 'rambam', 'shulchanArukh'] as const satisfies readonly CurriculumId[];
export type SiyumText = (typeof SIYUM_TEXTS)[number];
/** More than any of the texts has; it bounds the work a file made up by someone else can ask for. */
export const MAX_SIYUM_PARTS = 3000;
const MAX_SIYUM_RUNS = 600;
export const DEDICATION_MAX = 200;

const partNumber = z.number().int().min(1).max(MAX_SIYUM_PARTS);
/** Consecutive parts of a text (`siyum.ts` numbers them), both ends included. */
const partRunShape = { from: partNumber, to: partNumber };
export interface PartRun {
  readonly from: number;
  readonly to: number;
}
function boundedRuns<T extends z.ZodType<PartRun>>(run: T) {
  return z
    .array(run)
    .max(MAX_SIYUM_RUNS)
    .refine((runs) => runs.every((r) => r.from <= r.to) && runs.reduce((n, r) => n + r.to - r.from + 1, 0) <= MAX_SIYUM_PARTS, 'Runs of parts go forward and do not hold more than a text');
}

export const siyumSchema = z.object({
  curriculum: z.enum(SIYUM_TEXTS),
  /** What the group finishes. */
  scope: boundedRuns(z.object(partRunShape)).refine((runs) => runs.length > 0),
  goal: isoDate.optional(),
  /** In whose memory or honour it is studied. */
  dedication: z.string().min(1).max(DEDICATION_MAX).optional(),
  /** Schedule-only group: the parts the organizer gave out. Members write nothing, so only the organizer says so. */
  given: boundedRuns(z.object({ ...partRunShape, learned: z.boolean() })).optional(),
  /** Shared-progress group: stamps (`Take.at`) of members' parts the organizer freed for others. */
  released: z.array(hlc).max(5000).optional(),
});
export type Siyum = z.infer<typeof siyumSchema>;

/** A run of parts a member took, when, and how many of them, from the first, they have learned. */
const takeSchema = z.object({ ...partRunShape, at: hlc, learned: z.number().int().min(0).max(MAX_SIYUM_PARTS) });
export type Take = z.infer<typeof takeSchema>;
const takes = boundedRuns(takeSchema).optional();

const sealedBlobSchema = z.object({
  epk: z.string().max(100),
  iv: z.string().max(40),
  ct: z.string().max(4000),
});

const memberDataShape = {
  displayName: z.string().min(1).max(60),
  /** Dates (within a bounded recent window) on which the member completed the group's track. */
  recent: z.record(isoDate, z.literal(true)).refine((r) => Object.keys(r).length <= 400),
  /** A meeting group: this member's answer, signed with the rest of their section. */
  rsvp: z.enum(RSVP_ANSWERS).optional(),
  /** Approving groups: what the member typed so the owner can tell who is asking in, such as a phone number. Seen by the owner (and the members the file is open to), nobody else. */
  contact: z.string().min(3).max(40).optional(),
  /** A meeting with candidate times: this member's answer per option id, signed with the rest of their section. */
  votes: z.record(z.string().max(40), z.enum(RSVP_ANSWERS)).refine((v) => Object.keys(v).length <= MAX_MEETING_OPTIONS).optional(),
};

export const groupRecordSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('meta'),
    id: z.string().min(1),
    name: z.string().min(1).max(80),
    description: z.string().max(GROUP_NOTE_MAX).optional(),
    /** Where the group meets online (Meet, Zoom, ...). Drive content is untrusted, so only a web address is accepted. */
    callLink: z.string().max(300).regex(/^https?:\/\/\S+$/).optional(),
    /** Chosen by the owner; clients refuse to join a full group. */
    maxMembers: z.number().int().min(2).max(100).optional(),
    /** What the group studies; a meeting group has `meeting` instead, and a group that divides a text has `siyum`. */
    track: trackTemplateSchema.optional(),
    siyum: siyumSchema.optional(),
    meeting: meetingSchema.optional(),
    /** `owner-only`: members' data is sealed to the organizer's `sealKey`; absent means members' sections are plain. */
    visibility: z.literal('owner-only').optional(),
    /** Owner-only groups: the organizer's public sealing key, set by a record signed by the owner's key. */
    sealKey: publicKey.optional(),
    /** `schedule`: the file holds only the plan and members keep their progress to themselves. */
    mode: z.enum(['schedule', 'progress']).default('progress'),
    /** Schedule-only groups: who the owner let open the file at creation. Absent when it was not recorded. */
    access: z.enum(['link', 'accounts']).optional(),
    /** Signed groups with a size limit: the approved members, by place in the file, with the key each was approved under. */
    admitted: z.record(z.string().max(80), publicKey).refine((r) => Object.keys(r).length <= 200).optional(),
    /** Signed shared-progress groups: places in the file (`member:<id>`) of members the owner removed; they are no longer shown or counted. */
    removed: z.array(z.string().max(80)).max(200).optional(),
    /**
     * Signed groups: the member the owner offered the group to, and when (`at`). `link` is the owner's
     * signature handing it over, added only once that member has accepted this offer.
     */
    successor: z.object({ key: z.string().max(80), pub: publicKey, at: hlc, link: signature.optional() }).optional(),
    /**
     * Signed groups that changed hands: every owner's key from the first, each after the first with the
     * previous owner's signature handing the group over (`chainMessage`). The last is the current owner.
     */
    chain: z.array(z.object({ pub: publicKey, sig: signature.optional() })).min(2).max(20).optional(),
    /** Signed groups: the owner's public key and the signature over this record. */
    pub: publicKey.optional(),
    sig: signature.optional(),
    hlc,
  }),
  z.object({
    kind: z.literal('member'),
    ...memberDataShape,
    takes,
    left: z.boolean(),
    /** This member accepts the owner's offer of the group made at this stamp (`successor.at`). */
    takeOver: hlc.optional(),
    /** Signed groups: the member's public key and the signature over this record. */
    pub: publicKey.optional(),
    sig: signature.optional(),
    hlc,
  }),
  z.object({
    kind: z.literal('sealedMember'),
    /** The member's name, progress and answers, readable only with the organizer's sealing key. */
    sealed: sealedBlobSchema,
    /** Which parts are taken, in the clear: the others must see what is free, not who took it. */
    takes,
    /** The sealing key (`meta.sealKey`) this blob was sealed to; a section sealed to an earlier owner's key is sealed again. */
    to: publicKey,
    left: z.boolean(),
    takeOver: hlc.optional(),
    pub: publicKey,
    sig: signature.optional(),
    hlc,
  }),
]);
/** What a member seals to the organizer: the plain fields of a member section. */
export const sealedPayloadSchema = z.object(memberDataShape);
export type SealedPayload = z.infer<typeof sealedPayloadSchema>;
export type GroupRecord = z.infer<typeof groupRecordSchema>;
export type GroupMeta = Extract<GroupRecord, { kind: 'meta' }>;
export type GroupMode = GroupMeta['mode'];
export type GroupMember = Extract<GroupRecord, { kind: 'member' }>;
export type SealedGroupMember = Extract<GroupRecord, { kind: 'sealedMember' }>;

const groupDocSchema = z.object({
  schemaVersion: z.number().int().min(1),
  records: z.record(z.string().max(80), groupRecordSchema).refine((r) => Object.keys(r).length <= 201),
}).refine(({ records }) => {
  const meta = records.meta;
  return meta?.kind !== 'meta' || [meta.track, meta.meeting, meta.siyum].filter((x) => x !== undefined).length === 1;
}, 'A group record has one of a track, a meeting and a text to finish').refine(({ schemaVersion, records }) => {
  return !Object.values(records).some((r) => (r.kind === 'meta' ? r.siyum : r.takes) !== undefined) || schemaVersion >= SIYUM_GROUP_SCHEMA_VERSION;
}, 'A group that divides a text is written at the version that allows it').refine(({ records }) => {
  const meta = records.meta;
  const meeting = meta?.kind === 'meta' ? meta.meeting : undefined;
  if (!meeting) return true;
  const options = meeting.options ?? [];
  if (new Set(options.map((o) => o.id)).size !== options.length) return false;
  if (meeting.chosen === undefined) return true;
  return options.find((o) => o.id === meeting.chosen)?.startsAt === meeting.startsAt;
}, 'A meeting\'s chosen time is one of its options, and is its start').refine(({ schemaVersion, records }) => {
  const meta = records.meta;
  if (meta?.kind !== 'meta') return true;
  const ownerOnly = meta.visibility === 'owner-only';
  return (meta.sealKey !== undefined) === ownerOnly && (!ownerOnly || schemaVersion >= PRIVATE_GROUP_SCHEMA_VERSION);
}, 'An owner-only group has a sealing key and is written at the version that allows it').refine(({ schemaVersion, records }) => {
  const meta = records.meta;
  const approving = meta?.kind === 'meta' && meta.admitted !== undefined && meta.maxMembers === undefined;
  const hasContact = Object.values(records).some((r) => r.kind === 'member' && r.contact !== undefined);
  return !(approving || hasContact) || schemaVersion >= APPROVAL_GROUP_SCHEMA_VERSION;
}, 'An approving group, or a member number, is written at the version that allows it').refine(({ schemaVersion, records }) => {
  const meta = records.meta;
  const repeats = meta?.kind === 'meta' && (meta.meeting?.recurrence !== undefined || meta.meeting?.dayStarts !== undefined);
  return !repeats || schemaVersion >= RECURRING_MEETING_SCHEMA_VERSION;
}, 'A repeating meeting is written at the version that allows it').refine(({ schemaVersion, records }) => {
  const meta = records.meta;
  return meta?.kind !== 'meta' || meta.callLink === undefined || schemaVersion >= CALL_LINK_GROUP_SCHEMA_VERSION;
}, 'A group with a call link is written at the version that allows it');

/** Validate a shared group file. Its content is written by other people and is never trusted. */
export function parseGroupDoc(raw: unknown): RecordDoc<GroupRecord> {
  const version = schemaVersionOf(raw);
  if (typeof version === 'number' && version > REVIEWS_GROUP_SCHEMA_VERSION) throw new SchemaTooNewError('group', version, REVIEWS_GROUP_SCHEMA_VERSION);
  return groupDocSchema.parse(raw);
}

const wrappedSecret = { salt: base64Url.length(22), iv: base64Url.length(16), ct: base64Url.max(500), iterations: z.number().int().min(100_000).max(5_000_000) };

/**
 * A key of a group the person is in, kept in their private documents so that all their devices can use it.
 * A signing key is stored as it is until the person sets a passphrase, then as `lockedSign`; the `lock` record
 * says how to derive the key that opens those, and holds a value that shows whether a passphrase is the right one.
 * An organizer's sealing key opens other people's data, so it is stored only encrypted with a passphrase.
 */
export const privateKeyRecordSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('sign'), pub: publicKey, pkcs8: base64Url.max(400), hlc }),
  z.object({ kind: z.literal('lockedSign'), pub: publicKey, ...wrappedSecret, hlc }),
  z.object({ kind: z.literal('lock'), ...wrappedSecret, hlc }),
  z.object({ kind: z.literal('seal'), pub: publicKey, ...wrappedSecret, hlc }),
  z.object({ kind: z.literal('removed'), hlc }),
]);
export type PrivateKeyRecord = z.infer<typeof privateKeyRecordSchema>;

function docSchema<T extends z.ZodTypeAny>(record: T) {
  return z.object({ schemaVersion: z.number().int().min(1), records: z.record(z.string(), record) });
}

const schemas = {
  manifest: docSchema(manifestRecordSchema),
  settings: docSchema(settingSchema),
  tracks: docSchema(trackSchema),
  progress: docSchema(progressSchema),
  groups: docSchema(membershipSchema),
  keys: docSchema(privateKeyRecordSchema),
};

export type DocKind = keyof typeof schemas;

/** Document names are also the Drive file names (plus `.json`). */
export function docKind(name: string): DocKind | null {
  if (name === 'manifest' || name === 'settings' || name === 'tracks' || name === 'groups' || name === 'keys') return name;
  if (/^progress-\d{4}$/.test(name)) return 'progress';
  return null;
}

export function progressDocName(year: number): string {
  return `progress-${year}`;
}

export function progressKey(trackId: string, date: string): string {
  return `${trackId}|${date}`;
}

/** The version a document claims, read before its shape is trusted so a newer one is reported as newer. */
function schemaVersionOf(raw: unknown): unknown {
  return typeof raw === 'object' && raw !== null && 'schemaVersion' in raw ? raw.schemaVersion : undefined;
}

/** Whether `err` is a schema validation failure: the data was damaged or not ours. */
export function isInvalidDataError(err: unknown): boolean {
  return err instanceof z.ZodError;
}

export class SchemaTooNewError extends Error {
  constructor(readonly name_: string, readonly version: number, supported: number = SCHEMA_VERSION) {
    super(`Document ${name_} uses schema ${version}, newer than this client supports (${supported}).`);
  }
}

/** Validate untrusted JSON (from Drive or disk) as a document of the kind implied by its name. */
export function parseDoc(name: string, raw: unknown): RecordDoc {
  const kind = docKind(name);
  if (!kind) throw new Error(`Unknown document: ${name}`);
  const version = schemaVersionOf(raw);
  const supported = kind === 'tracks' ? TRACK_REVIEWS_SCHEMA_VERSION : kind === 'keys' ? LOCKED_KEYS_SCHEMA_VERSION : SCHEMA_VERSION;
  if (typeof version === 'number' && version > supported) throw new SchemaTooNewError(name, version, supported);
  return schemas[kind].parse(raw);
}
