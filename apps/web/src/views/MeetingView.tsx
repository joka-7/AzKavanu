import { RSVP_ANSWERS, googleCalendarUrl, meetingStart, toISODate, type EventSpec, type GroupView, type Meeting, type MeetingDraft, type RsvpAnswer } from '@kavanu/core';
import { useState } from 'react';
import { downloadEvents } from '../calendarFile';
import { useGroupManager, useLocale, useRepo, useServices } from '../context';
import { describeError } from '../errors';
import { intlFor } from '../i18n';
import { inviteLink } from '../inviteLink';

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
  const [length, setLength] = useState(String(initial?.durationMinutes ?? 60));
  const [where, setWhere] = useState('');
  const [note, setNote] = useState('');
  const [access, setAccess] = useState<'link' | 'accounts'>('link');
  const [emailsText, setEmailsText] = useState('');
  const [inviteNote, setInviteNote] = useState('');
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
    setBusy(true);
    try {
      await sync.renewed();
      await repo.setSetting('displayName', displayName.trim());
      await groups.createMeeting({
        name,
        displayName,
        startsAt: `${date}T${time}`,
        timeZone: zone,
        durationMinutes: Math.floor(Number(length)),
        where,
        note,
        access: access === 'link' ? { kind: 'link' } : { kind: 'accounts', emails },
        inviteMessage: (fileId, ownerKey) => t.inviteMessage(name.trim(), inviteLink(fileId, ownerKey), inviteNote.trim()),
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
      <label className="field narrow">
        <span>{t.meetingDate}</span>
        <input required type="date" value={date} onChange={(e) => setDate(e.target.value)} />
      </label>
      <label className="field narrow">
        <span>{t.meetingTime}</span>
        <input required type="time" value={time} onChange={(e) => setTime(e.target.value)} />
      </label>
      <label className="field narrow">
        <span>{t.meetingLength}</span>
        <input required type="number" min={1} max={1440} value={length} onChange={(e) => setLength(e.target.value)} />
      </label>
      <p className="muted small">{t.meetingZoneNote(zone)}</p>
      <label className="field">
        <span>{t.meetingWhere}</span>
        <input maxLength={300} value={where} onChange={(e) => setWhere(e.target.value)} />
      </label>
      <label className="field">
        <span>{t.meetingNote}</span>
        <textarea rows={2} maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} />
      </label>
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
      <p className="muted small">{t.meetingPrivacy}</p>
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
  return (
    <form
      className="form"
      onSubmit={(e) => {
        e.preventDefault();
        onSave({ startsAt: `${date}T${time}`, durationMinutes: Math.floor(Number(length)), where, note });
      }}
    >
      <label className="field narrow">
        <span>{t.meetingDate}</span>
        <input required type="date" value={date} onChange={(e) => setDate(e.target.value)} />
      </label>
      <label className="field narrow">
        <span>{t.meetingTime}</span>
        <input required type="time" value={time} onChange={(e) => setTime(e.target.value)} />
      </label>
      <label className="field narrow">
        <span>{t.meetingLength}</span>
        <input required type="number" min={1} max={1440} value={length} onChange={(e) => setLength(e.target.value)} />
      </label>
      <p className="muted small">{t.meetingZoneNote(meeting.timeZone)}</p>
      <label className="field">
        <span>{t.meetingWhere}</span>
        <input maxLength={300} value={where} onChange={(e) => setWhere(e.target.value)} />
      </label>
      <label className="field">
        <span>{t.meetingNote}</span>
        <textarea rows={2} maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} />
      </label>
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
  const groups = useGroupManager();
  const { sync } = useServices();
  const { locale, t } = useLocale();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const owner = group.role === 'owner';
  const { meeting } = group;
  const mine = group.members.find((m) => m.isMe)?.rsvp;
  const link = inviteLink(group.driveFileId, group.ownerKey);
  const when = new Intl.DateTimeFormat(intlFor(locale), {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: meeting.timeZone,
    timeZoneName: 'short',
  }).format(new Date(meetingStart(meeting)));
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
      if (!confirm(owner ? t.confirmLeaveOwner : t.confirmLeaveMeeting)) return;
      const { withdrawn } = await groups.leaveGroup(group.id);
      if (!owner && sync.accountId) await sync.requireGroupFiles().unshare(group.driveFileId, sync.accountId).catch(() => {});
      onLeft(withdrawn);
    });

  return (
    <section className="card group">
      <div className="group-head">
        <h2>{group.name}</h2>
        <p>
          {when} · {t.meetingMinutes(meeting.durationMinutes)}
        </p>
        {meeting.where && (
          <p className="muted small">
            {/^https?:\/\//.test(meeting.where) ? (
              <a href={meeting.where} target="_blank" rel="noopener noreferrer" dir="ltr">
                {meeting.where}
              </a>
            ) : (
              meeting.where
            )}
          </p>
        )}
        {meeting.note && <p>{meeting.note}</p>}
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

      <div role="group" aria-label={t.rsvpTitle}>
        <h3 className="section-label">{t.rsvpTitle}</h3>
        <div className="actions tight">
          {RSVP_ANSWERS.map((a) => (
            <button key={a} className={`btn${mine === a ? ' primary' : ''}`} aria-pressed={mine === a} disabled={busy} onClick={() => void run(() => groups.setRsvp(group.id, a))}>
              {answerLabel[a]}
            </button>
          ))}
        </div>
      </div>

      <p className="muted small">{t.rsvpCounts(count('yes'), count('no'), count('maybe'))}</p>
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
      <p className="muted small">{t.meetingPrivacy}</p>

      <div className="session-links">
        <button className="session-link" onClick={() => downloadEvents([spec])}>
          {t.meetingCalendar}
        </button>
        <a className="session-link" href={googleCalendarUrl(spec)} target="_blank" rel="noopener noreferrer">
          {t.meetingGoogleCalendar}
        </a>
        {owner && (
          <button
            className="session-link"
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
      {group.error && <p className="error" role="alert">{group.errorCode === 'signingKeyMissing' ? t.groupKeyMissing : group.failure !== undefined ? describeError(group.failure, t) : t.groupError(group.error)}</p>}
      <div className="actions tight">
        <button className="btn" disabled={busy} onClick={() => void leave()}>
          {t.leaveGroup}
        </button>
      </div>
    </section>
  );
}
