import { GroupFileChangedError, meetingStart, type GroupPreview, type StudyTrack, type TrackTemplate } from '@kavanu/core';
import { useState } from 'react';
import { useConfirm } from '../confirm';
import { useGroupManager, useLocale, useRepo, useServices } from '../context';
import { describeSchedule } from '../describe';
import { describeError } from '../errors';
import { dayInZone, useWithHebrewDate } from '../hebrewDate';
import { intlFor } from '../i18n';
import { AuthRequiredError } from '../platform/googleAuth';
import { DriveHttpError } from '../platform/googleDrive';
import { isNative } from '../platform/notifications';
import { grantFileAccess, pickerAvailable } from '../platform/picker';
import { withoutWhatsappGroupLink } from '../platform/share';
import { POPUP_BLOCKED } from '../services';
import { Icon } from './Icon';
import { siyumTitle, spanOf } from './SiyumView';

interface JoinPanelProps {
  fileId: string;
  ownerKey: string | undefined;
  onDone: () => void;
  onJoined: (groupId: string) => void;
}

/** Why the last press did not end in the group. `noFile`: Google listed nothing, or its window was closed; it does not say which. */
type Problem = { readonly kind: 'message'; readonly text: string } | { readonly kind: 'noFile' };

/** Whether a track of mine already follows the group's plan, so there is a choice between it and a new one. */
function followsPlan(track: StudyTrack, plan: TrackTemplate): boolean {
  return !track.archived && (track.title === plan.title || JSON.stringify(track.schedule) === JSON.stringify(plan.schedule));
}

/**
 * Answers an invitation in one press: signs in to Google if needed, lets the person confirm the one shared file in
 * Google's window, and joins. A second press is needed only where the group has something to ask.
 */
export function JoinPanel({ fileId, ownerKey, onDone, onJoined }: JoinPanelProps) {
  const confirm = useConfirm();
  const repo = useRepo();
  const groups = useGroupManager();
  const { sync } = useServices();
  const { t } = useLocale();
  const [info, setInfo] = useState<GroupPreview | null>(null);
  const [displayName, setDisplayName] = useState(repo.setting('displayName', ''));
  const [trackId, setTrackId] = useState('');
  const [contact, setContact] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);

  const hasQuestion = (found: GroupPreview): boolean => {
    const plan = found.track;
    return found.approval || (plan !== undefined && repo.tracks().some((track) => followsPlan(track, plan)));
  };

  /** Signs in from this press where needed; resolves to what to tell the person when that did not work out. */
  const signIn = async (): Promise<string | null> => {
    // The same press may already have started a renewal; `connect` then waits for it instead of opening a second window.
    await (!sync.connected || sync.getStatus().state === 'needsReconnect' ? sync.connect() : sync.renewed());
    const status = sync.getStatus();
    if (status.state === 'accountMismatch') return t.joinOtherAccount;
    if (status.state === 'needsReconnect' && status.reason === POPUP_BLOCKED) return t.popupBlocked;
    if (!sync.connected || status.state === 'needsReconnect') return t.joinSignInNeeded;
    // Android learns what was granted only with its first token, which a sync brings.
    if (isNative && !sync.hasGroupAccess()) await sync.caughtUp();
    return sync.hasGroupAccess() || (await sync.requestGroupAccess()) ? null : t.groupsAccessDenied;
  };

  /** The invited group, or null when this account did not get to its file. */
  const openFile = async (): Promise<GroupPreview | null> => {
    try {
      return await groups.peek(fileId, ownerKey);
    } catch (err) {
      // Not yet visible to this app: ask the person to grant access to this one file.
      if (!(err instanceof DriveHttpError) || !err.accessDenied) throw err;
      if (!pickerAvailable()) throw new Error(t.joinNeedsPicker, { cause: err });
    }
    if (!(await grantFileAccess(fileId, await sync.token()))) return null;
    return groups.peek(fileId, ownerKey);
  };

  const join = async (found: GroupPreview, caughtUp: Promise<void>) => {
    // The person may have joined on another device: until that is here, this one would join as someone new.
    await caughtUp;
    // Without the owner's key in the link, whatever key the file holds is trusted from now on.
    if (found.signed && !ownerKey && !(await confirm(t.confirmJoinWithoutKey, { confirmLabel: t.join }))) return;
    const input = { fileId, displayName, trackId: trackId || null, ...(ownerKey ? { ownerKey } : {}), ...(found.approval && contact.trim() ? { contact: contact.trim() } : {}) };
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
  };

  const press = async () => {
    setBusy(true);
    setProblem(null);
    try {
      const refusal = await signIn();
      if (refusal !== null) return setProblem({ kind: 'message', text: refusal });
      // Begun before Google's window opens, so that it is usually over once the file is confirmed.
      const caughtUp = sync.caughtUp();
      if (info) return await join(info, caughtUp);
      const found = await openFile();
      if (!found) return setProblem({ kind: 'noFile' });
      setInfo(found);
      if (!hasQuestion(found)) await join(found, caughtUp);
    } catch (err) {
      setProblem(
        err instanceof DriveHttpError && err.accessDenied
          ? { kind: 'noFile' }
          : { kind: 'message', text: err instanceof AuthRequiredError ? t.joinSignInNeeded : describeError(err, t) },
      );
    } finally {
      setBusy(false);
    }
  };

  const asking = info !== null && hasQuestion(info);
  return (
    <form
      className="card form"
      onSubmit={(e) => {
        e.preventDefault();
        void press();
      }}
    >
      <h2>{info ? t.joinNamed(info.name) : t.joinTitle}</h2>
      {asking ? (
        <>
          <JoinSummary info={info} />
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
                {repo.tracks().map((track) => (
                  <option key={track.id} value={track.id}>
                    {track.title}
                  </option>
                ))}
              </select>
            </label>
          )}
        </>
      ) : (
        <>
          <ol className="join-steps">
            <li>
              <label className="field">
                <span>{t.yourName}</span>
                <input required maxLength={60} value={displayName} onChange={(e) => setDisplayName(e.target.value)} />
              </label>
            </li>
            <li>
              <p>{t.joinStepPress}</p>
            </li>
            <li>
              <p>{t.joinStepGoogle}</p>
              {!sync.connected && <p className="muted small">{t.joinStepFirstTime}</p>}
            </li>
          </ol>
          <p className="muted small">{t.joinWhoSees}</p>
        </>
      )}
      {problem && (problem.kind === 'message' ? <p className="error" role="alert">{problem.text}</p> : <FileNotOpened account={sync.accountEmail} />)}
      {busy && <p className="muted" role="status">{info ? t.joinEntering(info.name) : t.joinInGoogle}</p>}
      <div className="actions">
        <button type="submit" className="btn primary" disabled={busy}>
          {busy ? t.joinBusy : t.join}
        </button>
        <button type="button" className="btn" onClick={onDone}>
          <Icon name="close" />
          {t.cancel}
        </button>
      </div>
    </form>
  );
}

/** What the invitation is to: the track, the text shared out, or the meeting's time once it has one. */
function JoinSummary({ info }: { info: GroupPreview }) {
  const { locale, t, cycles } = useLocale();
  const withHebrew = useWithHebrewDate();
  const { track, meeting, siyum } = info;
  const what = (): string => {
    if (track) return `${track.title} · ${describeSchedule(track.schedule, t, cycles, locale)}`;
    if (siyum) return [t.siyumKind, siyumTitle(siyum.curriculum, spanOf(siyum.scope), locale, t), siyum.dedication].filter(Boolean).join(' · ');
    if (!meeting) return '';
    // While the times are voted on, `startsAt` is only the earliest of them.
    if (meeting.options && meeting.chosen === undefined) return t.pollOpen;
    const start = meetingStart(meeting);
    return `${withHebrew(new Intl.DateTimeFormat(intlFor(locale), { dateStyle: 'full', timeStyle: 'short', timeZone: meeting.timeZone }).format(new Date(start)), dayInZone(start, meeting.timeZone))} · ${meeting.timeZone}`;
  };
  const privacy = siyum
    ? info.mode === 'schedule' ? t.siyumScheduleJoin : info.visibility === 'owner-only' ? t.siyumPrivateJoin : t.siyumOpenJoin
    : info.visibility === 'owner-only' ? t.privateJoinNote : meeting ? t.meetingPrivacy : info.mode === 'schedule' ? t.scheduleJoinNote : t.groupPrivacy;
  return (
    <>
      <p>
        <span className="muted">{what()}</span>
        {info.mode === 'progress' && <> · {t.groupMembers(info.memberCount, info.maxMembers)}</>}
        {info.description && (
          <>
            <br />
            {withoutWhatsappGroupLink(info.description)}
          </>
        )}
      </p>
      <p className="muted small">{privacy}</p>
    </>
  );
}

/** Google's window closed without a file. The app is not told whether it was empty, so both cases are answered. */
function FileNotOpened({ account }: { account: string | null }) {
  const { t } = useLocale();
  return (
    <>
      <div className="warn-box" role="alert">
        <p><strong>{t.joinNoFile}</strong></p>
        <p>{t.joinNoFileEmpty}</p>
        {account && <p>{t.joinNoFileAccount} <bdi>{account}</bdi></p>}
        <p>{t.joinNoFileClosed}</p>
      </div>
      <div className="share-list">
        <a className="btn share-row" data-kind="whatsapp" href={`https://wa.me/?text=${encodeURIComponent(t.joinAskText(account))}`} target="_blank" rel="noopener noreferrer">
          {t.joinAskOrganizer}
        </a>
      </div>
    </>
  );
}
