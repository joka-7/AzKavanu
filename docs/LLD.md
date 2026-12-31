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
| `keys` | `sign:<memberId>`, `seal:<publicKey>` or `lock` | `privateKeyRecordSchema`, a union on `kind: 'sign' \| 'lockedSign' \| 'lock' \| 'seal' \| 'removed'` |
| `group-<id>` (shared) | `meta` or a member key | `groupRecordSchema`, a union on `kind: 'meta' \| 'member' \| 'sealedMember'`; at most 201 records |

`SCHEMA_VERSION` is 1. `parseDoc(name, raw)` / `parseGroupDoc(raw)` throw `SchemaTooNewError`
for a newer version and a Zod error for a malformed one.

The `tracks` document is written at version 1, 2 (`TRACK_GOAL_SCHEMA_VERSION`: a track with a session
length or goal) or 3 (`TRACK_TEXT_SCHEMA_VERSION`: a track walking Yerushalmi, Tanakh, Mishneh Torah or
Shulchan Arukh, the `LISTED_TEXTS`). The version only rises, so an older app refuses such a document
and keeps syncing instead of dropping the track.
A shared group file whose plan follows such a text is written at group version 8 (`TEXT_GROUP_SCHEMA_VERSION`) for the same reason, and an owner-only group at version 9 (`PRIVATE_GROUP_SCHEMA_VERSION`). Once raised, a version is never lowered, even if the track is later deleted.

Version 5 (`TRACK_EARLIER_SCHEMA_VERSION`) is a track whose plan was changed on the way, and version 6
(`TRACK_REVIEWS_SCHEMA_VERSION`) a track of the Talmud with built-in reviews; both are described below. A group with such
a plan is written at group version 14 (`REVIEWS_GROUP_SCHEMA_VERSION`).

### The Talmud with built-in reviews (`talmudReviews.ts`)

A `talmudReviews` schedule holds the person's first day (`startDate`) and the `order` they follow: the Sunday it began and
the tractate it began with. Someone who joins the order under way (`SHARED_REVIEW_ORDER`) has a later `startDate`, so the
days before it are neither offered nor missed. Everything else is worked out from the date.

- **A block** is 20 dapim: four weeks of a new daf Sunday to Thursday, then a week that reviews four a day. Every weekday
  first goes over the dapim of the weekday before, across blocks and tractates.
- **Friday and Shabbat** each go over all the week's dapim, or in a review week share them, Friday the larger half. In
  the week a tractate ends midway, both go over its new dapim and share the reviewed ones (`ReviewDay.weekend`).
- **The end of a tractate:** the 1 to 19 dapim left after the full blocks join the 20 before them, which then get no review
  week of their own. Their review starts the weekday after the last daf and takes the rest of that week and one more week, or
  two from 9 dapim on and for 5 (`closingReviewDays`), which keeps it at two to four dapim a day.
- **A tractate shorter than 20 dapim** joins the one before it (`reviewVolumes`): Horayot with Avodah Zarah, and Kinnim,
  Tamid and Middot with Meilah. After Niddah the order goes back to Berachot.

`reviewDays(count)` is the plan of a volume as a list of days, kept once computed, and `reviewDayOn` finds the day of a date.
`sessionOn` turns it into a session whose `parts` say what to go over and in which order. A day is marked done as a whole.

### Changing a track under way (`replan.ts`, `schedule.ts`)

A sequential schedule holds the plan in force, and in `earlier` the plans before it, each `until` the day it was
replaced or paused. `walkOn` picks the plan of a date, so a day studied keeps the unit, pace and expected days it had.
`replan` makes the change from what the edit form opened with (`planToEdit`, which shows the unit the track is up to)
and what was saved. It takes effect today, or tomorrow once today is done (`changesFrom`). `continues: true` starts the
new plan wherever the one before got to, so marking an old day done still moves the track; `false` starts it at the
place the person chose. A track that has not begun is simply rewritten. `learnedThrough` counts each day at its own
plan's pace. A group's file holds only the plan in force (`planInForce`), which every version of the app can read.

### Choosing what to study (`materials.ts`, `materialsData.ts`, `apps/web/src/materialSearch.ts`)

`materialsData.ts` is generated by `scripts/gen-materials.mjs` from Sefaria-Export (read through the
author's other apps): names in Hebrew, English and French and chapter counts, never the texts.
`getCurriculum` turns each listed text into one unit per chapter (or siman) with a Sefaria link.
`searchEntries` matches every typed word as the start of a word in any name, ignoring case, accents,
vowel marks, final letters and common transliteration variants (Baba/Bava, Berachot/Berakhot).
`materialEntries` lists every text and section; the new-track screen adds the fixed cycles and, when
nothing fits, offers a plain track named with the typed text. A text track stores where the person is
up to as `startUnit` (the section's first unit plus the chosen chapter).

### Creating a track with AI (`trackProposal.ts`, `apps/web/src/platform/ai.ts`, `views/AiTrackPanel.tsx`)

`trackProposalPrompt` builds the whole request: the user's words (at most 1000 characters), today's date, the
language, and the ids and section names the app knows, so Jewish texts come back as a cycle or a text with the app's own
links instead of invented ones. It carries nothing from the repository. `askAi` sends it through
`modeldispatcher-browser-agent`, which tries each configured provider and key in turn; when none answers it throws
`AiUnavailableError` without the providers' own messages, since those can quote a key. Without a key, the panel copies
the same request and opens a chat app at its plain address (a request in the address would stay in the browser's
history), and the user pastes the reply back.

`AiSettings` is the key screen, `ModelPicker` from `modeldispatcher-react-ui` with this app's words around it. In
Settings it is folded under a row that counts the saved keys (`aiKeyCount`), and it also asks which free chat to offer
first; that box comes first while there is no key. With a key saved, the steps to add another are folded.

`parseTrackProposal` finds the first JSON object in the reply that parses. What the track is and when it is studied must be valid,
or it throws `TrackProposalError`; an optional value that makes no sense is dropped, as is a link that is not `http(s)`.
`trackFromProposal` turns the result into a track that `TracksView` opens in its form, where steps can be renamed, relinked or
removed. Whether a link leads anywhere cannot be checked from a browser, so each step has a button that opens it.

Keys and the preferred chat app are kept under `azk.ai` and `azk.aiChat` in `localStorage` (`platform/aiStore.ts`), outside the
repository, so they are neither synced nor exported; deleting local data clears them.

## HLC (`hlc.ts`)

A stamp is the string `<ms:15 digits>-<counter:5 digits>-<deviceId>`, so string comparison
orders stamps. `HlcClock.tick()` returns a stamp greater than any issued or observed;
`observe(stamp)` moves the clock past a remote stamp. `Repository.load()` observes every stored
record, so a device with a slow clock still stamps its next edit after what it has seen.
`GroupManager` stamps group files with a clock of its own, which observes the group records it admits
and its cached copies: another member's fast clock never reaches the stamps of private data.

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

Several instances of the app can share one store (the installed app and a browser tab). Every write goes through
`LocalStorePort.update`, which reads the stored document and writes the merge of it with this instance's copy as one
step (one IndexedDB transaction in the browser), so a copy that is behind never erases another instance's saves.
`refresh()` reads what others saved; `onPersisted` tells the web app to broadcast that it saved
(`keepInstancesInStep`, `apps/web/src/services.ts`). A stored document that fails validation is kept as it is
(`unreadableDocs()`): saving to it throws the validation error, and the sync engine skips it and reports it instead of
pushing an empty copy over the one on Drive. Stamps are checked against the `hlc` format on every document, and the sync
engine refuses a Drive document carrying one more than a day ahead (`hasFutureStamp`).

`restoreTrack(id)` undoes `deleteTrack` by replacing the tombstone (`deleted: false`, new stamp); the Tracks
screen offers it as Undo right after a delete, for as long as the person stays on that screen.

## Progress (`progress.ts`)

`trackProgress(schedule, doneDates, today, { weeks, catchUpDays })` is pure. It returns the last `weeks`
(53) weeks as days marked `done`, `missed` (expected by `occurrence` and not done), `due` (expected today,
still open) or `off`; the streak (consecutive done days, counting only expected days, with today left
open; a flexible track counts calendar days in a row); the count done in the last 30 days; and the
expected days missed in the last `catchUpDays` (14). `ProgressView` draws it as a heat map and a
catch-up list whose rows mark a day done with `Repository.setDone`. A done day is green in every track; the
track's own colour is the stripe on its card's edge. A square's label says its state in words.

`dayStates` gives the state of any one date by the same rules. `MonthCard`, the month of the calendar page, also stands on
the Progress screen behind a switch; there the days of a chosen track are coloured by that state.

**One track in the month (`dayRef.ts`).** `dayRef(track, session, locale)` shortens a day's material to what fits in a day of
the grid: "ה:א–ב" for "Parah 5:1-2". It reads the English label, whose numbers are plain digits, and writes them in Hebrew
letters for Hebrew. A lesson of the learner's own list is its number, Sefer HaMitzvot the day of its cycle, and a parasha
its name. Where nothing short says it, as for an introduction that has only a name, it is undefined and the day keeps its
dot. `dayBook` names the book, for the line above the grid.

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
emptied in the shared file, which the Groups screen reports. The section it leaves holds only the display
name, `left: true` and the signing key: no days, `contact`, `rsvp` or `votes`. An owner can leave without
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
follow the updated plan; calendar events already added are not changed. A member who studies at their
own pace keeps the unit they are up to (`adoptPlan`); the synced `plan-applied:<group>` then keeps the same
plan from being offered again because they stand elsewhere in it. A joiner's own track counts missed days
only from the day they joined (`adopted:<track>` in the synced `manifest`).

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
wall-clock time, `timeZone`, `durationMinutes`, optional `where` and `note`, and optional `recurrence` and `dayStarts` for a meeting that repeats) instead of `track`;
`parseGroupDoc` requires exactly one of the two. Each `member:` section may carry `rsvp`
(`yes`, `no`, `maybe`), signed with the rest of it; the member's own answer is kept in the
synced `manifest` under `answers:<groupId>` and republished on every sync by any of their devices. A meeting has no `Membership.trackId`
and joining one creates no track. `meetingStart` turns the wall-clock time into a moment in the
meeting's own zone, for the calendar event. A repeating meeting (`recurrence`: daily, weekly or monthly on Gregorian dates, never "n times a week") treats `startsAt` as its first date and usual time; `dayStarts` maps a weekday (0 = Sunday) to its own `HH:MM`, and `nextMeetingStart` finds the next occurrence that has not ended. The day page (`DayMeetings.tsx`) and the month grid show the meetings that `meetingStartsOnDay` puts on a date on this device's clock; one whose time is still being voted on is not shown. It is written at `RECURRING_MEETING_SCHEMA_VERSION` = 11 and `parseGroupDoc` refuses it below that. A meeting that is still a poll does not repeat. Members' answers (`rsvp`) are one per meeting, not per occurrence.

A meeting may instead list 2 to `MAX_MEETING_OPTIONS` candidate times (`createMeeting({ options })`):
`meeting.options` (`{ id, startsAt }`, ids `o1`…) and the file is written at
`MEETING_POLL_SCHEMA_VERSION` = 7, so an older app refuses it (`SchemaTooNewError`) while plain meetings
stay at 6. While no time is chosen `meeting.startsAt` is the earliest option. Each member's `votes`
(option id → `yes`/`maybe`/`no`, at most 10) sits in their signed section, kept with
the answers in `answers:<groupId>` (`setVote`); votes for ids that are no longer options are not shown or republished. The
owner's `chooseTime` sets `meeting.chosen` and `startsAt` to that option; `parseGroupDoc` refuses a `chosen`
that is not an option or whose start differs, and duplicate option ids. From then on it is an ordinary
meeting answered with `rsvp`. While voting, the card shows under each time how many gave each answer and who they are (`VoteNames`), also to a member who has
finished; in an organizer-only meeting only the organizer sees names. Answers are saved one after another in a queue
(`useAnswerQueue`), so quick taps are all kept. Moving a poll before choosing is refused; moving a chosen one drops the options.

Another app can hand a meeting over as a link, `…/#meeting=1&name=…&start=YYYY-MM-DDTHH:MM&tz=<IANA zone>&dur=<minutes>`
(`packages/core/src/meetingLink.ts`). `parseMeetingLink` validates it with `meetingDraftSchema`, which reuses
`meetingSchema`'s rules for `startsAt`, `timeZone` and `durationMinutes` plus a 1–80 character name, and returns a
`MeetingDraft` or null (wrong version, bad date or zone, length outside 1–1440, a link over 2000 characters). `App`
reads it like `#join=`, clears the fragment at once, opens the Meetings screen (under Together) and passes the draft to `GroupsView`, which
opens `CreateMeetingPanel` with `initial`. The panel shows the draft's start on this device's clock (via `meetingStart`),
because it always creates meetings in the device's zone; nothing is created until Create is tapped. A later link replaces the form's values (the panel is keyed by the draft), the draft is dropped when the person leaves Meetings, and until Drive is connected the card says a meeting is waiting. The parser also refuses names with control characters or bidi overrides.

The owner's settings panel also edits the group's call link (`updateCallLink`; `meta.callLink`, a web address only, written at `CALL_LINK_GROUP_SCHEMA_VERSION` = 12 and refused by `parseGroupDoc` below that; members get a "Join the call" button, and the link goes into the invitation and into calendar events), the group's name and size limit (`updateGroup`, never below the members already counted) and can close a link group to named accounts or open a closed one to the link (`setAccess`, which changes Drive sharing and `meta.access`). Opening is offered in the Invite panel too, always behind a confirmation, because it also lets back in whoever was removed and still has the link; the app never opens a group by itself.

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
lets anyone with the link edit the file (others' signed entries are unaffected, see Signed entries). Every new group starts open to
the link, and the creation form shows that choice outside "More options". A shared-progress group made by an earlier version
started closed, with `access` unrecorded; it stays closed until its owner opens it.

A group records who the owner let open it in `meta.access` (`link` or `accounts`,
absent if unrecorded), so the owner's card offers "Invite by email" only where the link alone
does not open the file (`accounts`, and unrecorded, which includes older shared-progress groups) and shows a
note saying who can join; above it stands the button that opens the group to the link. "Share invite link" opens a panel with the device's share sheet where
the browser or app has one (`platform/share.ts`), WhatsApp and email links, Copy, and the link
itself in a field. There is no link to the Drive file's page: it shows the raw JSON.

### Finishing a text together (`siyum.ts`, `groups.ts`)

A group whose `meta` has `siyum` (`siyumSchema`) divides a text between its members instead of sharing
a track; `parseGroupDoc` requires exactly one of `track`, `meeting` and `siyum`. The file is written at
`SIYUM_GROUP_SCHEMA_VERSION` = 13, so older apps refuse it.

- **Parts** are numbered from 1 through the text: chapters of the Mishnah, and the curriculum's own units for
  the other `SIYUM_TEXTS` (`siyumSections`). `siyumOrders` groups the tractates of the Mishnah and both Talmuds. `siyum.scope` lists the
  runs being finished; Psalms, offered as a text of its own, is a `scope` in Tanakh.
- **Takes.** A member's section carries `takes`: runs with `at` (the HLC stamp of taking) and `learned`, how many
  parts are learned, counted in order. In an owner-only group `takes` stays outside the sealed part, because
  every member needs it to see what is free; the name is inside it.
- **Conflicts.** Drive has no conditional writes, so two people can take the same part. Every app computes the
  same holder from the file: the earliest `at`, then the member place (`partHolders`). The other person's
  `MyTake.lost` lists what they lost and `keepHeldParts` keeps the rest. `at` comes from the taker's own clock and
  is not proven, so a member with an altered app could claim an earlier time; the organizer can release that take.
- **Release.** `releaseMemberParts` adds a take's `at` to `siyum.released`, which `partHolders` skips. The section
  a leaving member writes keeps only the parts they learned, so the others are free again. One who loses their key
  and rejoins gets a new place, and the old one's parts stay taken until the organizer releases them.
- **My parts** are manifest records `take:<group>:<from>-<to>` with the track made for them (`siyumSchedule`), so
  they sync between my devices. `noteLearned` saves the learned count from that track before each sync, and a count
  saved that way outlives the track.
- **Modes.** `progress` + `owner-only` (the form's default), `progress`, and `schedule`, in which members write
  nothing: the owner keeps `siyum.given` with `setGiven`, and `takeParts` only adds a given part to the member's
  own tracks. Taking a part that is not free throws `PartsTakenError`.

### Owner-only groups (`sealing.ts`, `groups.ts`)

`createGroup` and `createMeeting` take `visibility: 'owner-only'`. The group record then carries
`visibility` and `sealKey`, the organizer's ECDH P-256 public key (`WebCryptoSealer.publicKey(groupId)`;
see Keys on several devices below for where the private half is kept). The file is written at
version 9 (`PRIVATE_GROUP_SCHEMA_VERSION`), so older apps refuse it.

### Approving every member (`groups.ts`)

`createGroup` and `createMeeting` take `approval: true`. The group record then carries `admitted`
(the owner first) even without `maxMembers`, so `needsApproval` holds and a new member's section is
hidden and uncounted until `approveMember` adds its key. The file is written at version 10
(`APPROVAL_GROUP_SCHEMA_VERSION`), as is any file that holds a member `contact`, so older apps
refuse it instead of counting everyone. A joiner may give `contact` (a phone number) through
`joinGroup`; it is kept in the synced `answers:<groupId>`, published in the member's section
(sealed with the rest in an owner-only group) and listed in `GroupView.pending` for the owner.
The web app keeps the owner's list of expected numbers only in `localStorage`
(`kavanu.expected.<groupId>`) and compares it on screen; nothing is uploaded.

A member's section is a `sealedMember` record instead of `member`: `sealed` holds the member's
`displayName`, `recent`, `rsvp` and `votes` (`sealedPayloadSchema`), encrypted with a fresh ephemeral
ECDH key per write, HKDF-SHA-256 over the group and member place, and AES-256-GCM (`GroupSealer.seal`).
`to` names the `sealKey` it was sealed to; `left`, `takeOver`, `pub` and `sig` stay in the clear and the
signature covers the blob. `verified()` drops a plain section from an owner-only file and a sealed one
from any other, so a member cannot plant one.

`syncGroup` keeps my own section sealed (`mineUpToDate` compares against what I last sealed, kept in
the synced `sealed:<groupId>`, so none of my devices rewrites it and an unchanged section is not rewritten). On the organizer's device
`openSections` opens the others into memory only; a section that will not open, or was sealed to an earlier
owner, is reported as `unreadable` and never blocks a sync. `groups()` builds each view from `viewRecords`:
a member sees only their own section and `memberCount`; the organizer sees every opened one. After a
handover the new owner writes their own `sealKey` and members seal again on their next sync. Losing the
organizer's device loses the data it held. A device that stops being the organizer (`repin`) or leaves deletes its
sealing key (`GroupSealer.forget`). `peek` refuses an owner-only file that holds a section sealed to a
key other than the group record's after the record's own stamp (`isRolledBack`, `GroupStaleError`): the record was put
back to before a handover, and new members would seal to the former organizer.

### Signed entries (`signing.ts`, `groups.ts`)

Drive cannot stop a member who may edit the file from editing another member's section, so
every record of a new shared-progress group is signed and checked by every app that reads it.

- `GroupSigner` (port in `signing.ts`) has one implementation, `WebCryptoSigner`: ECDSA P-256 over
  the platform's Web Crypto. `publicKey(memberId)` makes the key pair on first use. The key that signs is
  non-extractable in the `LocalStorePort` under `signkey:<memberId>`; its bytes are also in the synced
  `keys` document (`RepositoryKeyBackup`), encrypted if the person set a passphrase. One key per member id.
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
- If a section names a key neither this device nor the `keys` document
  holds (made before keys were backed up), `ownKey` throws
  `SigningKeyMissingError` and nothing is written; the card says so (`errorCode`). A member can then leave and join the same file again with this device's own key (`GroupManager.rejoinGroup`, the button in `KeyMissingNotice.tsx`); the old section stays in the file until the owner removes it, and an owner is refused (`OwnerCannotRejoinError`).
  Leaving a signed group signs a `left` record, and joining again uses a new member id and key.
- Limits: replaying a member's older signed record (for example from before they left) or deleting
  their section is accepted by a device with no cache, and a fresh device of the member then publishes under a new key
  that devices holding the old key reject. The first key seen for a place is trusted, so a device with no cache of the group sees
  whatever signed records the file holds first. A member who loses their key cannot leave
  cleanly. Nothing stops someone deleting the file; `restoreGroup` covers that.
- Groups made before signing (file version 1) are neither signed nor verified and behave as before.

### Keys on several devices (`keyBackup.ts`)

- The private `keys` document holds the person's signing keys, so each of their devices signs the same
  section and an owner manages a group from any of them. It is left out of `exportAll` and refused by
  `importAll`. Until the person sets a passphrase, whoever can read their hidden Drive
  folder can sign as them.
- With a passphrase (`protectKeys`, `SigningKeyLock.tsx` in Settings) every `sign` record becomes a
  `lockedSign`: the PKCS #8 key in AES-256-GCM, bound to its public key, under one key derived from the
  passphrase (`passphrase.ts`). The `lock` record holds the salt and a value that tells a wrong passphrase
  from a right one. All are replaced in one write, at version 2 (`LOCKED_KEYS_SCHEMA_VERSION`), so an older app
  refuses the document. A device keeps the derived key, non-extractable, under `signlock`; the passphrase is not stored.
- `keyLock` is `locked` on a device that was not given the current passphrase. It still shows its groups and
  signs with keys it already holds, but signing with another or making a new one throws `KeysLockedError`
  (`errorCode: 'keysLocked'`). `unlockKeys` also re-encrypts keys two devices locked at the same moment;
  `lockReadableKeys`, on every sync, encrypts one that a device added before it knew of the passphrase.
- Choosing a new passphrase on a locked device removes the keys it cannot open: members join again, and
  an owner's device that still holds its key replaces it (`rekey`).
- An owner's key made without a backup is replaced by itself (`rekey`): the new key is made, and once it is
  in Drive (`backupState` is `saved`) the old key signs a chain link to it, as in a handover. The owner
  gets a new member id and the old section is marked left. If the membership save is lost, or another device still has the
  old membership, `ownsUnderAnotherId` finds the owner's key in the backup and `repin` corrects it.
- An owner whose only key was lost before that cannot manage the group again. A member can `rejoinGroup`.
- An organizer's sealing key opens other people's data, so it is backed up only under a passphrase
  (`backUpSealingKey`, `SealKeyBackup.tsx`): PBKDF2-SHA-256 with 600,000 iterations wraps the PKCS #8 key in
  AES-256-GCM, bound to its public key. That always makes a new key, since the old one cannot leave its
  device; `adoptPrepared` switches to it only once the group file names it, and members seal again on
  their next sync. `unlockSealingKey` brings it to another device.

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

`planReminders(tracks, contextFor, now, { windowDays, locale, quietOnRestDays })` returns `DesiredNotification[]`,
each with a stable `id` so a scheduler can diff. `Notifier.reconcile(desired)` cancels and
schedules the difference.

`Services.notifier` is null in a browser, which cannot remind while the app is closed without a server. There every
screen offers the calendar in place of a reminder (`ReminderOrCalendar`, the track form, `MeetingView`, Settings), and
nothing is scheduled. Reminders saved on Android, or in a browser before this, stay in the synced data: a track edited
in a browser keeps its rules as they are (`keptReminders` in `TracksView.tsx`), except that the ones tied to the start of the
study follow it when it moves. `savedHours.ts` turns them into the hours of the calendar event, one event per distinct
hour, and `CalendarMoveNotice` says once per device that they wait to be added.

On Android, `ensurePermission(notifier)` asks for notification permission if it was
never asked; `ReminderPanel` and the track form call it on save, and the panel says so when a saved
reminder will not arrive.

With the `quietOnRestDays` setting on, a reminder on Shabbat or a holiday, or from 15:00 on the day before
(`isRestTime` in `restDays.ts`), is left out. The app does not know where the person is, so it uses that fixed
hour, and the evening a rest day ends in is quiet too.

A track with a time can be reminded at its start or any number of minutes or hours before (`LeadPicker`,
`reminderLead.ts`): the form works the clock time out and store that in the rule, so the shape is unchanged and
the lead is read back from the difference. A lead that would reach the day before stops at 00:00.

A reminder rule may carry `days` (0 = Sunday); `planReminders` skips the rule on other weekdays, and an absent or empty list means every study day. On a weekday some rule names, only the rules naming it fire: a Friday rule replaces the every-day rule that day (`rulesOnWeekday` in `reminders.ts`), so "20:00 daily, 14:00 on Fridays" gives one reminder a Friday. `Repository.addReminder(trackId, time, onlyIfNotDone, days)` treats the same time with different weekdays as a different reminder. `days` is optional, so older documents stay valid and `SCHEMA_VERSION` is unchanged.

`NativeNotifier` plans 90 days ahead (`windowDays`), at most 400 reminders, through `@capacitor/local-notifications`; the
id is a hash of the whole reminder, so only changed ones are set again. It sets every alarm again on the first plan after the app starts, and again when the exact-alarm
permission changes: the plugin's `getPending` reads its own stored list, which keeps reminders whose alarm Android has
dropped. It asks for exact alarms only while Android allows them (`exactTiming`). Asking without the permission
opens a system screen and holds the call until the person returns from it, and all later plans with it; without
the permission alarms are inexact and may come late.

`ReminderStatus` (Settings on Android, "Reminders on this device") shows the permission, the next reminder within 14 days
(`plannedReminders` in `reminderPlan.ts`, the same plan the notifier gets), the exact-time warning with a button to
the system's screen, a trial reminder after a minute (`sendTest`), and what to check when none arrive.

## The tab bar and its sections (`App.tsx`, `ScreenSwitch.tsx`)

The bar has three sections: Calendar; My study, which holds the Tracks and Progress screens; and Together, which holds
Meetings and Study groups. A section with two screens shows `ScreenSwitch` above them. The bar opens Tracks and
Meetings first, or the groups screen while an invitation waits for an answer. History entries name the screen, not the
section, so Back also returns between two screens of one section.

Each side of the switch has a colour of its own, and the page under it takes a light tint of it: `App` marks `main` as
`sided`, and as `second-side` for the second screen, where `--accent` becomes the green `--ok`, so buttons, links and
headings on that side turn green with it.

## Screens over screens (`backLayers.ts`, `useModal.ts`)

An open sheet, question, introduction or track form holds one history entry, so Back closes it before it changes the tab;
an entry left by a layer closed another way is reused by the next one or skipped. `useModal` adds what a sheet and
a confirmation need besides: Tab stays inside, Escape closes, and focus returns to what opened it. Back from a track
form with changes asks first.

## The introduction (`Introduction.tsx`)

A low purple bar above the tabs explains the app on its own screens, a line for each step, with a frame around what the
line is about. `introSteps` names, for each step, the screen to open and what to mark, by the `data-intro` names set in
`App`, `CalendarView` and `TracksView`; someone who has tracks sees other marks than a new user. `App` opens it on the
first visit, unless the person arrived by a link, and from the settings. While it is open the app is `inert`: it scrolls
but does not answer. The steps switch the screen without history entries, so Back closes the introduction and the person
is on the screen where it opened.

## Finishing a tractate (`sectionFinish.ts`)

`sectionFinish(track, date, ctx)` gives the tractate or book studied on a day and the day it ends if every session is
kept: the last day with the same name in a cycle that has tractates, or the sessions left in the curriculum's section.
With built-in reviews it is the day of the tractate's last new daf, and null in the reviews after it.
It is null for a track with no fixed days or no sections. The day page and the Progress screen show it.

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
`accountMismatch` if a different account connects, so two people's data never merge. `deleteDriveData()` turns syncing off, empties the hidden folder
(`SyncEngine.deleteRemote`) and disconnects; the local copy stays.

Tokens come from an `AccessTokenSource` (`getAccessToken(interactive)`, `invalidate`,
`signOut`, `hasGroupAccess`, `requestGroupAccess`), chosen in `createAuth`. A token that does
not carry `SYNC_SCOPE` (`drive.appdata`) is refused on both platforms. `SyncController.syncNow`
runs `GroupManager.sync` only when the grant includes `GROUP_SCOPE` (`drive.file`); otherwise the
Groups screen shows `GroupAccessCard`, which explains the permission and asks for it again (only
once a sync has succeeded, so an unknown grant is never mistaken for a missing one). Settings
explains both permissions before connecting.

| Source | Platform | Behaviour |
|---|---|---|
| `GoogleAuth` | Browser | Google Identity Services' token model: tokens of about an hour, held in memory and in `sessionStorage` (restored after a reload while still valid). A background call (`getAccessToken(false)`) never opens Google's popup: without a valid token it throws `AuthRequiredError` and the app shows its reconnect state. Connecting, a user gesture, asks for `drive.appdata` and `drive.file`. A tab with no valid token asks the app's other open tabs for theirs over a same-origin `BroadcastChannel` (`kavanu:google-token`, 400 ms wait), and answers such requests while it holds a valid one, so an invitation that opens the app in a new tab does not ask to sign in again. A phone may have frozen that other tab, which then never answers, so on the web links into the author's study apps open in the same tab (`appLinkTarget`, `CalendarView.tsx`), whose `sessionStorage` is still there when "done" comes back; the token is still never in `localStorage`. Google adds earlier grants to each token, so `hasGroupAccess` reads the token's `scope` |
| `NativeGoogleAuth` | Android | `@joka-07/capacitor-auth` over Credential Manager, asking for `drive.appdata`, `drive.file`, `email` and `profile` at connect (the sign-in plugin keeps one scope list for every renewal). What was granted is read from Google's tokeninfo for each new token. Android renews a granted token without the user, 5 s before expiry; if the grant was removed, even a silent renewal shows Google's consent screen. Network and token-check failures stay ordinary errors |

A browser can renew a token only from a user gesture, and the token does not survive closing the
tab or the installed app, so on the web `SyncController` also listens for taps: when the status is
`needsReconnect`, or the token has under five minutes left (`needsRenewal`), the tap renews it
(`renew`). The connected account's email (`meta:accountEmail`, from Drive's `about`) is passed to
Google as `login_hint`, so its window closes by itself without the account chooser; the granted
scopes (never the token) are kept in `localStorage` so a restart knows groups are allowed. A tap
and the Reconnect button share one renewal, and after the person closes Google's window, taps
stop renewing until they press Reconnect. A Groups action tapped at that moment awaits
`SyncController.renewed()` first, so it runs with the new token instead of failing once. Joining from a link
(`JoinPanel.tsx`) takes one press: `connect` or `renewed`, then `requestGroupAccess` if it is missing, then `peek`, with the Picker
when Drive answers 404, then `joinGroup`. Beside the Picker runs
`SyncController.caughtUp()`, a sync that began after the tap and is awaited before joining, so a membership saved on the
person's other device is found
and kept instead of joining a second time. A second press is asked for only when the group approves its members, or when
one of the person's own tracks already follows its plan. The Picker does not say whether it was closed or had no file to
show, so the panel then answers both: the file may not be open to this account (`accountEmail`), or press Join again. A renewal that was waiting on Google when Disconnect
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
failed sign-out on disconnect is logged and does not stop the disconnect. On Android, `allowBackup` is off and the backup rules (`res/xml/backup_rules.xml`,
`data_extraction_rules.xml`) exclude all app data, which holds the sign-in tokens and the group private keys, from cloud backup and device transfer.

## Adding to a calendar

`EventPanel` builds an `EventSpec` (core `calendarEvent.ts`). In a browser its main button opens Google Calendar on the
filled-in event (`googleCalendarUrl`), and a second one hands over a file (`eventsIcs`), which phones and computers
open in their default calendar. In the Android app its one button adds the event to the phone's calendar through `DeviceCalendarPlugin.java`, a local
Capacitor plugin registered in `MainActivity`, which opens Android's insert-event screen
(`Intent.ACTION_INSERT`) with `deviceCalendarEvent(spec)`: title, details, start, end and RRULE.
It needs no calendar permission and reads nothing back; the person picks the alert and saves there.
A repeat can run every N days,
weeks or months (`EventRepeat.interval`, RRULE `INTERVAL`). Several times of day make one event per
time, sharing a length: one calendar file (`eventsIcs`), or one Android insert screen after another
(`addEventsToCalendar`, shared with meetings), plus one Google Calendar link per time in a browser, since a link carries one event. One event per day needs a
file, so the Android app offers only the repeating event; those per-day events can be limited to
chosen weekdays.

The alert (`EventSpec.alarmMinutes`, a `VALARM`) reaches a calendar only through the file. A Google Calendar
link cannot carry one, so Google uses the person's default, and Android's insert screen takes none; the panels
say so, and on Android point to the app's own reminders. A meeting's file alerts 30 minutes before.

On Android a meeting can also be reminded by the app: `MeetingReminder` saves the lead (`reminderLeadSchema`: a
number of minutes, hours, days, weeks or months, subtracted by the calendar in `momentBefore`) as the synced setting
`meetingReminder:<groupId>`, never in the group file, so other members do not see it. `meetingNotifications`
leaves out meetings answered "no", and `planMeetingReminders` (core) turns the rest into notifications beside the
tracks' own, with the same quiet on rest days. It plans from the copies of the groups on this device, so a meeting
moved by its owner is reminded at the new time only after this device has synced.

## Dates and appearance

`hebrewDate.ts` writes the Hebrew date beside Gregorian ones (finish dates, meetings, Progress) when the synced
`hebrewDates` setting is on, which it is by default in Hebrew. `DateInput` puts it under a date field, which
browsers show in the Gregorian calendar only. It is the Hebrew date of the day itself, so a meeting after sunset
shows the date before the one that has begun.

`theme.ts` applies the light or dark choice, kept per device in `localStorage` (`azk.theme`). The dark colours
stay in the stylesheet's `prefers-color-scheme: dark` rules; a choice switches those rules on or off.
`SettingsView` hides the texts marked `settings-explain` until the person turns explanations on.

## Errors

Core throws typed errors (`SchemaTooNewError`, `GroupFullError`, `GroupFileChangedError`,
`NotAGroupFileError`, `GroupKeyMismatchError`, `GroupVerificationError`,
`SigningKeyMissingError`, `ImportError`, `TrackProposalError`, Zod errors; `isInvalidDataError` recognises the last).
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
