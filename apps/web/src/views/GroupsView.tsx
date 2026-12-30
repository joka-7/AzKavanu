import { GROUP_NOTE_MAX, GroupFileChangedError, meetingStart, toISODate, weeklySummary, SUMMARY_PERIODS, type GroupMode, type GroupPreview, type GroupView, type MeetingDraft, type SiyumView, type SummaryPeriod, type TrackTemplate } from '@kavanu/core';
import { lazy, Suspense, useEffect, useState } from 'react';
import { useGroupManager, useGroups, useLocale, useRepo, useServices, useSyncStatus } from '../context';
import { describeSchedule } from '../describe';
import { describeError } from '../errors';
import { dayInZone, useWithHebrewDate } from '../hebrewDate';
import { intlFor } from '../i18n';
import { inviteLink } from '../inviteLink';
import { AuthRequiredError } from '../platform/googleAuth';
import { DriveHttpError } from '../platform/googleDrive';
import type { PersonWithAccess } from '../platform/googleGroupFiles';
import { canShare, parseInvitePhones, shareText, whatsappGroupLink, withoutWhatsappGroupLink } from '../platform/share';
import { EventPanel } from './EventPanel';

const TracksView = lazy(() => import('./TracksView').then((m) => ({ default: m.TracksView })));
const NEW_TRACK = '__new__';
import { Icon } from './Icon';
import { MoreOptionsSummary } from './MoreOptionsSummary';
import { Linkified } from './Linkified';
import { Sheet } from './Sheet';
import { CreateMeetingPanel, MeetingCard, StartCallLinks, isMeeting } from './MeetingView';
import { NoteWithChat, invitationExtra } from './NoteWithChat';
import { grantFileAccess, pickerAvailable } from '../platform/picker';
import { useConfirm } from '../confirm';
import { KeyMissingNotice } from './KeyMissingNotice';
import { SealKeyBackup } from './SealKeyBackup';
import { SigningKeyLock } from './SigningKeyLock';
import { PendingMembers } from './PendingMembers';
import { NEW_SIYUM, SiyumBoard, SiyumFields, SiyumTarget, siyumOfDraft, siyumTitle, spanOf } from './SiyumView';

/** What one tab of the two shows; both are kept in the same kind of shared file. */
type Props = { onOpenSettings: () => void } & (
  | {
      kind: 'study';
      join: { fileId: string; ownerKey?: string } | null;
      onJoinHandled: () => void;
      /** The invitation was to a meeting, which is listed on the other tab. */
      onMeetingJoined: (id: string) => void;
    }
  | {
      kind: 'meetings';
      /** The meeting an invitation just led to. */
      joinedMeeting: string | null;
      /** A meeting link: opens the new-meeting form filled in; nothing is created from it. */
      meetingDraft: MeetingDraft | null;
      onMeetingDraftHandled: () => void;
    }
);

/** A group that studies a track, or that divides a text to finish it together, as opposed to a meeting. */
type StudyGroup = GroupView & ({ track: TrackTemplate; siyum?: undefined } | { track?: undefined; siyum: SiyumView });
const isStudy = (g: GroupView): g is StudyGroup => (g.track !== undefined) !== (g.siyum !== undefined);

/** The card for a group of either kind. */
function GroupOrMeetingCard({ group, onLeft }: { group: GroupView; onLeft: (withdrawn: boolean) => void }) {
  if (isMeeting(group)) return <MeetingCard group={group} onLeft={onLeft} />;
  return isStudy(group) ? <GroupCard group={group} onLeft={onLeft} /> : null;
}

export function GroupsView(props: Props) {
  const { kind, onOpenSettings } = props;
  const join = props.kind === 'study' ? props.join : null;
  const meetingDraft = props.kind === 'meetings' ? props.meetingDraft : null;
  const joinedMeeting = props.kind === 'meetings' ? props.joinedMeeting : null;
  const { t } = useLocale();
  const { sync } = useServices();
  const groups = useGroups();
  const status = useSyncStatus();
  useEffect(() => {
    if (!sync.connected) sync.prepareSignIn();
  }, [sync]);
  const [creating, setCreating] = useState(false);
  /** A group just created or joined, whose study we offer to put in the calendar. */
  const [calendarPrompt, setCalendarPrompt] = useState<string | null>(joinedMeeting);
  const [joinedId, setJoinedId] = useState<string | null>(joinedMeeting);
  const [justGranted, setJustGranted] = useState(false);
  /** Set after leaving a group whose file still holds this member's days; the card itself is gone by then. */
  const [leftNote, setLeftNote] = useState(false);

  const title = join ? t.joinTitle : kind === 'meetings' ? t.meetings : t.navGroups;
  const shown = (g: GroupView) => isMeeting(g) === (kind === 'meetings');
  if (!groups) return <section className="card"><p>{t.groupsUnavailable}</p></section>;
  // While the sign-in waits to be renewed, the groups stay on screen from this device's copy; the
  // reconnect banner above covers it. Only a device never connected needs Drive first.
  if (!sync.connected) {
    const saved = groups.groups().filter(shown);
    return (
      <div className="stack">
      <section className="card">
        <h2>{title}</h2>
        <p>{t.groupsNeedDrive}</p>
        {meetingDraft && <p role="status"><strong>{t.meetingWaiting}</strong></p>}
        <div className="actions">
          <button className="btn primary" onClick={() => void sync.connect()}>
            {t.driveConnect}
          </button>
          <button className="btn" onClick={onOpenSettings}>
            {t.navSettings}
          </button>
        </div>
      </section>
      {saved.length > 0 && <p className="muted small">{t.groupsOfflineNote}</p>}
      {saved.map((g) => (
        <GroupOrMeetingCard key={g.id} group={g} onLeft={() => {}} />
      ))}
      </div>
    );
  }

  if (!sync.hasGroupAccess() && !justGranted) {
    // Only a fresh token says whether access was granted; until then (offline, mid-sync) don't ask.
    if (status.state !== 'synced') {
      return (
        <section className="card">
          <h2>{title}</h2>
          <p className="muted">{t.groupsWaitingForDrive}</p>
        </section>
      );
    }
    return <GroupAccessCard title={title} waiting={meetingDraft !== null} onGranted={() => setJustGranted(true)} />;
  }

  const list = groups.groups().filter(shown);
  const joinedName = groups.groups().find((g) => g.id === joinedId)?.name;
  return (
    <div className="stack">
      {calendarPrompt && <CalendarPrompt groupId={calendarPrompt} onClose={() => setCalendarPrompt(null)} />}
      {props.kind === 'study' && props.join && (
        <JoinPanel
          fileId={props.join.fileId}
          ownerKey={props.join.ownerKey}
          onDone={props.onJoinHandled}
          onJoined={(id) => {
            const joined = groups.groups().find((g) => g.id === id);
            if (joined && isMeeting(joined)) return props.onMeetingJoined(id);
            setJoinedId(id);
            setCalendarPrompt(id);
          }}
        />
      )}
      {joinedName !== undefined && (
        <p className="done-note" role="status">
          {t.joinedNote(joinedName)} <button className="btn" onClick={() => setJoinedId(null)}>{t.dismiss}</button>
        </p>
      )}
      {leftNote && (
        <p className="done-note" role="status">
          {t.leftNotWithdrawn} <button className="btn" onClick={() => setLeftNote(false)}>{t.dismiss}</button>
        </p>
      )}
      {!creating && !meetingDraft && (
        <div className="list-head">
          <h2>{kind === 'meetings' ? t.meetings : t.studyGroups}</h2>
          <button className="btn primary" onClick={() => setCreating(true)}>
            {kind === 'meetings' ? t.newMeeting : t.newGroup}
          </button>
        </div>
      )}
      {props.kind === 'study' && creating && (
        <CreatePanel
          onDone={(createdId) => {
            setCreating(false);
            if (createdId) setCalendarPrompt(createdId);
          }}
        />
      )}
      {props.kind === 'meetings' && (creating || meetingDraft) && (
        <CreateMeetingPanel
          // A new link replaces what an earlier one filled in.
          key={meetingDraft ? JSON.stringify(meetingDraft) : 'new'}
          initial={meetingDraft ?? undefined}
          onDone={() => {
            setCreating(false);
            props.onMeetingDraftHandled();
          }}
        />
      )}
      {list.length === 0 && !creating && !join && !meetingDraft && <p className="empty">{kind === 'meetings' ? t.noMeetingsYet : t.noGroupsYet}</p>}
      {list.map((g) => (
        <GroupOrMeetingCard key={g.id} group={g} onLeft={(withdrawn) => setLeftNote(!withdrawn)} />
      ))}
    </div>
  );
}

/** Explains, before Google asks, why groups need the group-files permission. */
function GroupAccessCard({ title, waiting, onGranted }: { title: string; waiting: boolean; onGranted: () => void }) {
  const { t } = useLocale();
  const { sync } = useServices();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const allow = async () => {
    setBusy(true);
    setError(null);
    try {
      if (await sync.requestGroupAccess()) onGranted();
      else setError(t.groupsAccessDenied);
    } catch (err) {
      setError(err instanceof AuthRequiredError ? t.groupsAccessDenied : describeError(err, t));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="card">
      <h2>{title}</h2>
      {waiting && <p role="status"><strong>{t.meetingWaiting}</strong></p>}
      <p>
        <strong>{t.groupsAccessTitle}</strong>
      </p>
      <p>{t.groupsAccessExplain}</p>
      {error && <p className="error" role="alert">{error}</p>}
      <button className="btn primary" onClick={() => void allow()} disabled={busy}>
        {t.groupsAccessButton}
      </button>
    </section>
  );
}

function CreatePanel({ onDone }: { onDone: (createdId?: string) => void }) {
  const repo = useRepo();
  const { sync } = useServices();
  const groups = useGroupManager();
  const { t } = useLocale();
  const tracks = repo.tracks().filter((x) => !x.archived);
  const [name, setName] = useState('');
  const [displayName, setDisplayName] = useState(repo.setting('displayName', ''));
  const [trackId, setTrackId] = useState(tracks[0]?.id ?? '');
  /** The track screen is open to make the group's track; this form keeps what was typed and comes back when it ends. */
  const [makingTrack, setMakingTrack] = useState(false);
  const [description, setDescription] = useState('');
  const [callLink, setCallLink] = useState('');
  const [maxMembers, setMaxMembers] = useState('');
  const [approval, setApproval] = useState(false);
  /** Set while the group divides a text between its members instead of sharing a track. */
  const [siyum, setSiyum] = useState<typeof NEW_SIYUM | null>(null);
  const [mode, setMode] = useState<GroupMode>('schedule');
  const [access, setAccess] = useState<'link' | 'accounts'>('link');
  // Shared progress is edited by everyone who can open it, so it starts closed to the link.
  const [ownerOnly, setOwnerOnly] = useState(false);
  const chooseMode = (choice: GroupMode | 'private') => {
    const m = choice === 'private' ? 'progress' : choice;
    setMode(m);
    setOwnerOnly(choice === 'private');
    setAccess(m === 'progress' ? 'accounts' : 'link');
  };
  const choice = mode === 'progress' && ownerOnly ? 'private' : mode;
  const [emailsText, setEmailsText] = useState('');
  const [inviteNote, setInviteNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const trackSheet = makingTrack && (
    <Sheet title={t.newTrack} onClose={() => setMakingTrack(false)}>
      <Suspense fallback={<p className="muted" role="status">{t.loading}</p>}>
        <TracksView
          startNew
          onSaved={(id) => {
            setTrackId(id);
            setMakingTrack(false);
          }}
          onCancel={() => setMakingTrack(false)}
        />
      </Suspense>
    </Sheet>
  );

  const kindChoice = (
    <fieldset className="field">
      <legend>{t.siyumKindTitle}</legend>
      <div className="choice-rows">
        {([false, true] as const).map((together) => (
          <label key={String(together)} className="choice-row">
            <input
              type="radio"
              name="group-kind"
              checked={(siyum !== null) === together}
              onChange={() => {
                setSiyum(together ? NEW_SIYUM : null);
                chooseMode(together ? 'private' : 'schedule');
              }}
            />
            <span>
              <strong>{together ? t.siyumKind : t.siyumKindTrack}</strong>
              <br />
              <span className="muted small">{together ? t.siyumKindHelp : t.siyumKindTrackHelp}</span>
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );

  if (tracks.length === 0 && !siyum) {
    return (
      <>
      <section className="card">
        {kindChoice}
        <p>{t.groupNeedsTrack}</p>
        <button className="btn primary" onClick={() => setMakingTrack(true)}>
          <Icon name="plus" />
          {t.groupNewTrack}
        </button>
        <button className="btn" onClick={() => onDone()}>
          <Icon name="close" />
          {t.cancel}
        </button>
      </section>
      {trackSheet}
      </>
    );
  }

  const submit = async () => {
    setError(null);
    const emails = emailsText.split(/[\s,;]+/).filter(Boolean);
    const invalid = emails.filter((e) => !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e));
    if (mode === 'schedule' && access === 'accounts') {
      if (emails.length === 0) return setError(t.emailsNeeded);
      if (invalid.length > 0) return setError(t.emailsInvalid(invalid.join(', ')));
    }
    const divided = siyum ? siyumOfDraft(siyum) : undefined;
    if (divided === null) return setError(t.siyumPickSome);
    setBusy(true);
    try {
      await sync.renewed();
      if (mode === 'progress') await repo.setSetting('displayName', displayName.trim());
      const max = Math.floor(Number(maxMembers));
      const id = await groups.createGroup({
        name,
        displayName,
        ...(divided ? { siyum: divided } : { trackId }),
        description,
        ...(callLink.trim() ? { callLink: callLink.trim() } : {}),
        mode,
        ...(ownerOnly ? { visibility: 'owner-only' as const } : {}),
        inviteMessage: (fileId, ownerKey) => t.inviteMessage(name.trim(), inviteLink(fileId, ownerKey), invitationExtra(t, description, inviteNote, callLink.trim())),
        ...(access === 'link' ? { access: { kind: 'link' as const } } : mode === 'schedule' ? { access: { kind: 'accounts' as const, emails } } : {}),
        ...(mode === 'progress' && max >= 2 ? { maxMembers: Math.min(100, max) } : {}),
        ...(mode === 'progress' && approval ? { approval: true } : {}),
      });
      onDone(id);
    } catch (err) {
      setError(describeError(err, t));
      setBusy(false);
    }
  };

  return (
    <>
    <form
      className="card form"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <h2>{t.newGroup}</h2>
      <p className="muted small">{t.requiredNote}</p>
      <label className="field">
        <span>{t.groupName}</span>
        <input required maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />
      </label>
      {kindChoice}
      {siyum && <SiyumFields draft={siyum} onChange={setSiyum} />}
      <fieldset className="field">
        <legend>{siyum ? t.siyumModeTitle : t.groupModeTitle}</legend>
        <div className="choice-rows">
          {(siyum ? (['private', 'progress', 'schedule'] as const) : (['schedule', 'progress', 'private'] as const)).map((m) => (
            <label key={m} className="choice-row">
              <input type="radio" name="group-mode" checked={choice === m} onChange={() => chooseMode(m)} />
              <span>
                <strong>{(siyum ? { schedule: t.siyumModeSchedule, progress: t.siyumModeProgress, private: t.siyumModePrivate } : { schedule: t.modeSchedule, progress: t.modeProgress, private: t.modePrivate })[m]}</strong>
                <br />
                <span className="muted small">{(siyum ? { schedule: t.siyumModeScheduleHelp, progress: t.siyumModeProgressHelp, private: t.siyumModePrivateHelp } : { schedule: t.modeScheduleHelp, progress: t.modeProgressHelp, private: t.modePrivateHelp })[m]}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      {mode === 'progress' && (
        <label className="field">
          <span>{t.yourName}</span>
          <input required maxLength={60} value={displayName} onChange={(e) => setDisplayName(e.target.value)} />
        </label>
      )}
      {!siyum && (
      <label className="field">
        <span>{t.groupTrack}</span>
        <select value={trackId} onChange={(e) => (e.target.value === NEW_TRACK ? setMakingTrack(true) : setTrackId(e.target.value))}>
          {tracks.map((tr) => (
            <option key={tr.id} value={tr.id}>
              {tr.title}
            </option>
          ))}
          <option value={NEW_TRACK}>{t.groupNewTrack}</option>
        </select>
      </label>
      )}
      {mode === 'progress' && <p className="muted small">{siyum ? (ownerOnly ? t.siyumPrivateAccess : t.siyumOpenJoin) : ownerOnly ? t.privateAccessNote : t.groupPrivacy}</p>}
      <details className="form-more">
        <MoreOptionsSummary inside={mode === 'progress' ? t.moreInGroupMembers : t.moreInGroup} />
      <NoteWithChat initial={description} noteLabel={t.groupDescription} max={GROUP_NOTE_MAX} onChange={setDescription} />
      <label className="field">
        <span>{t.callLinkLabel}</span>
        <input type="url" dir="ltr" maxLength={300} placeholder="https://" value={callLink} onChange={(e) => setCallLink(e.target.value)} />
      </label>
      <p className="muted small">{t.groupCallHint}</p>
      <StartCallLinks />
      {mode === 'progress' && (
        <>
          <label className="field narrow">
            <span>{t.groupMax}</span>
            <input type="number" min={2} max={100} value={maxMembers} onChange={(e) => setMaxMembers(e.target.value)} />
          </label>
          <label className="choice">
            <input type="checkbox" checked={approval} onChange={(e) => setApproval(e.target.checked)} /> {t.groupApproval}
          </label>
          <p className="muted small">{t.groupApprovalHint}</p>
        </>
      )}
      <fieldset className="field">
        <legend>{t.joinWho}</legend>
        <div className="choice-rows">
          {(['link', 'accounts'] as const).map((a) => (
            <label key={a} className="choice-row">
              <input type="radio" name="group-access" checked={access === a} onChange={() => setAccess(a)} />
              <span>
                <strong>{a === 'link' ? t.accessLink : mode === 'progress' ? t.accessInvited : t.accessAccounts}</strong>
                <br />
                <span className="muted small">
                  {a === 'link' ? (mode === 'progress' ? t.accessLinkEditHelp : t.accessLinkHelp) : mode === 'progress' ? t.accessInvitedHelp : t.accessAccountsHelp}
                </span>
              </span>
            </label>
          ))}
        </div>
        {mode === 'schedule' && access === 'accounts' && (
          <textarea
            rows={3}
            dir="ltr"
            aria-label={t.accountsLabel}
            placeholder="name@example.com"
            value={emailsText}
            onChange={(e) => setEmailsText(e.target.value)}
          />
        )}
        {mode === 'schedule' && access === 'accounts' && (
          <>
            <label className="field">
              <span>{t.inviteNoteLabel}</span>
              <textarea rows={2} maxLength={300} value={inviteNote} onChange={(e) => setInviteNote(e.target.value)} />
            </label>
            <p className="muted small">{t.inviteNoteHelp}</p>
          </>
        )}
      </fieldset>
      </details>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="actions">
        <button type="submit" className="btn primary" disabled={busy}>
          <Icon name="plus" />
          {t.create}
        </button>
        <button type="button" className="btn" onClick={() => onDone()}>
          <Icon name="close" />
          {t.cancel}
        </button>
      </div>
    </form>
      {trackSheet}
    </>
  );
}

function JoinPanel({ fileId, ownerKey, onDone, onJoined }: { fileId: string; ownerKey: string | undefined; onDone: () => void; onJoined: (groupId: string) => void }) {
  const confirm = useConfirm();
  const repo = useRepo();
  const groups = useGroupManager();
  const { sync } = useServices();
  const { locale, t, cycles } = useLocale();
  const withHebrew = useWithHebrewDate();
  const [info, setInfo] = useState<GroupPreview | null>(null);
  const [displayName, setDisplayName] = useState(repo.setting('displayName', ''));
  const [trackId, setTrackId] = useState('');
  const [contact, setContact] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const lookup = async () => {
    setBusy(true);
    setError(null);
    try {
      await sync.renewed();
      try {
        setInfo(await groups.peek(fileId, ownerKey));
      } catch (err) {
        // Not yet visible to this app: ask the user to grant access to this one file.
        if (!(err instanceof DriveHttpError) || !err.accessDenied) throw err;
        if (!pickerAvailable()) throw new Error(t.joinNeedsPicker, { cause: err });
        if (!(await grantFileAccess(fileId, await sync.token()))) return;
        setInfo(await groups.peek(fileId, ownerKey));
      }
    } catch (err) {
      setError(err instanceof DriveHttpError && err.accessDenied ? t.joinNoAccess : describeError(err, t));
    } finally {
      setBusy(false);
    }
  };

  const join = async () => {
    setBusy(true);
    setError(null);
    try {
      // The person may have joined on another device: until that is here, this one would join as someone new.
      await sync.caughtUp();
      // Without the owner's key in the link, whatever key the file holds is trusted from now on.
      if (info?.signed && !ownerKey && !(await confirm(t.confirmJoinWithoutKey, { confirmLabel: t.join }))) {
        setBusy(false);
        return;
      }
      const input = { fileId, displayName, trackId: trackId || null, ...(ownerKey ? { ownerKey } : {}), ...(info?.approval && contact.trim() ? { contact: contact.trim() } : {}) };
      let id: string;
      try {
        id = await groups.joinGroup(input);
      } catch (err) {
        // The link is for another file than the group this member is in: only move on their say-so.
        if (!(err instanceof GroupFileChangedError) || !(await confirm(t.confirmSwitchFile))) throw err;
        id = await groups.joinGroup({ ...input, switchFile: true });
      }
      onDone(); // First: it clears the invitation from the address, before a move to another tab adds an entry.
      onJoined(id);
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
        void (info ? join() : lookup());
      }}
    >
      <h2>{t.joinTitle}</h2>
      {!info ? (
        <p className="muted">{t.joinPickFile}</p>
      ) : (
        <>
          <p>
            <strong>{info.name}</strong>
            {info.mode === 'progress' && <> · {t.groupMembers(info.memberCount, info.maxMembers)}</>}
            <br />
            <span className="muted">
              {info.track
                ? `${info.track.title} · ${describeSchedule(info.track.schedule, t, cycles, locale)}`
                : info.meeting
                  ? `${withHebrew(new Intl.DateTimeFormat(intlFor(locale), { dateStyle: 'full', timeStyle: 'short', timeZone: info.meeting.timeZone }).format(new Date(meetingStart(info.meeting))), dayInZone(meetingStart(info.meeting), info.meeting.timeZone))} · ${info.meeting.timeZone}`
                  : info.siyum
                    ? [t.siyumKind, siyumTitle(info.siyum.curriculum, spanOf(info.siyum.scope), locale, t), info.siyum.dedication].filter(Boolean).join(' · ')
                    : ''}
            </span>
            {info.description && (
              <>
                <br />
                {withoutWhatsappGroupLink(info.description)}
              </>
            )}
          </p>
          {info.mode === 'progress' && (
            <label className="field">
              <span>{t.yourName}</span>
              <input required maxLength={60} value={displayName} onChange={(e) => setDisplayName(e.target.value)} />
            </label>
          )}
          {info.approval && (
            <>
              <label className="field">
                <span>{t.joinContact}</span>
                <input type="tel" dir="ltr" maxLength={40} placeholder="050-123-4567" value={contact} onChange={(e) => setContact(e.target.value)} />
              </label>
              <p className="muted small">{info.visibility === 'owner-only' ? t.joinContactPrivate : t.joinContactHint}</p>
            </>
          )}
          {info.track && (
            <label className="field">
              <span>{t.joinTrackChoice}</span>
              <select value={trackId} onChange={(e) => setTrackId(e.target.value)}>
                <option value="">{t.joinNewTrack(info.track.title)}</option>
                {repo.tracks().map((tr) => (
                  <option key={tr.id} value={tr.id}>
                    {tr.title}
                  </option>
                ))}
              </select>
            </label>
          )}
          <p className="muted small">{info.siyum ? (info.mode === 'schedule' ? t.siyumScheduleJoin : info.visibility === 'owner-only' ? t.siyumPrivateJoin : t.siyumOpenJoin) : info.visibility === 'owner-only' ? t.privateJoinNote : info.meeting ? t.meetingPrivacy : info.mode === 'schedule' ? t.scheduleJoinNote : t.groupPrivacy}</p>
        </>
      )}
      {error && <p className="error" role="alert">{error}</p>}
      <div className="actions">
        <button type="submit" className="btn primary" disabled={busy}>
          {info ? t.join : t.joinLookup}
        </button>
        <button type="button" className="btn" onClick={onDone}>
          <Icon name="close" />
          {t.cancel}
        </button>
      </div>
    </form>
  );
}

/** Right after creating or joining: offer to put the group's study in the calendar. */
function CalendarPrompt({ groupId, onClose }: { groupId: string; onClose: () => void }) {
  const repo = useRepo();
  const groups = useGroupManager();
  const { t } = useLocale();
  const membership = repo.memberships()[groupId];
  const track = membership?.trackId ? repo.track(membership.trackId) : undefined;
  const group = groups.groups().find((g) => g.id === groupId);
  if (!track) return null;
  return (
    <section className="card">
      <h2>{t.groupCalendarPrompt}</h2>
      <EventPanel
        repo={repo}
        track={track}
        date={toISODate(new Date())}
        defaultTitle={group?.name ?? track.title}
        defaultDetails={group?.description ?? track.notes ?? ''}
        {...(group?.callLink ? { callLink: group.callLink } : {})}
        closeLabel={t.notNow}
        onClose={onClose}
      />
    </section>
  );
}

function GroupCard({ group, onLeft }: { group: StudyGroup; onLeft: (withdrawn: boolean) => void }) {
  const confirm = useConfirm();
  const groups = useGroupManager();
  const { sync } = useServices();
  const { locale, t, cycles } = useLocale();
  const [email, setEmail] = useState('');
  /** Owner: a line added to the invitations sent while the Invite panel is open; cleared when it closes. */
  const [inviteNote, setInviteNote] = useState('');
  /** Owner: who the invitation goes to when sent from the phone's own messaging apps; never stored, cleared when the panel closes. */
  const [invitePhone, setInvitePhone] = useState('');
  const [restoreFailed, setRestoreFailed] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [calendarOpen, setCalendarOpen] = useState(false);
  /** Owner: the one Invite panel, holding the link and, for a closed group, the accounts added. */
  const [inviteOpen, setInviteOpen] = useState(false);
  /** Owner: handing over, repairing the file, deleting. */
  const [moreOpen, setMoreOpen] = useState(false);
  /** Owner only: the named accounts the file is shared with; null while the list is closed. */
  const [people, setPeople] = useState<readonly PersonWithAccess[] | null>(null);
  const [handOverOpen, setHandOverOpen] = useState(false);
  /** Owner: the settings panel, holding the name, size limit, who may join and the members. */
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [nameDraft, setNameDraft] = useState(group.name);
  const [callDraft, setCallDraft] = useState(group.callLink ?? '');
  const [maxDraft, setMaxDraft] = useState(group.maxMembers === undefined ? '' : String(group.maxMembers));
  // The numbers the organizer expects stay on this device: they are only for comparing with what people give.
  const [heir, setHeir] = useState('');
  /** Owner: the note (and WhatsApp link) every member sees on the group, edited in the settings panel. */
  const [noteDraft, setNoteDraft] = useState(group.description ?? '');
  /** The period the progress summary covers, and whether the ways to share it are showing. */
  const [weekPeriod, setWeekPeriod] = useState<SummaryPeriod>(7);
  const [weekShareOpen, setWeekShareOpen] = useState(false);
  const [targetDraft, setTargetDraft] = useState({ goal: '', dedication: '' });
  // A member whose data cannot be read here has no name to hand the group to, remove or share a summary of.
  const readableMembers = group.members.filter((x) => !x.unreadable);
  const others = readableMembers.filter((x) => !x.isMe);
  const repo = useRepo();
  const myTrack = repo.track(repo.memberships()[group.id]?.trackId ?? '');
  const owner = group.role === 'owner';
  const link = inviteLink(group.driveFileId, group.ownerKey);
  const inviteText = t.inviteMessage(group.name, link, invitationExtra(t, group.description ?? '', inviteNote, group.callLink ?? ''));
  const chatLink = whatsappGroupLink(group.description ?? '');
  const noteText = withoutWhatsappGroupLink(group.description ?? '');
  const phones = parseInvitePhones(invitePhone);
  const phone = phones.valid.length === 1 ? (phones.valid[0] ?? null) : null;
  const week = weeklySummary(readableMembers, weekPeriod);
  const weekLines = [...week.rows.map((r) => t.weekRow(r.displayName, t.weekDays(r.doneDays))), t.weekTogether(t.weekDays(week.totalDoneDays))];
  const weekText = t.weekShareText(group.name, weekLines, weekPeriod);
  // A closed group opens only for the Google accounts added to its file, so the link alone is not enough.
  const closed = group.access !== 'link';
  // With signed entries, editing the file can no longer change other members' entries.
  const accessWarning = group.access === 'link' && group.mode === 'progress' ? (group.signed ? t.accessNoteLinkSigned : t.accessNoteLinkEdit) : null;
  const withHebrew = useWithHebrewDate();
  const dayFmt = new Intl.DateTimeFormat(intlFor(locale), { weekday: 'narrow' });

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

  const invite = () =>
    run(async () => {
      await sync.requireGroupFiles().share(group.driveFileId, email.trim(), group.mode === 'schedule' ? 'reader' : 'writer', inviteText);
      setNotice(t.inviteSent(email.trim()));
      setEmail('');
      setPeople(await sync.requireGroupFiles().peopleWithAccess(group.driveFileId));
    });

  const toggleInvite = () => {
    const opening = !inviteOpen;
    setInviteOpen(opening);
    if (!opening) {
      setInviteNote('');
      setInvitePhone('');
    }
    setMoreOpen(false);
    if (opening && closed) void loadPeople();
  };

  const restore = (how: 'overwrite' | 'recreate') =>
    run(async () => {
      if (!(await confirm(how === 'overwrite' ? t.confirmRestore : t.confirmRecreate))) return;
      try {
        await groups.restoreGroup(group.id, how);
      } catch (err) {
        // Overwriting failed, most likely because the file is gone; a new one is offered instead.
        if (how === 'overwrite') setRestoreFailed(true);
        throw err;
      }
      setRestoreFailed(false);
      if (how === 'recreate') setInviteOpen(true);
      // The invited addresses are not kept, so a new file is shared only with a link-open group's link.
      setNotice(how === 'overwrite' ? t.restored : group.access === 'link' ? t.restoredNew : t.restoredNewReinvite);
    });

  const offer = () =>
    run(async () => {
      const chosen = others.find((x) => x.memberId === heir);
      if (!chosen || !(await confirm(t.confirmOffer(chosen.displayName)))) return;
      await groups.offerOwnership(group.id, chosen.memberId);
      setHandOverOpen(false);
    });

  const withdrawOffer = () =>
    run(async () => {
      await groups.withdrawOwnershipOffer(group.id);
      setNotice(t.offerWithdrawn);
    });

  const acceptOwnership = () =>
    run(async () => {
      await groups.acceptOwnership(group.id);
      setNotice(t.ownershipAccepted);
    });

  const updatePlan = () =>
    run(async () => {
      if (!(await confirm(t.confirmUpdatePlan))) return;
      await groups.updatePlan(group.id);
      setNotice(t.planUpdated);
    });

  const applyPlan = () =>
    run(async () => {
      await groups.applyPlan(group.id);
      setNotice(t.planApplied);
    });

  const loadPeople = () =>
    run(async () => {
      setPeople(await sync.requireGroupFiles().peopleWithAccess(group.driveFileId));
    });

  const removeAccess = (person: PersonWithAccess) =>
    run(async () => {
      if (!(await confirm(t.confirmRemoveAccess(person.email)))) return;
      await sync.requireGroupFiles().unshare(group.driveFileId, person.permissionId);
      setPeople(await sync.requireGroupFiles().peopleWithAccess(group.driveFileId));
      setNotice(t.accessRemoved(person.email));
    });

  const saveSettings = () =>
    run(async () => {
      const max = maxDraft.trim() === '' ? null : Math.floor(Number(maxDraft));
      await groups.updateGroup(group.id, { name: nameDraft, ...(group.mode === 'progress' ? { maxMembers: max } : {}) });
      if (callDraft.trim() !== (group.callLink ?? '')) await groups.updateCallLink(group.id, callDraft);
      if (noteDraft !== (group.description ?? '')) await groups.updateNote(group.id, noteDraft);
      if (group.siyum && (targetDraft.goal !== (group.siyum.goal ?? '') || targetDraft.dedication.trim() !== (group.siyum.dedication ?? ''))) await groups.updateSiyum(group.id, targetDraft);
      setSettingsOpen(false);
      setNotice(t.groupSettingsSaved);
    });

  /** Closing is one way: reopening a group to the link would let back in anyone who was removed or who got the link since. */
  const closeAccess = () =>
    run(async () => {
      if (!(await confirm(t.confirmCloseAccess, { confirmLabel: t.closeAccess }))) return;
      await groups.setAccess(group.id, 'accounts');
      setNotice(t.groupAccessClosed);
    });

  const removeMember = (memberId: string, name: string) =>
    run(async () => {
      if (!(await confirm(t.confirmRemoveMember(name)))) return;
      await groups.removeMember(group.id, memberId);
      setNotice(t.memberRemoved(name));
    });

  const leave = () =>
    run(async () => {
      if (!(await confirm(owner ? t.confirmLeaveOwner : t.confirmLeave, { confirmLabel: t.leaveGroup }))) return;
      const { withdrawn } = await groups.leaveGroup(group.id);
      // A member also gives up access to the file itself; harmless if it fails. An owner cannot.
      if (!owner && sync.accountId) await sync.requireGroupFiles().unshare(group.driveFileId, sync.accountId).catch(() => {});
      onLeft(withdrawn);
    });

  const remove = () =>
    run(async () => {
      if (!(await confirm(t.confirmDeleteGroup, { confirmLabel: t.deleteGroup }))) return;
      try {
        await sync.requireGroupFiles().remove(group.driveFileId);
      } catch (err) {
        // After a handover the file stays in the previous owner's Drive, and only they can delete it.
        if (err instanceof DriveHttpError && err.accessDenied) return setError(t.deleteNeedsFileOwner);
        throw err;
      }
      await groups.forgetGroup(group.id);
    });

  const days = group.members[0]?.lastDays ?? [];

  return (
    <section className="card group" style={{ '--track': group.track?.color ?? 'var(--accent)' }}>
      <div className="group-head">
        <h2>{group.name}</h2>
        <div className="chips">
          <span className="chip chip-track">{group.track ? group.track.title : `${t.siyumKind} · ${siyumTitle(group.siyum.curriculum, spanOf(group.siyum.parts.map((p) => ({ from: p.number, to: p.number }))), locale, t)}`}</span>
          <span className="chip">
            {group.mode === 'schedule' ? (group.siyum ? t.siyumModeSchedule : t.scheduleOnlyChip) : t.groupMembers(group.memberCount, group.maxMembers)}
          </span>
        </div>
        {group.track && <p className="muted small">{describeSchedule(group.track.schedule, t, cycles, locale)}</p>}
        {group.siyum?.goal && <p className="muted small">{t.siyumBy(withHebrew(new Intl.DateTimeFormat(intlFor(locale), { dateStyle: 'long' }).format(new Date(`${group.siyum.goal}T12:00:00`)), group.siyum.goal))}</p>}
        <SealKeyBackup group={group} groups={groups} />
        {owner && !group.sealKeyLost && group.members.some((x) => x.unreadable) && <p className="muted small" role="status">{t.privateUnreadableNote}</p>}
        {owner && accessWarning && <p className="muted small">{accessWarning}</p>}
        <details className="about">
          <summary>{t.groupAbout}</summary>
          {group.mode === 'schedule' && <p className="muted small">{group.siyum ? t.siyumScheduleJoin : t.scheduleOnlyNote}</p>}
          {group.mode === 'progress' && <p className="muted small">{group.signed ? t.signedNote : t.unsignedNote}</p>}
          {group.visibility === 'owner-only' && <p className="muted small">{group.siyum && !owner ? t.siyumPrivateJoin : owner ? t.privateOwnerNote : t.privateMemberNote}</p>}
          {group.access && <p className="muted small">{group.access === 'link' ? t.groupAccessLink : t.groupAccessAdded}</p>}
        </details>
        {(noteText || chatLink) && (
          <div className="group-note">
            {noteText && (
              <p className="note-text">
                <Linkified text={noteText} />
              </p>
            )}
            {chatLink && (
              <div className="actions">
                <a className="btn" href={chatLink} target="_blank" rel="noopener noreferrer">
                  <Icon name="link" />
                  {t.meetingJoinWhatsapp}
                </a>
              </div>
            )}
          </div>
        )}
      </div>
      {group.removed && <p className="error" role="status">{t.removedFromGroup}</p>}
      {group.awaitingApproval && <p className="muted small" role="status">{t.awaitingApproval}</p>}
      {group.planDiffers && (
        <div className="invite-panel">
          <p>{owner ? t.planChangedOwner : t.planChangedMember}</p>
          <div className="actions tight">
            {owner ? (
              <button className="btn primary" disabled={busy} onClick={() => void updatePlan()}>
                {t.updatePlan}
              </button>
            ) : (
              <>
                <button className="btn primary" disabled={busy} onClick={() => void applyPlan()}>
                  {t.applyPlan}
                </button>
                <button className="btn" disabled={busy} onClick={() => void run(() => groups.keepOwnPlan(group.id))}>
                  {t.keepMine}
                </button>
              </>
            )}
          </div>
        </div>
      )}
      {group.successor?.isMe && (
        <div className="invite-panel">
          {group.successor.accepted ? (
            <p role="status">{t.takeoverPending}</p>
          ) : (
            <>
              <p>{t.offeredToYou}</p>
              <button className="btn primary" disabled={busy} onClick={() => void acceptOwnership()}>
                {t.acceptOwnership}
              </button>
            </>
          )}
        </div>
      )}
      {owner && group.successor && !group.successor.isMe && (
        <div className="invite-panel">
          {group.successor.accepted ? (
            <p role="status">{t.offerAccepted(group.successor.displayName)}</p>
          ) : (
            <>
              <p>{t.offeredTo(group.successor.displayName)}</p>
              <button className="btn" disabled={busy} onClick={() => void withdrawOffer()}>
                {t.withdrawOffer}
              </button>
            </>
          )}
        </div>
      )}
      {owner && <PendingMembers group={group} busy={busy} run={run} onNotice={setNotice} />}
      {group.errorCode === 'signingKeyMissing' ? (
        <KeyMissingNotice group={group} groups={groups} />
      ) : group.errorCode === 'keysLocked' ? (
        <SigningKeyLock groups={groups} />
      ) : (
        group.error && <p className="error" role="alert">{group.failure !== undefined ? describeError(group.failure, t) : t.groupError(group.error)}</p>
      )}

      {group.siyum && <SiyumBoard group={{ ...group, siyum: group.siyum }} groups={groups} busy={busy} run={run} onNotice={setNotice} />}
      {group.track && group.mode === 'progress' && (
      <div className="members" role="table" aria-label={group.name}>
        <div className="member head" role="row">
          <span role="columnheader">
            <span className="visually-hidden">{t.memberColumn}</span>
          </span>
          <span className="week" role="columnheader">
            <span className="visually-hidden">{t.weekTitle(days.length)}</span>
            {days.map((d) => (
              <span key={d.date} className="wd" aria-hidden="true">
                {dayFmt.format(new Date(`${d.date}T12:00:00`))}
              </span>
            ))}
          </span>
          <span role="columnheader">
            <span className="visually-hidden">{t.progressColumn}</span>
          </span>
        </div>
        {group.members.map((m) => (
          <div className="member" role="row" key={m.memberId}>
            <span className="member-who" role="cell">
              <span className="avatar" aria-hidden="true">
                {Array.from(m.displayName.trim())[0]?.toUpperCase() ?? '?'}
              </span>
              <span className="member-name">
                {m.unreadable ? t.privateUnreadable : m.displayName}
                {m.isMe && <span className="muted"> ({t.you})</span>}
              </span>
            </span>
            <span className="week" role="cell">
              <span className="visually-hidden">{t.weekDoneOf(m.lastDays.filter((d) => d.done).length, m.lastDays.length)}</span>
              {m.lastDays.map((d) => (
                <span
                  key={d.date}
                  className={d.done === null ? 'dot off' : d.done ? 'dot filled' : 'dot'}
                  title={d.date}
                  aria-hidden="true"
                />
              ))}
            </span>
            <span className="member-stats muted small" role="cell">
              {m.streak > 1 && <span className="member-streak">{t.streak(m.streak)}</span>}
              {m.streak > 1 ? ' · ' : ''}
              {t.last30(m.doneLast30)}
            </span>
          </div>
        ))}
      </div>
      )}

      {group.track && group.mode === 'progress' && group.members.length > 0 && (group.visibility !== 'owner-only' || owner) && (
        <details className="invite-panel week-panel">
          <summary>{t.weekSummaryTitle}</summary>
          <h3 className="section-label">{t.weekTitle(weekPeriod)}</h3>
          <div className="segmented" role="group" aria-label={t.weekTitle(weekPeriod)}>
            {SUMMARY_PERIODS.map((period) => (
              <button key={period} aria-pressed={weekPeriod === period} onClick={() => setWeekPeriod(period)}>
                {t.weekPeriod(period)}
              </button>
            ))}
          </div>
          <ul className="access-list">
            {week.rows.map((r) => (
              <li key={r.memberId}>{t.weekRow(r.displayName, t.weekDays(r.doneDays))}</li>
            ))}
            <li>{t.weekTogether(t.weekDays(week.totalDoneDays))}</li>
          </ul>
          <div className="actions">
            <button className="btn" aria-expanded={weekShareOpen} onClick={() => setWeekShareOpen(!weekShareOpen)}>
              {t.weekShare}
            </button>
          </div>
          {weekShareOpen && (
            <div className="actions share-list">
              {canShare && (
                <button className="btn share-row" data-kind="share" onClick={() => void run(() => shareText({ title: group.name, text: weekText }))}>
                  {t.shareOtherApps}
                </button>
              )}
              <a className="btn share-row" data-kind="whatsapp" href={`https://wa.me/?text=${encodeURIComponent(weekText)}`} target="_blank" rel="noopener noreferrer">
                {t.shareWhatsapp}
              </a>
              <a className="btn share-row" data-kind="mail" href={`mailto:?subject=${encodeURIComponent(group.name)}&body=${encodeURIComponent(weekText)}`}>
                {t.linkEmail}
              </a>
            </div>
          )}
        </details>
      )}

      {owner && inviteOpen && (
        <Sheet title={t.invitePeople} onClose={() => setInviteOpen(false)}>
        <div className="invite-panel">
          <p className="muted small">{closed ? t.inviteClosedSteps : t.inviteOpenLink}</p>
          <label className="field">
            <span>{t.inviteNoteLabel}</span>
            <textarea rows={2} maxLength={300} value={inviteNote} onChange={(e) => setInviteNote(e.target.value)} />
          </label>
          <p className="muted small">{t.inviteNoteHelp}</p>
          <label className="field">
            <span>{t.invitePhone}</span>
            <textarea rows={2} dir="ltr" placeholder="050-123-4567" value={invitePhone} onChange={(e) => setInvitePhone(e.target.value)} />
          </label>
          {phones.invalid.length > 0 && (
            <p className="error" role="status">
              {t.invitePhoneUnread(phones.invalid.join(', '))}
            </p>
          )}
          <p className="muted small">{t.invitePhoneHelp}</p>
          {closed && (
            <form
              className="invite"
              onSubmit={(e) => {
                e.preventDefault();
                void invite();
              }}
            >
              <input
                type="email"
                required
                dir="ltr"
                placeholder={t.inviteEmail}
                aria-label={t.inviteEmail}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
              <button className="btn primary" disabled={busy}>
                <Icon name="plus" />
                {t.addPerson}
              </button>
            </form>
          )}
          {closed && people && people.length > 0 && (
            <>
              <h3 className="section-label">{t.addedPeople}</h3>
              <ul className="access-list">
                {people.map((p) => (
                  <li key={p.permissionId}>
                    <span dir="ltr">{p.email}</span>
                    <button className="btn danger" disabled={busy} onClick={() => void removeAccess(p)} aria-label={`${t.removeAccess}: ${p.email}`}>
                      {t.removeAccess}
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
          {phones.valid.length > 1 && (
            <>
              <h3 className="section-label">{t.sendToEach}</h3>
              <ul className="access-list">
                {phones.valid.map((p) => (
                  <li key={p.whatsapp}>
                    <span dir="ltr">{p.sms}</span>
                    <span className="actions tight">
                      <a className="btn" href={`https://wa.me/${p.whatsapp}?text=${encodeURIComponent(inviteText)}`} target="_blank" rel="noopener noreferrer" aria-label={`${t.shareWhatsapp} ${p.sms}`}>
                        {t.shareWhatsapp}
                      </a>
                      <a className="btn" href={`sms:${p.sms}?body=${encodeURIComponent(inviteText)}`} aria-label={`${t.linkSms} ${p.sms}`}>
                        {t.linkSms}
                      </a>
                    </span>
                  </li>
                ))}
              </ul>
            </>
          )}
          <h3 className="section-label">{t.sendLink}</h3>
          <div className="actions share-list">
            {canShare && (
              <button
                className="btn share-row"
                data-kind="share"
                onClick={() => void run(() => shareText({ title: group.name, text: inviteText }))}
              >
                {t.shareOtherApps}
              </button>
            )}
            <a className="btn share-row" data-kind="whatsapp" href={`https://wa.me/${phone?.whatsapp ?? ''}?text=${encodeURIComponent(inviteText)}`} target="_blank" rel="noopener noreferrer">
              {t.shareWhatsapp}
            </a>
            {phone && (
              <a className="btn share-row" data-kind="sms" href={`sms:${phone.sms}?body=${encodeURIComponent(inviteText)}`}>
                {t.linkSms}
              </a>
            )}
            <a className="btn share-row" data-kind="mail" href={`mailto:?subject=${encodeURIComponent(group.name)}&body=${encodeURIComponent(inviteText)}`}>
              {t.linkEmail}
            </a>
            <button
              className="btn primary share-row"
              data-kind="copy"
              onClick={() =>
                void run(async () => {
                  await navigator.clipboard.writeText(link);
                  setNotice(group.mode === 'schedule' ? t.linkCopiedSchedule : t.linkCopied);
                })
              }
            >
              <Icon name="copy" />
              {t.copyLink}
            </button>
          </div>
          <input readOnly dir="ltr" aria-label={t.linkField} value={link} onFocus={(e) => e.currentTarget.select()} />
        </div>
        </Sheet>
      )}
      <div className="group-actions">
        {owner && (
          <button className="btn primary" aria-expanded={inviteOpen} onClick={toggleInvite}>
            <Icon name="userPlus" />
            {t.invitePeople}
          </button>
        )}
        {group.callLink && (
          <a className="btn primary" href={group.callLink} target="_blank" rel="noopener noreferrer">
            <Icon name="link" />
            {t.joinCall}
          </a>
        )}
        {myTrack && (
          <button className="btn action-row" aria-expanded={calendarOpen} onClick={() => setCalendarOpen(!calendarOpen)}>
            <Icon name="calendar" />
            <span>
              <strong>{t.addToCalendarBtn}</strong>
              <small>{t.groupCalendarHint}</small>
            </span>
          </button>
        )}
        {owner && (
          <button
            className="btn action-row"
            aria-expanded={settingsOpen}
            onClick={() => {
              setSettingsOpen(!settingsOpen);
              setMoreOpen(false);
              setHandOverOpen(false);
              setNameDraft(group.name);
              setCallDraft(group.callLink ?? '');
              setNoteDraft(group.description ?? '');
              setTargetDraft({ goal: group.siyum?.goal ?? '', dedication: group.siyum?.dedication ?? '' });
              setMaxDraft(group.maxMembers === undefined ? '' : String(group.maxMembers));
            }}
          >
            <Icon name="gear" />
            <span>
              <strong>{t.groupSettings}</strong>
              <small>{t.groupSettingsHint}</small>
            </span>
          </button>
        )}
        {owner ? (
          <button
            className="btn action-row"
            aria-expanded={moreOpen}
            onClick={() => {
              setMoreOpen(!moreOpen);
              setInviteOpen(false);
              setSettingsOpen(false);
            }}
          >
            <Icon name="leave" />
            <span>
              <strong>{t.groupMore}</strong>
              <small>{t.groupMoreHint}</small>
            </span>
          </button>
        ) : (
          <button className="btn danger" disabled={busy} onClick={() => void leave()}>
            <Icon name="leave" />
            {t.leaveGroup}
          </button>
        )}
      </div>
      {owner && moreOpen && (
        <div className="invite-panel">
          {group.signed && others.length > 0 && !group.successor && (
            <button className="btn" aria-expanded={handOverOpen} onClick={() => setHandOverOpen(!handOverOpen)}>
              {t.handOver}
            </button>
          )}
          <p className="muted small">{t.restoreHint}</p>
          <button className="btn" disabled={busy} onClick={() => void restore(restoreFailed ? 'recreate' : 'overwrite')}>
            {restoreFailed ? t.recreateFile : t.restoreFile}
          </button>
          <button className="btn danger" disabled={busy} onClick={() => void leave()}>
            <Icon name="leave" />
            {t.leaveGroup}
          </button>
          <button className="btn danger" disabled={busy} onClick={() => void remove()}>
            <Icon name="trash" />
            {t.deleteGroup}
          </button>
        </div>
      )}
      {owner && handOverOpen && (
        <form
          className="invite-panel"
          onSubmit={(e) => {
            e.preventDefault();
            void offer();
          }}
        >
          <p className="muted small">{t.handOverNote}</p>
          <label className="field">
            <span>{t.handOverTo}</span>
            <select required value={heir} onChange={(e) => setHeir(e.target.value)}>
              <option value="" />
              {others.map((x) => (
                <option key={x.memberId} value={x.memberId}>
                  {x.displayName}
                </option>
              ))}
            </select>
          </label>
          <button className="btn primary" disabled={busy || !heir}>
            {t.offerOwnership}
          </button>
        </form>
      )}
      {owner && settingsOpen && (
        <form
          className="invite-panel"
          onSubmit={(e) => {
            e.preventDefault();
            void saveSettings();
          }}
        >
          <label className="field">
            <span>{t.groupName}</span>
            <input required maxLength={80} value={nameDraft} onChange={(e) => setNameDraft(e.target.value)} />
          </label>
          {group.siyum && <SiyumTarget {...targetDraft} onChange={(patch) => setTargetDraft({ ...targetDraft, ...patch })} />}
          <NoteWithChat initial={noteDraft} noteLabel={t.groupNote} max={GROUP_NOTE_MAX} onChange={setNoteDraft} />
          <label className="field">
            <span>{t.callLinkLabel}</span>
            <input type="url" dir="ltr" maxLength={300} placeholder="https://" value={callDraft} onChange={(e) => setCallDraft(e.target.value)} />
          </label>
          {group.mode === 'progress' && (
            <label className="field narrow">
              <span>{t.groupMax}</span>
              <input type="number" min={2} max={100} value={maxDraft} onChange={(e) => setMaxDraft(e.target.value)} />
              <span className="muted small">{t.groupMaxHint}</span>
            </label>
          )}
          <button className="btn primary" disabled={busy}>
            <Icon name="check" />
            {t.saveGroupSettings}
          </button>
          <fieldset className="field">
            <legend>{t.joinWho}</legend>
            <p>
              <strong>{!closed ? t.accessLink : group.mode === 'progress' ? t.accessInvited : t.accessAccounts}</strong>
            </p>
            <p className="muted small">{closed ? t.accessClosedFixed : t.accessLinkCanClose}</p>
            {!closed && (
              <button type="button" className="btn" disabled={busy} onClick={() => void closeAccess()}>
                {t.closeAccess}
              </button>
            )}
          </fieldset>
          {group.mode === 'progress' && others.length > 0 && (
            <>
              <h3 className="section-label">{t.groupMembersTitle}</h3>
              <ul className="access-list">
                {others.map((x) => (
                  <li key={x.memberId}>
                    <span>{x.displayName}</span>
                    <button type="button" className="btn danger" disabled={busy} onClick={() => void removeMember(x.memberId, x.displayName)} aria-label={`${t.removeMember}: ${x.displayName}`}>
                      {t.removeMember}
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
        </form>
      )}
      {notice && <p role="status">{notice}</p>}
      {error && <p className="error" role="alert">{error}</p>}
      {calendarOpen && myTrack && (
        <EventPanel
          repo={repo}
          track={myTrack}
          date={toISODate(new Date())}
          defaultTitle={group.name}
          defaultDetails={group.description ?? myTrack.notes ?? ''}
          {...(group.callLink ? { callLink: group.callLink } : {})}
          onClose={() => setCalendarOpen(false)}
        />
      )}
    </section>
  );
}
