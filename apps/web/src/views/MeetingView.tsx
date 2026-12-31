import { GROUP_NOTE_MAX, MAX_MEETING_OPTIONS, RSVP_ANSWERS, googleCalendarUrl, meetingStart, nextMeetingStart, toISODate, type EventSpec, type GroupView, type Meeting, type MemberView, type MeetingDraft, type RsvpAnswer } from '@kavanu/core';
import { useRef, useState } from 'react';
import { addEventsToCalendar } from '../calendarFile';
import { useGroupManager, useLocale, useRepo, useServices } from '../context';
import { useConfirm } from '../confirm';
import { KeyMissingNotice } from './KeyMissingNotice';
import { SealKeyBackup } from './SealKeyBackup';
import { PendingMembers } from './PendingMembers';
import { describeError } from '../errors';
import { NoCalendarAppError } from '../platform/deviceCalendar';
import { isNative } from '../platform/notifications';
import { dayInZone, useWithHebrewDate } from '../hebrewDate';
import { intlFor } from '../i18n';
import { inviteLink } from '../inviteLink';
import { whatsappGroupLink, withoutWhatsappGroupLink } from '../platform/share';
import { DateInput } from './DateInput';
import { Icon } from './Icon';
import { MeetingReminder } from './MeetingReminder';
import { NoteWithChat, invitationExtra } from './NoteWithChat';
import { DurationField } from './DurationField';
import { TimeField } from './TimeField';
import { WhenFields } from './WhenFields';
import { describeRecurrence } from '../describe';
import { dayStartsToStore, firstMeetingDate, meetingRecurrenceFromWhen, whenFromMeeting, type WhenKind, type WhenValue } from '../when';

/** How long before a meeting its calendar file alerts. */
const MEETING_ALARM_MINUTES = 30;

const MEETING_WHENS: readonly WhenKind[] = ['none', 'daily', 'weekly', 'monthly'];

/** A new meeting's repeat fields: once, at 19:00. */
const ONCE_AT_19: WhenValue = { when: 'none', daysOfWeek: [2], daysOfMonth: [1], monthCalendar: 'gregorian', times: '1', timed: true, timeStart: '19:00', perDay: false, dayStarts: {} };

/** A meeting group, which has a meeting and no study track behind it. */
export type MeetingGroup = GroupView & { meeting: Meeting };

export function isMeeting(group: GroupView): group is MeetingGroup {
  return group.meeting !== undefined;
}

const hhmm = (d: Date): string => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;

/** The meeting as calendar events in this device's own time zone, whatever zone it was made in: one for a single meeting, one per start time for a repeating one. */
function calendarSpecs(group: MeetingGroup, now: number): EventSpec[] {
  const { meeting } = group;
  const where = meeting.where;
  const shared = {
    title: group.name,
    description: [meeting.note, where].filter(Boolean).join('\n'),
    ...(where && /^https?:\/\//.test(where) ? { url: where } : {}),
    durationMin: meeting.durationMinutes,
    alarmMinutes: MEETING_ALARM_MINUTES,
  };
  const rec = meeting.recurrence;
  if (!rec) {
    const start = new Date(meetingStart(meeting));
    return [{ ...shared, uid: `meeting-${group.id}@az-kavanu`, date: toISODate(start), start: hhmm(start), repeat: { freq: 'none', end: { type: 'never' } } }];
  }
  const usual = meeting.startsAt.slice(11);
  // Weekdays (or dates) that start at the same time share one event.
  const slots = new Map<string, number[]>();
  const units = rec.type === 'weekly' ? rec.daysOfWeek : rec.type === 'monthly' ? rec.daysOfMonth : [0];
  for (const unit of units) {
    const start = rec.type === 'weekly' ? (meeting.dayStarts?.[String(unit)] ?? usual) : usual;
    slots.set(start, [...(slots.get(start) ?? []), unit]);
  }
  return [...slots].flatMap(([start, list]): EventSpec[] => {
    const next = list.map((unit) => {
      const one: Meeting['recurrence'] = rec.type === 'weekly' ? { type: 'weekly', daysOfWeek: [unit] } : rec.type === 'monthly' ? { type: 'monthly', daysOfMonth: [unit], calendar: 'gregorian' } : rec;
      const at = nextMeetingStart({ ...meeting, recurrence: one }, now);
      return at === null ? null : new Date(at);
    }).filter((d): d is Date => d !== null);
    const first = next.sort((x, y) => x.getTime() - y.getTime())[0];
    if (!first) return [];
    const repeat: EventSpec['repeat'] =
      rec.type === 'weekly' ? { freq: 'weekly', days: next.map((d) => d.getDay()), end: { type: 'never' } } : rec.type === 'monthly' ? { freq: 'monthly', monthDays: next.map((d) => d.getDate()), end: { type: 'never' } } : { freq: 'daily', end: { type: 'never' } };
    return [{ ...shared, uid: `meeting-${group.id}-${start}@az-kavanu`, date: toISODate(first), start: hhmm(first), repeat }];
  });
}

/** A draft's start as the date and time on this device's clock, which is what the form's fields hold. */
function deviceDateAndTime(draft: MeetingDraft): { date: string; time: string } {
  const start = new Date(meetingStart(draft));
  return { date: toISODate(start), time: hhmm(start) };
}

/** `initial` (from a meeting link) only fills the fields in; nothing is created until Create is tapped. */
export function CreateMeetingPanel({ onDone, initial }: { onDone: () => void; initial?: MeetingDraft | undefined }) {
  const repo = useRepo();
  const { sync } = useServices();
  const groups = useGroupManager();
  const { t } = useLocale();
  const zone = new Intl.DateTimeFormat().resolvedOptions().timeZone;
  const [name, setName] = useState(initial?.name ?? '');
  const [displayName, setDisplayName] = useState(repo.setting('displayName', ''));
  const [date, setDate] = useState(() => (initial ? deviceDateAndTime(initial).date : ''));
  const [when, setWhen] = useState<WhenValue>(() => ({ ...ONCE_AT_19, ...(initial ? { timeStart: deviceDateAndTime(initial).time } : {}) }));
  const time = when.timeStart;
  const [poll, setPoll] = useState(false);
  const nextSlotKey = useRef(2);
  const [slots, setSlots] = useState<{ key: number; date: string; time: string }[]>([{ key: 0, date: '', time: '19:00' }, { key: 1, date: '', time: '19:00' }]);
  const [length, setLength] = useState(String(initial?.durationMinutes ?? 60));
  const [where, setWhere] = useState('');
  const [note, setNote] = useState('');
  const [access, setAccess] = useState<'link' | 'accounts'>('link');
  const [emailsText, setEmailsText] = useState('');
  const [inviteNote, setInviteNote] = useState('');
  const [ownerOnly, setOwnerOnly] = useState(false);
  const [approval, setApproval] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    setError(null);
    const emails = emailsText.split(/[\s,;]+/).filter(Boolean);
    const invalid = emails.filter((e) => !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e));
    if (access === 'accounts') {
      if (emails.length === 0) return setError(t.emailsNeeded);
      if (invalid.length > 0) return setError(t.emailsInvalid(invalid.join(', ')));
    }
    const times = slots.map((x) => `${x.date}T${x.time}`);
    const recurrence = poll ? undefined : meetingRecurrenceFromWhen(when);
    const dayStarts = poll || !recurrence ? undefined : dayStartsToStore(when);
    if (poll && new Set(times).size !== times.length) return setError(t.pollDuplicate);
    setBusy(true);
    try {
      await sync.renewed();
      await repo.setSetting('displayName', displayName.trim());
      await groups.createMeeting({
        name,
        displayName,
        startsAt: poll ? (times[0] ?? '') : `${firstMeetingDate(when, date)}T${time}`,
        ...(recurrence ? { recurrence } : {}),
        ...(dayStarts ? { dayStarts } : {}),
        ...(poll ? { options: times } : {}),
        timeZone: zone,
        durationMinutes: Math.floor(Number(length)),
        where,
        note,
        ...(ownerOnly ? { visibility: 'owner-only' as const } : {}),
        ...(approval ? { approval: true } : {}),
        access: access === 'link' ? { kind: 'link' } : { kind: 'accounts', emails },
        inviteMessage: (fileId, ownerKey) => t.inviteMeetingMessage(name.trim(), inviteLink(fileId, ownerKey), invitationExtra(t, note, inviteNote)),
      });
      onDone();
    } catch (err) {
      setError(describeError(err, t));
      setBusy(false);
    }
  };

  return (
    <form
      className="card form"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <h2>{t.newMeeting}</h2>
      <p className="muted small">{t.requiredNote}</p>
      {initial && (
        <p className="muted small" role="status">
          {t.meetingFromLink}
        </p>
      )}
      <label className="field">
        <span>{t.meetingName}</span>
        <input required maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />
      </label>
      <label className="field">
        <span>{t.yourName}</span>
        <input required maxLength={60} value={displayName} onChange={(e) => setDisplayName(e.target.value)} />
      </label>
      <label className="choice-row">
        <input type="checkbox" checked={poll} onChange={(e) => {
            setPoll(e.target.checked);
            if (e.target.checked && date && slots[0]?.date === '') setSlots(slots.map((x, j) => (j === 0 ? { ...x, date, time } : x)));
          }} />
        <span>{t.pollSuggest}</span>
      </label>
      {poll ? (
        <fieldset className="field">
          <legend>{t.pollTimesLegend}</legend>
          {slots.map((slot, i) => (
            <div key={slot.key} className="slot-row">
              <DateInput
                required
                aria-label={`${t.meetingDate}, ${t.pollTimeN(i + 1)}`}
                value={slot.date}
                onChange={(e) => setSlots(slots.map((x, j) => (j === i ? { ...x, date: e.target.value } : x)))}
              />
              <TimeField
                label={`${t.meetingTime}, ${t.pollTimeN(i + 1)}`}
                value={slot.time}
                onChange={(v) => setSlots(slots.map((x, j) => (j === i ? { ...x, time: v } : x)))}
              />
              {slots.length > 2 && (
                <button type="button" className="session-link" aria-label={t.pollRemoveTime(i + 1)} onClick={() => setSlots(slots.filter((_, j) => j !== i))}>
                  ×
                </button>
              )}
            </div>
          ))}
          {slots.length < MAX_MEETING_OPTIONS && (
            <button type="button" className="session-link" onClick={() => setSlots([...slots, { key: nextSlotKey.current++, date: '', time: slots[slots.length - 1]?.time ?? '19:00' }])}>
              {t.pollAddTime}
            </button>
          )}
        </fieldset>
      ) : (
        <>
          <label className="field narrow">
            <span>{when.when === 'none' ? t.meetingDate : t.meetingFirstDate}</span>
            <DateInput required value={date} onChange={(e) => setDate(e.target.value)} />
          </label>
          <WhenFields value={when} onChange={(patch) => setWhen({ ...when, ...patch })} kinds={MEETING_WHENS} timeOptional={false} hebrewMonths={false} timeLabel={t.meetingTime} anchorDate={date} />
        </>
      )}
      <DurationField label={t.meetingLength} value={length} onChange={setLength} />
      <p className="muted small">{t.meetingZoneNote(zone)}</p>
      <label className="field">
        <span>{t.meetingWhere}</span>
        <input maxLength={300} value={where} onChange={(e) => setWhere(e.target.value)} />
      </label>
      <p className="muted small">{t.meetingWhereHint}</p>
      <StartCallLinks />
      <NoteWithChat initial={note} noteLabel={t.meetingNote} max={GROUP_NOTE_MAX} onChange={setNote} />
      <p className="muted small">{t.meetingNoteHint}</p>
      <fieldset className="field">
        <legend>{t.joinWho}</legend>
        <div className="choice-rows">
          {(['link', 'accounts'] as const).map((a) => (
            <label key={a} className="choice-row">
              <input type="radio" name="meeting-access" checked={access === a} onChange={() => setAccess(a)} />
              <span>
                <strong>{a === 'link' ? t.accessLink : t.accessAccounts}</strong>
                <br />
                <span className="muted small">{a === 'link' ? t.accessNoteLinkSigned : t.accessAccountsHelp}</span>
              </span>
            </label>
          ))}
        </div>
        {access === 'accounts' && (
          <>
            <textarea rows={3} dir="ltr" aria-label={t.accountsLabel} placeholder="name@example.com" value={emailsText} onChange={(e) => setEmailsText(e.target.value)} />
            <label className="field">
              <span>{t.inviteNoteLabel}</span>
              <textarea rows={2} maxLength={300} value={inviteNote} onChange={(e) => setInviteNote(e.target.value)} />
            </label>
          </>
        )}
      </fieldset>
      <label className="choice-row">
        <input type="checkbox" checked={ownerOnly} onChange={(e) => setOwnerOnly(e.target.checked)} />
        <span>
          <strong>{t.meetingOwnerOnly}</strong>
          <br />
          <span className="muted small">{t.meetingOwnerOnlyHelp}</span>
        </span>
      </label>
      <label className="choice">
        <input type="checkbox" checked={approval} onChange={(e) => setApproval(e.target.checked)} /> {t.groupApproval}
      </label>
      <p className="muted small">{t.groupApprovalHint}</p>
      <p className="muted small">{ownerOnly ? t.privateAccessNote : t.meetingPrivacy}</p>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="actions">
        <button type="submit" className="btn primary" disabled={busy}>
          <Icon name="plus" />
          {t.create}
        </button>
        <button type="button" className="btn" onClick={onDone}>
          <Icon name="close" />
          {t.cancel}
        </button>
      </div>
    </form>
  );
}

/** Owner: change when or where the meeting is, in the time zone it was made in. */
function MeetingEditor({ group, onSave, onCancel, busy }: { group: MeetingGroup; onSave: (patch: { startsAt: string; durationMinutes: number; where: string; note: string; recurrence?: Meeting['recurrence'] | null; dayStarts?: Meeting['dayStarts'] | null }) => void; onCancel: () => void; busy: boolean }) {
  const { t } = useLocale();
  const { meeting } = group;
  const [date, setDate] = useState(meeting.startsAt.slice(0, 10));
  const [when, setWhen] = useState<WhenValue>(() => whenFromMeeting(meeting));
  const [length, setLength] = useState(String(meeting.durationMinutes));
  const [where, setWhere] = useState(meeting.where ?? '');
  const [note, setNote] = useState(meeting.note ?? '');
  const polling = meeting.options !== undefined && meeting.chosen === undefined;
  return (
    <form
      className="form"
      onSubmit={(e) => {
        e.preventDefault();
        if (polling) return onSave({ startsAt: meeting.startsAt, durationMinutes: Math.floor(Number(length)), where, note });
        const recurrence = meetingRecurrenceFromWhen(when);
        onSave({
          startsAt: `${firstMeetingDate(when, date)}T${when.timeStart}`,
          durationMinutes: Math.floor(Number(length)),
          where,
          note,
          recurrence: recurrence ?? null,
          dayStarts: (recurrence && dayStartsToStore(when)) ?? null,
        });
      }}
    >
      {!polling && (
        <>
          <label className="field narrow">
            <span>{when.when === 'none' ? t.meetingDate : t.meetingFirstDate}</span>
            <DateInput required value={date} onChange={(e) => setDate(e.target.value)} />
          </label>
          <WhenFields value={when} onChange={(patch) => setWhen({ ...when, ...patch })} kinds={MEETING_WHENS} timeOptional={false} hebrewMonths={false} timeLabel={t.meetingTime} anchorDate={date} />
        </>
      )}
      <DurationField label={t.meetingLength} value={length} onChange={setLength} />
      <p className="muted small">{t.meetingZoneNote(meeting.timeZone)}</p>
      <label className="field">
        <span>{t.meetingWhere}</span>
        <input maxLength={300} value={where} onChange={(e) => setWhere(e.target.value)} />
      </label>
      <p className="muted small">{t.meetingWhereHint}</p>
      <StartCallLinks />
      <NoteWithChat initial={note} noteLabel={t.meetingNote} max={GROUP_NOTE_MAX} onChange={setNote} />
      <p className="muted small">{t.meetingNoteHint}</p>
      <div className="actions tight">
        <button type="submit" className="btn primary" disabled={busy}>
          <Icon name="check" />
          {t.save}
        </button>
        <button type="button" className="btn" onClick={onCancel}>
          <Icon name="close" />
          {t.cancel}
        </button>
      </div>
    </form>
  );
}

/**
 * Answers show at once and are saved one after another, so a quick second tap is neither refused nor overwritten by
 * the first. `picked` holds the answers still on their way; the saved ones take over when they arrive.
 */
function useAnswerQueue(save: (id: string, answer: RsvpAnswer) => Promise<void>) {
  const [picked, setPicked] = useState<Readonly<Record<string, RsvpAnswer>>>({});
  const queue = useRef(Promise.resolve());
  const waiting = useRef(new Map<string, number>());
  const pick = (id: string, answer: RsvpAnswer) => {
    setPicked((p) => ({ ...p, [id]: answer }));
    waiting.current.set(id, (waiting.current.get(id) ?? 0) + 1);
    const saved = () => {
      const left = (waiting.current.get(id) ?? 1) - 1;
      waiting.current.set(id, left);
      if (left === 0) setPicked((p) => Object.fromEntries(Object.entries(p).filter(([key]) => key !== id)));
    };
    queue.current = queue.current.then(() => save(id, answer)).finally(saved);
  };
  return { picked, pick };
}

/** The one question of a meeting whose time is set, in the queue of answers. */
const COMING = 'coming';

export function MeetingCard({ group, onLeft }: { group: MeetingGroup; onLeft: (withdrawn: boolean) => void }) {
  const confirm = useConfirm();
  const groups = useGroupManager();
  const { sync, notifier } = useServices();
  const { locale, t } = useLocale();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  /** Owner: a line added to the invitation message; not stored. */
  const [inviteNote, setInviteNote] = useState('');
  const owner = group.role === 'owner';
  const { meeting } = group;
  const link = inviteLink(group.driveFileId, group.ownerKey);
  const chatLink = whatsappGroupLink(`${meeting.note ?? ''} ${meeting.where ?? ''}`);
  // A repeating meeting shows its next occurrence, and what it repeats on.
  const nextAt = nextMeetingStart(meeting, Date.now());
  const withHebrew = useWithHebrewDate();
  const startsAt = nextAt ?? meetingStart(meeting);
  const when = withHebrew(new Intl.DateTimeFormat(intlFor(locale), {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: meeting.timeZone,
  }).format(new Date(startsAt)), dayInZone(startsAt, meeting.timeZone));
  const polling = meeting.options !== undefined && meeting.chosen === undefined;
  // Members of an owner-only meeting answer blind: only the organizer's device can read the answers.
  const blind = group.visibility === 'owner-only' && group.role !== 'owner';
  const count = (answer: RsvpAnswer) => group.members.filter((m) => m.rsvp === answer).length;
  const answerLabel: Record<RsvpAnswer, string> = { yes: t.rsvpYes, no: t.rsvpNo, maybe: t.rsvpMaybe };
  const specs = calendarSpecs(group, Date.now());

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await sync.renewed();
      await fn();
    } catch (err) {
      setError(describeError(err, t));
    } finally {
      setBusy(false);
    }
  };

  const { picked, pick } = useAnswerQueue((_, answer) => run(() => groups.setRsvp(group.id, answer)));
  const mine = picked[COMING] ?? group.members.find((m) => m.isMe)?.rsvp;

  const addToCalendar = () => {
    setError(null);
    return addEventsToCalendar(specs).catch((err: unknown) => setError(err instanceof NoCalendarAppError ? t.noCalendarApp : describeError(err, t)));
  };

  const leave = () =>
    run(async () => {
      if (!(await confirm(owner ? t.confirmLeaveOwner : t.confirmLeaveMeeting, { confirmLabel: t.leaveMeeting }))) return;
      const { withdrawn } = await groups.leaveGroup(group.id);
      if (!owner && sync.accountId) await sync.requireGroupFiles().unshare(group.driveFileId, sync.accountId).catch(() => {});
      onLeft(withdrawn);
    });

  return (
    <section className="card group">
      <div className="group-head">
        <h2>{group.name}</h2>
        <p className="when">
          <span>{polling ? t.pollOpen : when}</span>
          <span className="chip">{t.meetingMinutes(meeting.durationMinutes)}</span>
          {meeting.recurrence && <span className="chip">{describeRecurrence(meeting.recurrence, t, locale)}</span>}
        </p>
        {meeting.where &&
          (/^https?:\/\//.test(meeting.where) ? (
            <p>
              <a className="btn primary" href={meeting.where} target="_blank" rel="noopener noreferrer">
                {t.meetingJoinLink}
              </a>
            </p>
          ) : (
            <p className="muted small">{meeting.where}</p>
          ))}
        {meeting.note && withoutWhatsappGroupLink(meeting.note) && <p>{withoutWhatsappGroupLink(meeting.note)}</p>}
        {chatLink && (
          <p>
            <a className="btn" href={chatLink} target="_blank" rel="noopener noreferrer">
              {t.meetingJoinWhatsapp}
            </a>
          </p>
        )}
        {owner && !editing && (
          <button className="session-link" onClick={() => setEditing(true)}>
            {t.edit}
          </button>
        )}
        {owner && editing && (
          <MeetingEditor
            group={group}
            busy={busy}
            onCancel={() => setEditing(false)}
            onSave={(patch) =>
              void run(async () => {
                await groups.updateMeeting(group.id, patch);
                setEditing(false);
                setNotice(t.groupSettingsSaved);
              })
            }
          />
        )}
      </div>

      {group.removed && <p className="error" role="status">{t.removedFromGroup}</p>}
      {group.awaitingApproval && <p className="muted small" role="status">{t.awaitingApprovalMeeting}</p>}
      {owner && <PendingMembers group={group} busy={busy} run={run} onNotice={setNotice} />}
      {polling ? (
        <PollSection group={group} busy={busy} owner={owner} run={run} />
      ) : (
        <>
      <div role="group" aria-label={t.rsvpTitle}>
        <h3 className="section-label">{t.rsvpTitle}</h3>
        <div className="actions tight">
          {RSVP_ANSWERS.map((a) => (
            <button key={a} className={`btn${mine === a ? ' primary' : ''}`} aria-pressed={mine === a} onClick={() => pick(COMING, a)}>
              {answerLabel[a]}
            </button>
          ))}
        </div>
      </div>

      {blind ? <p className="muted small">{t.privateBlindNote}</p> : <p className="muted small">{t.rsvpCounts(count('yes'), count('no'), count('maybe'))}</p>}
      <ul className="access-list">
        {group.members.map((m) => (
          <li key={m.memberId}>
            <span>
              {m.displayName}
              {m.isMe && <span className="muted"> ({t.you})</span>}
            </span>
            <span className="muted">{m.rsvp ? answerLabel[m.rsvp] : t.rsvpNone}</span>
          </li>
        ))}
      </ul>
        </>
      )}
      <p className="muted small">{t.meetingPrivacy}</p>

      {owner && (
        <label className="field">
          <span>{t.inviteNoteLabel}</span>
          <textarea rows={2} maxLength={300} value={inviteNote} onChange={(e) => setInviteNote(e.target.value)} />
        </label>
      )}
      <div className="actions group-actions meeting-actions">
        {!polling && isNative && (
          <button className="btn primary" onClick={() => void addToCalendar()}>
            <Icon name="calendar" />
            {t.meetingCalendar}
          </button>
        )}
        {!polling && !isNative && (
          <>
            {specs.map((spec) => (
              <a key={spec.uid} className="btn primary" href={googleCalendarUrl(spec)} target="_blank" rel="noopener noreferrer">
                <Icon name="calendar" />
                {specs.length === 1 ? t.openGoogleCalendar : `${t.openGoogleCalendar} · ${spec.start}`}
              </a>
            ))}
            <button className="btn" title={t.calendarFileHint} onClick={() => void addToCalendar()}>
              {t.calendarFile}
            </button>
          </>
        )}
        {owner && (
          <a className="btn" href={`https://wa.me/?text=${encodeURIComponent(t.inviteMeetingMessage(group.name, link, invitationExtra(t, meeting.note ?? '', inviteNote)))}`} target="_blank" rel="noopener noreferrer">
            {t.shareWhatsapp}
          </a>
        )}
        {owner && (
          <button
            className="btn"
            onClick={() =>
              void run(async () => {
                await navigator.clipboard.writeText(link);
                setNotice(t.linkCopiedSchedule);
              })
            }
          >
            <Icon name="copy" />
            {t.copyLink}
          </button>
        )}
      </div>

      {!polling && nextAt !== null && notifier && <MeetingReminder notifier={notifier} groupId={group.id} />}
      {!polling && <p className="muted small">{isNative ? t.nativeAlarmNote : t.meetingAlarmNote(MEETING_ALARM_MINUTES)}</p>}
      {notice && <p className="done-note" role="status">{notice}</p>}
      {error && <p className="error" role="alert">{error}</p>}
      <SealKeyBackup group={group} groups={groups} />
      {group.errorCode === 'signingKeyMissing' ? (
        <KeyMissingNotice group={group} groups={groups} />
      ) : (
        group.error && <p className="error" role="alert">{group.failure !== undefined ? describeError(group.failure, t) : t.groupError(group.error)}</p>
      )}
      <div className="actions tight">
        <button className="btn danger" disabled={busy} onClick={() => void leave()}>
          <Icon name="leave" />
          {t.leaveMeeting}
        </button>
      </div>
    </section>
  );
}

/** Opens the call services' own "new meeting" pages; the organizer copies the address they show into the place field. */
export function StartCallLinks() {
  const { t } = useLocale();
  return (
    <p className="muted small start-call">
      <a href="https://meet.google.com/new" target="_blank" rel="noopener noreferrer">
        {t.startMeet}
      </a>
      {' · '}
      <a href="https://zoom.us/start/videomeeting" target="_blank" rel="noopener noreferrer">
        {t.startZoom}
      </a>
    </p>
  );
}

const ANSWER_MARKS: readonly (readonly [RsvpAnswer, string])[] = [
  ['yes', '✓'],
  ['maybe', '?'],
  ['no', '✗'],
];

/** Who gave which answer to one time and how many they are, the yeses first; an answer nobody gave is left out. */
function VoteNames({ members, answerOf }: { members: readonly MemberView[]; answerOf: (m: MemberView) => RsvpAnswer | undefined }) {
  const { t } = useLocale();
  const answerLabel: Record<RsvpAnswer, string> = { yes: t.rsvpYes, no: t.rsvpNo, maybe: t.rsvpMaybe };
  const rows = ANSWER_MARKS.map(([answer, mark]) => ({ answer, mark, who: members.filter((m) => answerOf(m) === answer) })).filter((r) => r.who.length > 0);
  if (rows.length === 0) return <p className="muted small">{t.pollNoVotes}</p>;
  return (
    <dl className="votes">
      {rows.map((r) => (
        <div key={r.answer} data-answer={r.answer}>
          <dt>
            <span aria-hidden="true">{r.mark}</span> {answerLabel[r.answer]} ({r.who.length})
          </dt>
          <dd>
            {r.who.map((m, i) => (
              <span key={m.memberId}>
                {i > 0 && ', '}
                <bdi>{m.displayName}</bdi>
              </span>
            ))}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function PollSection({ group, busy, owner, run }: { group: MeetingGroup; busy: boolean; owner: boolean; run: (fn: () => Promise<void>) => Promise<void> }) {
  const confirm = useConfirm();
  const groups = useGroupManager();
  const { locale, t } = useLocale();
  const { meeting } = group;
  const answerLabel: Record<RsvpAnswer, string> = { yes: t.rsvpYes, no: t.rsvpNo, maybe: t.rsvpMaybe };
  const withHebrew = useWithHebrewDate();
  const format = new Intl.DateTimeFormat(intlFor(locale), { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', timeZone: meeting.timeZone });
  const blind = group.visibility === 'owner-only' && group.role !== 'owner';
  const saved = group.members.find((m) => m.isMe)?.votes ?? {};
  const { picked, pick } = useAnswerQueue((optionId, answer) => run(() => groups.setVote(group.id, optionId, answer)));
  const mine = { ...saved, ...picked };
  const voted = group.members.filter((m) => Object.keys(m.votes ?? {}).length > 0).length;
  // A member who answered earlier starts on the summary; the organizer always keeps the times in view, to choose one.
  const [finished, setFinished] = useState(() => !owner && Object.keys(saved).length > 0);

  const summary = (m: MemberView): string => {
    const answers = Object.values(m.votes ?? {});
    if (answers.length === 0) return t.pollJoinedNoAnswer;
    const n = (a: RsvpAnswer) => answers.filter((x) => x === a).length;
    return t.pollCounts(n('yes'), n('maybe'), n('no'));
  };

  const options = (meeting.options ?? []).map((o) => ({
    id: o.id,
    label: withHebrew(format.format(new Date(meetingStart({ ...meeting, startsAt: o.startsAt }))), o.startsAt.slice(0, 10), { year: false }),
    names: !blind && <VoteNames members={group.members} answerOf={(m) => (m.isMe ? mine[o.id] : m.votes?.[o.id])} />,
  }));

  return (
    <div>
      <h3 className="section-label">{t.pollTitle}</h3>
      {finished ? (
        <>
          <p className="done-note" role="status">
            {Object.keys(mine).length > 0 ? t.pollSavedNote : t.pollSkippedNote}
          </p>
          <button className="btn" onClick={() => setFinished(false)}>
            {t.pollChange}
          </button>
          {!blind && (
            <ul className="access-list poll-times" aria-label={t.pollTimesLabel}>
              {options.map((o) => (
                <li key={o.id}>
                  <div>
                    <p><strong>{o.label}</strong></p>
                    {o.names}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </>
      ) : (
        <>
          <ul className="access-list">
            {options.map((o) => (
              <li key={o.id}>
                <div role="group" aria-label={o.label}>
                  <p>{o.label}</p>
                  {o.names}
                  <div className="actions tight">
                    {RSVP_ANSWERS.map((a) => (
                      <button key={a} className={`btn${mine[o.id] === a ? ' primary' : ''}`} aria-pressed={mine[o.id] === a} onClick={() => pick(o.id, a)}>
                        {answerLabel[a]}
                      </button>
                    ))}
                    {owner && (
                      <button className="btn primary" disabled={busy} onClick={() => void run(async () => {
                        if (await confirm(t.pollChooseConfirm(o.label))) await groups.chooseTime(group.id, o.id);
                      })}>
                        {t.pollChoose}
                      </button>
                    )}
                  </div>
                </div>
              </li>
            ))}
          </ul>
          {!owner && (
            <button className="btn primary" onClick={() => setFinished(true)}>
              {t.pollDone}
            </button>
          )}
        </>
      )}
      <p className="muted small">{blind ? t.privateBlindNote : t.pollVoted(voted, group.members.length)}</p>
      {!blind && (
        <>
          <h3 className="section-label">{t.pollMembersTitle}</h3>
          <ul className="access-list" aria-label={t.pollMembersTitle}>
            {group.members.map((m) => (
              <li key={m.memberId}>
                <span>
                  {m.displayName}
                  {m.isMe && <span className="muted"> ({t.you})</span>}
                </span>
                <span className="muted">{summary(m)}</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
