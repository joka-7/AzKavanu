import { GROUP_NOTE_MAX, MAX_MEETING_OPTIONS, RSVP_ANSWERS, googleCalendarUrl, meetingStart, toISODate, type EventSpec, type GroupView, type Meeting, type MemberView, type MeetingDraft, type RsvpAnswer } from '@kavanu/core';
import { useRef, useState } from 'react';
import { downloadEvents } from '../calendarFile';
import { useGroupManager, useLocale, useRepo, useServices } from '../context';
import { useConfirm } from '../confirm';
import { KeyMissingNotice } from './KeyMissingNotice';
import { PendingMembers } from './PendingMembers';
import { describeError } from '../errors';
import { intlFor } from '../i18n';
import { inviteLink } from '../inviteLink';
import { whatsappGroupLink, withoutWhatsappGroupLink } from '../platform/share';
import { NoteWithChat, invitationExtra } from './NoteWithChat';
import { TimeField } from './TimeField';

/** A meeting group, which has a meeting and no study track behind it. */
export type MeetingGroup = GroupView & { meeting: Meeting };

export function isMeeting(group: GroupView): group is MeetingGroup {
  return group.meeting !== undefined;
}

const hhmm = (d: Date): string => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;

/** The meeting as a calendar event in this device's own time zone, whatever zone it was made in. */
function calendarSpec(group: MeetingGroup): EventSpec {
  const start = new Date(meetingStart(group.meeting));
  const where = group.meeting.where;
  return {
    uid: `meeting-${group.id}@az-kavanu`,
    title: group.name,
    description: [group.meeting.note, where].filter(Boolean).join('\n'),
    ...(where && /^https?:\/\//.test(where) ? { url: where } : {}),
    date: toISODate(start),
    start: hhmm(start),
    durationMin: group.meeting.durationMinutes,
    repeat: { freq: 'none', end: { type: 'never' } },
    alarmMinutes: 30,
  };
}

/** A draft's start as the date and time on this device's clock, which is what the form's fields hold. */
function deviceDateAndTime(draft: MeetingDraft): { date: string; time: string } {
  const start = new Date(meetingStart(draft));
  return { date: toISODate(start), time: hhmm(start) };
}

/** `initial` (from a LetsTalk link) only fills the fields in; nothing is created until Create is tapped. */
export function CreateMeetingPanel({ onDone, initial }: { onDone: () => void; initial?: MeetingDraft | undefined }) {
  const repo = useRepo();
  const { sync } = useServices();
  const groups = useGroupManager();
  const { t } = useLocale();
  const zone = new Intl.DateTimeFormat().resolvedOptions().timeZone;
  const [name, setName] = useState(initial?.name ?? '');
  const [displayName, setDisplayName] = useState(repo.setting('displayName', ''));
  const [date, setDate] = useState(() => (initial ? deviceDateAndTime(initial).date : ''));
  const [time, setTime] = useState(() => (initial ? deviceDateAndTime(initial).time : '19:00'));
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
    if (poll && new Set(times).size !== times.length) return setError(t.pollDuplicate);
    setBusy(true);
    try {
      await sync.renewed();
      await repo.setSetting('displayName', displayName.trim());
      await groups.createMeeting({
        name,
        displayName,
        startsAt: poll ? (times[0] ?? '') : `${date}T${time}`,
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
          {t.meetingFromLetsTalk}
        </p>
      )}
      <label className="field">
        <span>{t.groupName}</span>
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
              <input
                required
                type="date"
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
            <span>{t.meetingDate}</span>
            <input required type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </label>
          <div className="field narrow">
            <span>{t.meetingTime}</span>
            <TimeField label={t.meetingTime} value={time} onChange={setTime} />
          </div>
        </>
      )}
      <label className="field narrow">
        <span>{t.meetingLength}</span>
        <input required type="number" min={1} max={1440} value={length} onChange={(e) => setLength(e.target.value)} />
      </label>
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
          {t.create}
        </button>
        <button type="button" className="btn" onClick={onDone}>
          {t.cancel}
        </button>
      </div>
    </form>
  );
}

/** Owner: change when or where the meeting is, in the time zone it was made in. */
function MeetingEditor({ group, onSave, onCancel, busy }: { group: MeetingGroup; onSave: (patch: { startsAt: string; durationMinutes: number; where: string; note: string }) => void; onCancel: () => void; busy: boolean }) {
  const { t } = useLocale();
  const { meeting } = group;
  const [date, setDate] = useState(meeting.startsAt.slice(0, 10));
  const [time, setTime] = useState(meeting.startsAt.slice(11));
  const [length, setLength] = useState(String(meeting.durationMinutes));
  const [where, setWhere] = useState(meeting.where ?? '');
  const [note, setNote] = useState(meeting.note ?? '');
  const polling = meeting.options !== undefined && meeting.chosen === undefined;
  return (
    <form
      className="form"
      onSubmit={(e) => {
        e.preventDefault();
        onSave({ startsAt: polling ? meeting.startsAt : `${date}T${time}`, durationMinutes: Math.floor(Number(length)), where, note });
      }}
    >
      {!polling && (
        <>
          <label className="field narrow">
            <span>{t.meetingDate}</span>
            <input required type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </label>
          <div className="field narrow">
            <span>{t.meetingTime}</span>
            <TimeField label={t.meetingTime} value={time} onChange={setTime} />
          </div>
        </>
      )}
      <label className="field narrow">
        <span>{t.meetingLength}</span>
        <input required type="number" min={1} max={1440} value={length} onChange={(e) => setLength(e.target.value)} />
      </label>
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
          {t.save}
        </button>
        <button type="button" className="btn" onClick={onCancel}>
          {t.cancel}
        </button>
      </div>
    </form>
  );
}

export function MeetingCard({ group, onLeft }: { group: MeetingGroup; onLeft: (withdrawn: boolean) => void }) {
  const confirm = useConfirm();
  const groups = useGroupManager();
  const { sync } = useServices();
  const { locale, t } = useLocale();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  /** Owner: a line added to the invitation message; not stored. */
  const [inviteNote, setInviteNote] = useState('');
  const owner = group.role === 'owner';
  const { meeting } = group;
  // A tapped answer shows at once; the saved one takes over when the save has finished.
  const [picked, setPicked] = useState<RsvpAnswer | null>(null);
  const mine = picked ?? group.members.find((m) => m.isMe)?.rsvp;
  const link = inviteLink(group.driveFileId, group.ownerKey);
  const chatLink = whatsappGroupLink(`${meeting.note ?? ''} ${meeting.where ?? ''}`);
  const when = new Intl.DateTimeFormat(intlFor(locale), {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: meeting.timeZone,
  }).format(new Date(meetingStart(meeting)));
  const polling = meeting.options !== undefined && meeting.chosen === undefined;
  // Members of an owner-only meeting answer blind: only the organizer's device can read the answers.
  const blind = group.visibility === 'owner-only' && group.role !== 'owner';
  const count = (answer: RsvpAnswer) => group.members.filter((m) => m.rsvp === answer).length;
  const answerLabel: Record<RsvpAnswer, string> = { yes: t.rsvpYes, no: t.rsvpNo, maybe: t.rsvpMaybe };
  const spec = calendarSpec(group);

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
            <button key={a} className={`btn${mine === a ? ' primary' : ''}`} aria-pressed={mine === a} disabled={busy} onClick={() => {
                setPicked(a);
                void run(() => groups.setRsvp(group.id, a)).finally(() => setPicked(null));
              }}>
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
        {!polling && (
          <>
            <button className="btn primary" onClick={() => downloadEvents([spec])}>
              {t.meetingCalendar}
            </button>
            <a className="btn" href={googleCalendarUrl(spec)} target="_blank" rel="noopener noreferrer">
              {t.meetingGoogleCalendar}
            </a>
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
            {t.copyLink}
          </button>
        )}
      </div>

      {notice && <p className="done-note" role="status">{notice}</p>}
      {error && <p className="error" role="alert">{error}</p>}
      {group.errorCode === 'signingKeyMissing' ? (
        <KeyMissingNotice group={group} groups={groups} />
      ) : (
        group.error && <p className="error" role="alert">{group.failure !== undefined ? describeError(group.failure, t) : t.groupError(group.error)}</p>
      )}
      <div className="actions tight">
        <button className="btn danger" disabled={busy} onClick={() => void leave()}>
          {t.leaveMeeting}
        </button>
      </div>
    </section>
  );
}

/** Opens the call services' own "new meeting" pages; the organizer copies the address they show into the place field. */
function StartCallLinks() {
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

function PollSection({ group, busy, owner, run }: { group: MeetingGroup; busy: boolean; owner: boolean; run: (fn: () => Promise<void>) => Promise<void> }) {
  const confirm = useConfirm();
  const groups = useGroupManager();
  const { locale, t } = useLocale();
  const { meeting } = group;
  const answerLabel: Record<RsvpAnswer, string> = { yes: t.rsvpYes, no: t.rsvpNo, maybe: t.rsvpMaybe };
  const format = new Intl.DateTimeFormat(intlFor(locale), { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', timeZone: meeting.timeZone });
  const blind = group.visibility === 'owner-only' && group.role !== 'owner';
  const saved = group.members.find((m) => m.isMe)?.votes ?? {};
  // A tapped answer shows at once; the saved one replaces it when the save has finished.
  const [picked, setPicked] = useState<Record<string, RsvpAnswer>>({});
  const mine = { ...saved, ...picked };
  const voted = group.members.filter((m) => Object.keys(m.votes ?? {}).length > 0).length;
  // A member who answered earlier starts on the summary; the organizer always keeps the times in view, to choose one.
  const [finished, setFinished] = useState(() => !owner && Object.keys(saved).length > 0);

  const vote = (optionId: string, answer: RsvpAnswer) => {
    setPicked((p) => ({ ...p, [optionId]: answer }));
    void run(() => groups.setVote(group.id, optionId, answer)).finally(() =>
      setPicked((p) => Object.fromEntries(Object.entries(p).filter(([id]) => id !== optionId))),
    );
  };
  const summary = (m: MemberView): string => {
    const answers = Object.values(m.votes ?? {});
    if (answers.length === 0) return t.pollJoinedNoAnswer;
    const n = (a: RsvpAnswer) => answers.filter((x) => x === a).length;
    return t.pollCounts(n('yes'), n('maybe'), n('no'));
  };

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
        </>
      ) : (
        <>
          <ul className="access-list">
            {(meeting.options ?? []).map((o) => {
              const tally = (answer: RsvpAnswer) => group.members.filter((m) => m.votes?.[o.id] === answer).length;
              const label = format.format(new Date(meetingStart({ ...meeting, startsAt: o.startsAt })));
              return (
                <li key={o.id}>
                  <div role="group" aria-label={label}>
                    <p>{label}</p>
                    {!blind && <p className="muted small">{t.pollCounts(tally('yes'), tally('maybe'), tally('no'))}</p>}
                    <div className="actions tight">
                      {RSVP_ANSWERS.map((a) => (
                        <button key={a} className={`btn${mine[o.id] === a ? ' primary' : ''}`} aria-pressed={mine[o.id] === a} disabled={busy} onClick={() => vote(o.id, a)}>
                          {answerLabel[a]}
                        </button>
                      ))}
                      {owner && (
                        <button className="btn primary" disabled={busy} onClick={() => void run(async () => {
                          if (await confirm(t.pollChooseConfirm(label))) await groups.chooseTime(group.id, o.id);
                        })}>
                          {t.pollChoose}
                        </button>
                      )}
                    </div>
                  </div>
                </li>
              );
            })}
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
