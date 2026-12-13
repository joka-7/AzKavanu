# Low-level design

Per-module contracts for the code as it is. The system view is in [`HLD.md`](HLD.md); the file
map in [`STRUCTURE.md`](STRUCTURE.md).

## Ports (`packages/core/src/ports.ts`, `groups.ts`)

```ts
interface RemoteFile { id: string; name: string /* without .json */; version: string }

interface DrivePort {            // the app-data folder
  list(): Promise<RemoteFile[]>;
  download(id: string): Promise<unknown>;
  create(name: string, content: unknown): Promise<RemoteFile>;
  update(id: string, content: unknown): Promise<RemoteFile>;
  remove(id: string): Promise<void>;
}

interface LocalStorePort {       // durable key-value store
  get<T>(key: string): Promise<T | undefined>;
  set(key: string, value: unknown): Promise<void>;
  delete(key: string): Promise<void>;
  keys(): Promise<string[]>;
}

interface GroupFilePort {        // shared group files (excerpt)
  create(name: string, content: unknown): Promise<{ id: string; version: string }>;
  version(id: string): Promise<string>;      // rejects if gone or access revoked
  download(id: string): Promise<unknown>;
  update(id: string, content: unknown): Promise<{ version: string }>;
}
```

| Port | Browser adapter | Test double |
|---|---|---|
| `DrivePort` | `GoogleDrive` (`platform/googleDrive.ts`) | `MemoryDrive` |
| `LocalStorePort` | `IdbStore` (`platform/idbStore.ts`) | `MemoryStore` |
| `GroupFilePort` | `GoogleGroupFiles` (`platform/googleGroupFiles.ts`) | `MemoryGroupFiles` |

## Documents (`model.ts`, `crdt.ts`)

Every synced document is a `RecordDoc`: `{ schemaVersion, records: Record<key, T & { hlc }> }`.
The document name is also its Drive file name.

| Name (`docKind`) | Record key | Record schema |
|---|---|---|
| `manifest` | `device:<id>` and other keys | `manifestRecordSchema` (`value`) |
| `settings` | setting key | `settingSchema` (`value`) |
| `tracks` | track id | `trackSchema` (schedule, link, reminders, `deleted`) |
| `progress-<yyyy>` | `progressKey(trackId, date)` = `trackId\|YYYY-MM-DD` | `progressSchema` (`done`, optional `note` and per-day `link`) |
| `groups` | group id | `membershipSchema` (file id, role, member id, track, `left`) |
| `group-<id>` (shared) | `meta` or a member key | `groupRecordSchema`, a union on `kind: 'meta' \| 'member'`; at most 201 records |

`SCHEMA_VERSION` is 1. `parseDoc(name, raw)` / `parseGroupDoc(raw)` throw `SchemaTooNewError`
for a newer version and a Zod error for a malformed one.

## HLC (`hlc.ts`)

A stamp is the string `<ms:15 digits>-<counter:5 digits>-<deviceId>`, so string comparison
orders stamps. `HlcClock.tick()` returns a stamp greater than any issued or observed;
`observe(stamp)` moves the clock past a remote stamp. `Repository.load()` observes every stored
record, so a device with a slow clock still stamps its next edit after what it has seen.

## Merge (`crdt.ts`)

`mergeDocs(local, remote)` keeps, per key, the record with the greater `hlc` (local on a tie)
and returns `{ merged, localChanged, remoteStale }`:

- `localChanged`: remote contributed a record, so the replica must be updated.
- `remoteStale`: local contributed one, so the merged state must be uploaded.

Commutative, associative and idempotent. Deletes and un-ticks are records with a newer stamp
(`deleted: true`, `done: false`), never removals.

## Repository (`repository.ts`)

Owns the in-memory documents, persists each to the store under a `doc:` key, and keeps the set
of dirty (unsynced) document names. Writes (`saveTrack`, `deleteTrack`, `setDone`,
`setSessionLink`, `addReminder`, `setSetting`, `saveMembership`, `setManifestValue`) stamp the record with `clock.tick()`, mark
the document dirty and notify subscribers. `getRevision()` changes on every mutation and is the
`useSyncExternalStore` snapshot. The sync engine uses `docNames`, `getDoc`, `isDirty`,
`setDirty` and `applyMerged`.

`restoreTrack(id)` undoes `deleteTrack` by replacing the tombstone (`deleted: false`, new stamp); the Tracks
screen offers it as Undo right after a delete, for as long as the person stays on that screen.

## Progress (`progress.ts`)

`trackProgress(schedule, doneDates, today, { weeks, catchUpDays })` is pure. It returns the last `weeks`
(53) weeks as days marked `done`, `missed` (expected by `occurrence` and not done), `due` (expected today,
still open) or `off`; the streak (consecutive done days, counting only expected days, with today left
open; a flexible track counts calendar days in a row); the count done in the last 30 days; and the
expected days missed in the last `catchUpDays` (14). `ProgressView` draws it as a heat map and a
catch-up list whose rows mark a day done with `Repository.setDone`.

## Sync cycle (`sync.ts`)

`SyncEngine.sync()` returns the run in flight if there is one, so callers never overlap.

```
state ← store["meta:sync"]          // per document: last seen { fileId, version }
remote ← drive.list() grouped by name, ids sorted (duplicates: lowest id is primary)
for name in local names ∪ remote names:
  if remote exists and (several files, or fileId/version differ from state):
    merged ← local
    for each remote file: merged ← mergeDocs(merged, parseDoc(download(file)))
    final ← mergeDocs(repo.getDoc(name), merged)      // edits made during the downloads
    if anything new: repo.applyMerged(name, final)
    mustPush ← remote stale, or duplicates existed
  if no remote, or mustPush, or dirty:
    setDirty(false)                  // an edit during upload re-marks it
    upload (update primary or create); on failure setDirty(true) and rethrow
    remove duplicate files
  errors for one document are recorded and the others continue
store["meta:sync"] ← state
```

Returns `SyncReport { pulled, pushed, errors[{ name, message, needsClientUpdate }] }`.

## Groups (`groups.ts`)

`GroupManager` keeps a cached copy of each group file under `group:<id>` keys. Its `sync()`
walks the user's memberships that haven't been left, computes the user's own section (a
projection of the chosen track's last `GROUP_WINDOW_DAYS` = 60 days), checks the file's
`version`, and downloads, merges and uploads only when the file or the section changed. A
failing group keeps its cached view with an `error`, and, for this session, the error object as
`failure` so the UI can explain it. `createGroup`, `peek`, `joinGroup` (throws `GroupFullError`
past `maxMembers`, 2–100), `leaveGroup` and `forgetGroup` are the user actions. `leaveGroup`
always leaves locally and returns `{ withdrawn }`: false when the member's section could not be
emptied in the shared file, which the Groups screen reports. An owner can leave without
deleting; deleting moves the file to the owner's Drive trash (`GoogleGroupFiles.remove`). A
record whose stamp is more than a day ahead is left out of the merge (`admit`), like a record
whose signature fails, so one member cannot stop the others' sync. The owner's People with
access list (`GoogleGroupFiles.peopleWithAccess`, `unshare`) shows and removes the named
accounts on the file.

A group's plan is `meta.track`, copied from the owner's track at creation; members get their own
track from it when they join. The owner can write their track's current schedule and link into it
again (`updatePlan`; signed in a signed group, a plain rewrite in a schedule-only or older group).
The owner can likewise change the group note, which is `meta.description` (at most `GROUP_NOTE_MAX`,
300 characters) through `updateNote`; both go through one private `changeMeta`. The Invite panel's
note and phone number are never stored: the note is appended to that invitation's text, and the
number (`parseInvitePhone`, international form only) only builds `sms:` and `wa.me` links.
Plans are compared by `planKey`, which leaves out the pacing (`advance`), title and colour, as
those are each member's own: `GroupView.planDiffers` tells the owner their track has moved on,
and a member that the group's plan differs from theirs. `applyPlan` takes the schedule and link
into the member's track, keeping their pacing; `keepOwnPlan` stores the plan's key on the device
(`plan-kept:<group>`) so it is not offered again until it changes. Member stats and new joiners
follow the updated plan; calendar events already added are not changed.

A membership made while its group was unsigned (no owner key) refuses a signed file
(`GroupUpgradedError`), with or without a local copy of the group, rather than trusting the first
signature it sees, since any member could have written it; only an invitation carrying the owner's
key can vouch for it.

Signed groups at file version 4 add three optional fields to the owner-signed `meta` record:

| Field | Written by | Meaning |
|---|---|---|
| `admitted` | owner (`createGroup`, `approveMember`, or on sync for an older limited group) | Member place → public key approved. In a group with `maxMembers`, only these sections count against the limit and are shown to others (`counts`); the rest appear to the owner as `GroupView.pending` and to themselves as `awaitingApproval`. Also pins each approved member's key |
| `successor` | owner (`offerOwnership`, removed by `withdrawOwnershipOffer` until it is signed) | The member offered the group, their key, and `at`, the offer's stamp. Nothing is signed for them at this point |
| `successor.link` | owner's app, on sync | Added once the chosen member's own signed section carries `takeOver: <at>`, accepting this very offer (`acceptOwnership`): the owner's signature over `chainMessage(group, index, key)`. From then on the offer cannot be withdrawn |
| `chain` | new owner's app, on sync | Every owner's key from the first, each later one with the previous owner's `link`. The record is then signed by the new owner, and `pub` is the last key in the chain |
| `removed` | owner (`removeMember`) | Member places the owner removed; file version 5, written only once someone is removed (`REMOVAL_GROUP_SCHEMA_VERSION`). `groups()` hides those sections from everyone and `counts` leaves them out of the limit; the removed member's own view shows `GroupView.removed`. The section stays in the file because only its member can sign it, and a removed member can rejoin by link unless the owner closes access (`setAccess`) |

A meeting group (`createMeeting`, `updateMeeting`, `setRsvp`) is a signed `progress`-mode file at
`MEETING_GROUP_SCHEMA_VERSION` = 6 whose `meta` has `meeting` (`meetingSchema`: `startsAt` as a
wall-clock time, `timeZone`, `durationMinutes`, optional `where` and `note`) instead of `track`;
`parseGroupDoc` requires exactly one of the two. Each `member:` section may carry `rsvp`
(`yes`, `no`, `maybe`), signed with the rest of it; the member's own answer is kept in the local
store under `rsvp:<groupId>` and republished on every sync. A meeting has no `Membership.trackId`
and joining one creates no track. `meetingStart` turns the wall-clock time into a moment in the
meeting's own zone, for the calendar event.

A meeting may instead list 2 to `MAX_MEETING_OPTIONS` candidate times (`createMeeting({ options })`):
`meeting.options` (`{ id, startsAt }`, ids `o1`…) and the file is written at
`MEETING_POLL_SCHEMA_VERSION` = 7, so an older app refuses it (`SchemaTooNewError`) while plain meetings
stay at 6. While no time is chosen `meeting.startsAt` is the earliest option. Each member's `votes`
(option id → `yes`/`maybe`/`no`, at most 10) sits in their signed section, kept locally under
`votes:<groupId>` (`setVote`); votes for ids that are no longer options are not shown or republished. The
owner's `chooseTime` sets `meeting.chosen` and `startsAt` to that option; `parseGroupDoc` refuses a `chosen`
that is not an option or whose start differs, and duplicate option ids. From then on it is an ordinary
meeting answered with `rsvp`. Moving a poll before choosing is refused; moving a chosen one drops the options.

LetsTalk can hand a confirmed meet over as a link, `…/#meeting=1&name=…&start=YYYY-MM-DDTHH:MM&tz=<IANA zone>&dur=<minutes>`
(`packages/core/src/meetingLink.ts`). `parseMeetingLink` validates it with `meetingDraftSchema`, which reuses
`meetingSchema`'s rules for `startsAt`, `timeZone` and `durationMinutes` plus a 1–80 character name, and returns a
`MeetingDraft` or null (wrong version, bad date or zone, length outside 1–1440, a link over 2000 characters). `App`
reads it like `#join=`, clears the fragment at once, switches to Meet mode and passes the draft to `GroupsView`, which
opens `CreateMeetingPanel` with `initial`. The panel shows the draft's start on this device's clock (via `meetingStart`),
because it always creates meetings in the device's zone; nothing is created until Create is tapped. A later link replaces the form's values (the panel is keyed by the draft), the draft is dropped when the person leaves Groups or Meet, and until Drive is connected the card says a meeting is waiting. The parser also refuses names with control characters or bidi overrides.

The owner's settings panel also edits the group's name and size limit (`updateGroup`, never below the members already counted) and switches the file between link access and named accounts (`setAccess`, which changes Drive sharing and `meta.access`).

A `meta` under a key other than the pinned one is trusted only if its `chain` runs from the pinned
key to its own (`chainLeads`), each step verified. Since an owner signs a step only after the member
accepted, a withdrawn offer leaves nothing usable behind, and members offline through several
handovers, or holding an invitation that names an earlier owner (`peek`), follow the chain.
Every member's sync re-pins `Membership.ownerKey` to the record's key and sets `role` to `owner`
only on the device that holds it; rejoining after a handover checks the old pin the same way. The
handover completes only when the owner's app syncs after the acceptance. Group files are
validated with `parseGroupDoc` before every upload of a new group record, and a device signs a
group record only under the key that record names, so a device that has just lost the group does
not keep writing as its owner. The Drive file stays in the first owner's Drive; only they can
delete it.

What the chain cannot prevent, with no server to keep order: a former owner still holds a key the
chain vouches for, and could sign a second handover from their place in it, or write a record that
stops at themselves. Members pinned to the newest owner reject both, since their pin is not in that
branch; members still pinned to an earlier owner (offline through the later handovers, or joining
with an old invitation) could follow such a branch until they see the newest owner's record, and if
the former owner keeps writing, the two sides can stay split. Owners are people the group already
trusts, so this is accepted rather than designed away; a group can be recreated by its owner
(`restoreGroup('recreate')`) with a new invitation if it happens. At most 20 owners fit the chain. Sharing is Drive permissions, managed in `GoogleGroupFiles` through
`GroupFilePort.share` (one named account, at `reader` or `writer`) and `setLinkAccess`
(anyone with the link, or `null` to stop).

A group has a `mode` in its `meta` record, chosen at creation (`createGroup({ mode })`, default
`progress`):

| Mode | File holds | Members write | Sharing | File version |
|---|---|---|---|---|
| `schedule` | `meta` only | nothing; `syncGroup` only pulls | link or listed accounts, as `reader` (`createGroup({ access })`) | `SCHEDULE_GROUP_SCHEMA_VERSION` = 2 |
| `progress` | `meta` plus a `member:` section each | their own section | named accounts or the link, as `writer` (`createGroup({ access })`) | `GROUP_SCHEMA_VERSION` = 3 (signed); 1 for groups made before signing |

A schedule-only file has its own version so that an app which predates it throws
`SchemaTooNewError` instead of trying to write a member section into it, while version 1 files
(every group made before the mode existed, which parse as `progress`) stay readable everywhere.
In a schedule-only group a size limit and a display name mean nothing, so `createGroup` drops
`maxMembers` and `joinGroup` neither checks the limit nor saves the name. `access` is accepted
for both modes; the role it grants is `reader` for `schedule` and `writer` for `progress`, where link access
lets anyone with the link edit the file, so the creation form says so.

A schedule-only group records who the owner let open it in `meta.access` (`link` or `accounts`,
absent if unrecorded), so the owner's card offers "Invite by email" only where the link alone
does not open the file (`accounts`, and unrecorded, which includes older shared-progress groups) and shows a
note saying who can join. "Share invite link" opens a panel with the device's share sheet where
the browser or app has one (`platform/share.ts`), WhatsApp and email links, Copy, and the link
itself in a field. There is no link to the Drive file's page: it shows the raw JSON.

### Signed entries (`signing.ts`, `groups.ts`)

Drive cannot stop a member who may edit the file from editing another member's section, so
every record of a new shared-progress group is signed and checked by every app that reads it.

- `GroupSigner` (port in `signing.ts`) has one implementation, `WebCryptoSigner`: ECDSA P-256 over
  the platform's Web Crypto. `publicKey(memberId)` makes the key pair on first use with a
  non-extractable private key and stores it in the `LocalStorePort` under `signkey:<memberId>`;
  nothing of it is ever uploaded. One key per member id per device.
- `meta` and `member` records gain optional `pub` and `sig`. The message signed is
  `recordMessage(groupId, key, record)`: canonical JSON (`canonicalJson`) of the group id, the
  record's key in the file and the record without `sig`, so a record cannot be moved to another
  place or another group. The owner signs `meta` and their own section with the same key.
- `GroupManager.verified` keeps only the records of a downloaded file whose signature checks and
  whose `pub` equals the key already cached for that place; the first key seen for a place is
  trusted. Dropped records are never merged, so the cached copy wins and `remoteStale` makes
  the next sync write it back: edited, forged and deleted sections heal themselves. A record
  with a forged far-future stamp is dropped before `admit`, so it cannot break syncing.
  A group counts as signed when its cached (else downloaded) `meta` has `pub`, and stays so.
- The owner's key is pinned in the synced `Membership.ownerKey` and carried in invitation links
  (`#join=<fileId>&key=<key>`). `peek`/`joinGroup` require the file's group record to carry exactly
  that key, and a group with a pinned key is always verified, so a member cannot make a file pass
  for unsigned by stripping `meta.pub` or lowering `schemaVersion` (a progress file at version 3
  counts as signed regardless). A link without a key, for a group not yet joined, still trusts the first key seen.
  `joinGroup` refuses to move a member to a different `driveFileId` (a copy of the signed records)
  unless `switchFile` is set, which the app asks the member to confirm.
- Only the signing device can update a section. If a section names a key this device does not
  hold (it was made on another device, or site data was cleared), `ownKey` throws
  `SigningKeyMissingError` and nothing is written; the card says so (`errorCode`).
  Leaving a signed group signs a `left` record, and joining again uses a new member id and key.
- Limits: replaying a member's older signed record (for example from before they left) or deleting
  their section is accepted by a device with no cache, and a fresh device of the member then publishes under a new key
  that devices holding the old key reject. The first key seen for a place is trusted, so a device with no cache of the group sees
  whatever signed records the file holds first. A member who loses their key cannot leave
  cleanly. Nothing stops someone deleting the file; `restoreGroup` covers that.
- Groups made before signing (file version 1) are neither signed nor verified and behave as before.

### Owner backup

Every device keeps the last verified merged copy of each group file in its local cache
(`group:<id>`). `GroupManager.restoreGroup(groupId, how)` is for the owner: `overwrite` writes
that copy back to the existing file; `recreate` creates a new file with the same group id for a file that is gone,
moves the membership to it and reapplies link access, and the owner then sends members the new link
(a member opening it keeps their section, as joining again keeps the membership).

## Weekly summary (`weekly.ts`)

`weeklySummary(members)` counts, from each `MemberView.lastDays`, the days a member studied in the last
7 days, and their sum. The rows keep the members' own order: counts, not a ranking. The Groups screen shows
it on shared-progress groups only (a schedule-only group shares nothing about members) and offers it as text
through the share sheet, WhatsApp or email. Nothing new is stored or written to Drive.

## Duplicate tracks (`dedupe.ts`)

Track ids are random, so the same study created on two devices before they sync merges as two tracks.
`findDuplicateTracks(repo)` groups active tracks by title, schedule, links, time of day, notes and archived flag (colour, reminders and ids are ignored) and keeps the lowest id of each group, so two devices choose the same survivor.
`mergeDuplicateTracks(repo)` moves each extra's per-day records onto the survivor with `Repository.adoptProgress` (the survivor's note and link win; a day the extra finished becomes finished), repoints group memberships, adds reminders the survivor lacks (at most 10), then tombstones the extra with `deleteTrack`. It returns the number removed, does nothing on a second run, and converges when run on both devices. The Tracks screen offers it behind a confirmation when `findDuplicateTracks` finds anything.

## Reminders (`reminders.ts`, `platform/notifications.ts`)

`planReminders(tracks, contextFor, now, { windowDays, locale })` returns `DesiredNotification[]`,
each with a stable `id` so a scheduler can diff. `Notifier.reconcile(desired)` cancels and
schedules the difference.

A reminder rule may carry `days` (0 = Sunday); `planReminders` skips the rule on other weekdays, and an absent or empty list means every study day. `Repository.addReminder(trackId, time, onlyIfNotDone, days)` treats the same time with different weekdays as a different reminder. `days` is optional, so older documents stay valid and `SCHEMA_VERSION` is unchanged.

| Notifier | `background` | `windowDays` | Mechanism |
|---|---|---|---|
| `WebNotifier` | false | 2 | One timer per notification while the page is open |
| native (Capacitor) | true | 14 | `@capacitor/local-notifications` |

## Web composition (`apps/web/src/services.ts`)

`createServices()` is the composition root (`googleRemote()` builds the Drive, group-file and group adapters): it opens the device store through
`openLocalStore` (an in-memory store when IndexedDB cannot open, reported as
`persistent: false` and shown as a banner), asks the browser to keep the storage once there are
tracks (`navigator.storage.persist`), makes a per-browser device id (kept in `prefs`; when `localStorage` is blocked the id lives in
memory and no `device:<id>` manifest record is written for it, since every visit would add another), loads the `Repository`, wires reminder
replanning, and builds a `SyncController` with the token source from `createAuth` (none when no Google client ID is configured). If it throws, `main.tsx` renders `StartupError`
instead of the app: retry, save a copy of the raw store, or delete it and start over.

`SyncController` status is a discriminated union: `unconfigured`, `disconnected`,
`needsReconnect`, `syncing`, `synced`, `offline`, `accountMismatch`, `error`. Before syncing it
binds the local replica to the Drive account (`meta:account`) and stops with
`accountMismatch` if a different account connects, so two people's data never merge.

Tokens come from an `AccessTokenSource` (`getAccessToken(interactive)`, `invalidate`,
`signOut`, `hasGroupAccess`, `requestGroupAccess`), chosen in `createAuth`. A token that does
not carry `SYNC_SCOPE` (`drive.appdata`) is refused on both platforms. `SyncController.syncNow`
runs `GroupManager.sync` only when the grant includes `GROUP_SCOPE` (`drive.file`); otherwise the
Groups screen shows `GroupAccessCard`, which explains the permission and asks for it again (only
once a sync has succeeded, so an unknown grant is never mistaken for a missing one). Settings
explains both permissions before connecting.

| Source | Platform | Behaviour |
|---|---|---|
| `GoogleAuth` | Browser | Google Identity Services' token model: tokens of about an hour, held in memory and in `sessionStorage` (restored after a reload while still valid). A background call (`getAccessToken(false)`) never opens Google's popup: without a valid token it throws `AuthRequiredError` and the app shows its reconnect state. Connecting, a user gesture, asks for `drive.appdata` and `drive.file`. A tab with no valid token asks the app's other open tabs for theirs over a same-origin `BroadcastChannel` (`kavanu:google-token`, 400 ms wait), and answers such requests while it holds a valid one, so an invitation or "done" link that opens the app in a new tab does not ask to sign in again; the token is still never in `localStorage`. Google adds earlier grants to each token, so `hasGroupAccess` reads the token's `scope` |
| `NativeGoogleAuth` | Android | `@joka-07/capacitor-auth` over Credential Manager, asking for `drive.appdata`, `drive.file`, `email` and `profile` at connect (the sign-in plugin keeps one scope list for every renewal). What was granted is read from Google's tokeninfo for each new token. Android renews a granted token without the user, 5 s before expiry; if the grant was removed, even a silent renewal shows Google's consent screen. Network and token-check failures stay ordinary errors |

A browser can renew a token only from a user gesture, and the token does not survive closing the
tab or the installed app, so on the web `SyncController` also listens for taps: when the status is
`needsReconnect`, or the token has under five minutes left (`needsRenewal`), the tap renews it
(`renew`). The connected account's email (`meta:accountEmail`, from Drive's `about`) is passed to
Google as `login_hint`, so its window closes by itself without the account chooser; the granted
scopes (never the token) are kept in `localStorage` so a restart knows groups are allowed. A tap
and the Reconnect button share one renewal, and after the person closes Google's window, taps
stop renewing until they press Reconnect. A Groups action tapped at that moment awaits
`SyncController.renewed()` first, so it runs with the new token instead of failing once. A renewal that was waiting on Google when Disconnect
was pressed signs out again instead of reconnecting. Google's sign-in script is loaded at startup when Drive
is connected, so the gesture is not lost waiting for it. The Google adapters are built in
`googleRemote()` and passed to `SyncController` as a `Remote`; tests pass in-memory ones.

Both raise `AuthRequiredError` when Google needs the user again, which becomes
`needsReconnect`. Every Drive call goes through `driveFetch` (`platform/googleDrive.ts`): a 401
raises `AuthRequiredError`; 429, 5xx and Drive's rate-limit 403s (`rateLimitExceeded`,
`userRateLimitExceeded`) are retried after 1, 4 and 16 s, except that a POST is not resent after
a 5xx, since it may already have created a file or sent an invitation; anything else, or the last failure,
raises `DriveHttpError` with the status and Drive's reason (`accessDenied`, `rateLimited`, `quotaExceeded`). A
request is abandoned after 30 s without an answer, and its body may then take up to 120 s (`DriveFetchDeps`).
Every answer Drive sends back is read through a Zod schema (`readDrive`); one in the wrong shape raises
`DriveResponseError`, which the app words as "Drive answered in a way this app does not understand".
Signing out on the web tells the other tabs to drop the token
(`signedOut` on the channel) and revokes it at Google, loading the sign-in script if needed. A
failed sign-out on disconnect is logged and does not stop the disconnect. On Android the sign-in plugin keeps tokens in a SharedPreferences file that the
backup rules (`res/xml/backup_rules.xml`, `data_extraction_rules.xml`) exclude from backups.

## Adding to a calendar

`EventPanel` builds an `EventSpec` (core `calendarEvent.ts`). Its main button adds the event to the
device's own calendar app: in a browser by downloading `eventIcs`, which phones and computers open
in their default calendar; in the Android app through `DeviceCalendarPlugin.java`, a local
Capacitor plugin registered in `MainActivity`, which opens Android's insert-event screen
(`Intent.ACTION_INSERT`) with `deviceCalendarEvent(spec)`: title, details, start, end and RRULE.
It needs no calendar permission and reads nothing back; the person picks the alert and saves there.
Google Calendar (`googleCalendarUrl`) is the secondary option. A repeat can run every N days,
weeks or months (`EventRepeat.interval`, RRULE `INTERVAL`). Several times of day make one event per
time, sharing a length: one calendar file (`eventsIcs`), one Android insert screen after another,
and one Google Calendar link per time, since a link carries one event. One event per day needs a
file, so the Android app offers only the repeating event; those per-day events can be limited to
chosen weekdays.

## Errors

Core throws typed errors (`SchemaTooNewError`, `GroupFullError`, `GroupFileChangedError`,
`NotAGroupFileError`, `GroupKeyMismatchError`, `GroupVerificationError`,
`SigningKeyMissingError`, `ImportError`, Zod errors; `isInvalidDataError` recognises the last).
The sync engine turns per-document failures into `SyncReport.errors`; `SyncController` turns
everything else into a status the UI shows, keeping the error object (`{ state: 'error', error }`).
The UI never shows an exception's text as such: `describeError` (`apps/web/src/errors.ts`) maps
each known error to a sentence in the reader's language, and only an unknown one falls back to
its message. No error is swallowed silently except an unreadable local document
at load, which is skipped with a console warning so the app still opens.

## Tests

`packages/core/test/*.test.ts` (Vitest) cover schedules, links, merge, import, the
sync cycle with several devices sharing one `MemoryDrive`, and groups through
`MemoryGroupFiles`. `apps/web/test` covers the web code that needs no DOM: Drive requests and
retries (a scripted `fetch` passed as `DriveFetchDeps`), group-file requests, the local-store
fallback, token sign-out across tabs, invitation links and `describeError`. Screen tests
(`*.test.tsx`, React Testing Library in happy-dom, opted in per file with a
`@vitest-environment happy-dom` docblock) render `App`, `StartupError`, `TracksView` and
`SettingsView` over a real `Repository` in memory (`test/services.tsx`). Run both packages with
`npm test`. `e2e/` (Playwright) runs the critical paths against the production build served by
`vite preview`, on a desktop and an emulated phone: a track added and marked done survives a
reload, an export imports into a fresh browser, and Hebrew lays the app out right to left. CI runs
it after the build (`npm run e2e`).
