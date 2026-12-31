# High-level design

What Az Kavanu is built as today. [`ARCHITECTURE.md`](ARCHITECTURE.md) is the original design
proposal and the reasoning behind each choice (why Drive, why CRDTs, why one file per group);
this document describes what the code does now and points there for the "why". For which file
to open, see [`STRUCTURE.md`](STRUCTURE.md); for per-module contracts, see [`LLD.md`](LLD.md).

## Requirements

**Functional**

- Study tracks: about 20 fixed cycles (Daf Yomi, Mishna Yomi, Rambam, 929 and others) and the
  weekly parasha, Talmud or Mishnah at your own pace, numbered units, or plain counted sessions.
- Schedules on weekdays, days of the month (Gregorian or Hebrew), or N times per week or month.
- A calendar with per-day check-off, holidays and streaks; daily links (Sefaria built in, Shas
  Radar and Ot va-Ot for the studies they cover, URL templates otherwise), and a link of your own
  for any one day.
- Reminders, by the Android app itself or, in a browser, by the person's own calendar; adding a study to your own
  calendar (the phone's calendar app, or in a browser a Google Calendar link or an `.ics` file).
- Optional sync between the user's devices through their Google Drive.
- Creating a track from a description with an AI model, reached with the user's own key or by copying a
  request to a chat app.
- Study groups: one shared Drive file per group, invitations by link or by email, a seven-day view of
  each member's progress. A group can also divide a text between its members to finish it together.
- English and Hebrew (right-to-left), and French (`i18n.fr.ts`, written but not yet reviewed by a native speaker; on a French device it is the default, and its dates and months follow French formats, while the Hebrew calendar's month and holiday names stay in English).

**Non-functional**

- No backend: no server, database or analytics of ours ever holds user data.
- Works offline; the UI never waits on the network.
- Only non-sensitive Google scopes, both asked for at connect: `drive.appdata` to sync, and `drive.file` for groups.
- Two devices editing at the same time never lose a change.

## Components

```mermaid
flowchart LR
  subgraph app["apps/web (React PWA, also inside the Android shell)"]
    UI[Views] --> SVC[services.ts<br/>SyncController, reminder replanning]
    SVC --> AD[platform/ adapters]
  end
  subgraph core["packages/core (pure TypeScript)"]
    REPO[Repository] --> CRDT[crdt + hlc]
    SYNC[SyncEngine] --> REPO
    GRP[GroupManager] --> REPO
    PLAN[planReminders] --> SCHED[schedule + links]
  end
  SVC --> REPO & SYNC & GRP & PLAN
  AD -->|IdbStore| IDB[(IndexedDB)]
  AD -->|GoogleDrive, GoogleGroupFiles| GD[(Google Drive)]
  AD -->|WebNotifier / native notifier| OS[Browser or Android notifications]
```

| Component | Responsibility | Boundary |
|---|---|---|
| `packages/core` | Model and validation, schedules, links, merge, sync, groups, reminder planning | No DOM or platform API; talks to the outside only through `DrivePort`, `LocalStorePort` and `GroupFilePort` |
| `apps/web/src/services.ts` | Builds the object graph, decides when to sync and re-plan reminders | The one composition root |
| `apps/web/src/platform/` | Adapters: IndexedDB, Google sign-in, Drive REST, group files, Picker, notifications | The only code that calls browser, Google or Capacitor APIs |
| `apps/web/src/views/` | Tracks, Calendar, Groups and Settings screens | Read from `Repository`, write through its methods |
| `apps/web/android` | Capacitor shell around the same web build | Native notifications and native Google sign-in |

Android App Links send every link to the website to the installed app (`platform/appLinks.ts` puts its hash on the page). That includes invitations (`#join=`), and joining through Google's Picker inside the app has not been tried.

## Data flow

The UI only reads and writes the local replica; syncing is a background reconciliation.

```mermaid
sequenceDiagram
  participant U as User
  participant R as Repository (IndexedDB)
  participant C as SyncController
  participant E as SyncEngine
  participant D as Google Drive
  U->>R: tick a day (record stamped with an HLC)
  R-->>C: change event
  C->>C: debounce 3 s
  C->>E: sync()
  E->>D: list appDataFolder
  E->>D: download changed documents
  E->>R: validate, merge per record, apply
  E->>D: upload merged state where remote was stale
  C->>C: GroupManager.sync() republishes my group sections (once group access is granted)
```

Sync also runs on start, on regaining connectivity, when the tab becomes visible, and every
five minutes. On Android, reminders are re-planned (`planReminders`) after every change and hourly, and the
notifier makes what the platform has scheduled match the plan. A browser has no notifier: it cannot remind while the
app is closed without a server, so the person's calendar reminds instead.

## Data storage

| Store | What | Notes |
|---|---|---|
| IndexedDB (`kavanu` database, `kv` store) | Every document, the dirty set, sync state, cached groups | The source of truth for the UI. Falls back to memory when IndexedDB is unavailable (private browsing), with a banner saying data will not survive a reload |
| Drive `appDataFolder` | `manifest`, `settings`, `tracks`, `groups`, `progress-<year>` as JSON | Hidden from the user; scope `drive.appdata` |
| Drive `Kavanu/` folder | `group-<id>.json`, one per group the user owns | Visible and shareable; scope `drive.file` |

There is no cache or blob store beyond these. Backup is the user's own Drive (with its revision
history); without Drive the data exists only on the device, and Settings' Export as JSON and
Import from JSON (`Repository.exportAll`, `importAll`) are the way to move or keep it. An import
is validated whole before anything changes and merges per record, like a sync.

## Configuration

Build-time Vite variables (`apps/web/.env.example`), none of them secret:

| Variable | Purpose | When missing |
|---|---|---|
| `VITE_GOOGLE_CLIENT_ID` | OAuth Web client for sign-in and Drive, on the web and Android | Local-only mode: no sync, no groups |
| `VITE_GOOGLE_API_KEY`, `VITE_GOOGLE_APP_ID` | Google Picker, for joining a group someone else created | Joining by link is unavailable |

CI and the Android release read them from repository variables. The web app is hosted on
Vercel only, which reads its own project settings; its Root Directory must be `apps/web`, where
`vercel.json` sets the build and the security headers (a Content-Security-Policy that allows only
this site, Google's sign-in, Drive and Picker hosts and the APIs of the AI providers the user can enter a
key for, and forbids framing). A static host that
cannot send these headers, such as GitHub Pages, would serve the app without them. The Android
app gets no CSP either: Capacitor injects an inline bridge script that a policy would block.

The Android release (`.github/workflows/android.yml`) also needs the signing key as repository
secrets: `ANDROID_KEYSTORE_B64` and `ANDROID_KEYSTORE_B64_2` (the keystore, base64, in two
parts) and `ANDROID_KEY_PASSWORD`. It fails rather than sign with another key, because Google
sign-in on Android only accepts the key registered on the Android OAuth client.

## Validation at the edge

Drive content is untrusted, including group files that other members write. Every document is
parsed with its Zod schema (`parseDoc`, `parseGroupDoc`) before merging. A document that fails
is reported in the sync result and left untouched. A document with a newer schema version than
the client knows raises `SchemaTooNewError`, so an old build never rewrites data it doesn't
understand.

A reply from an AI model, or one pasted from a chat app, is untrusted too: `parseTrackProposal` reads it
with a Zod schema, keeps only `http(s)` links, and the result is shown for review before it is saved.

## Platforms

| Platform | Status |
|---|---|
| Web PWA | Built: local storage, Drive sync, groups, reminders through the person's calendar |
| Android (Capacitor) | Built: reminders fire while the app is closed; Drive sync signs in through Android (`NativeGoogleAuth`), because Google blocks its web sign-in inside a web view. Joining another person's group needs the Picker inside the app, which has not been tried |
| Desktop | Not built |

## Testing

`packages/core/test` runs the engine against the in-memory doubles in `memory.ts`
(`MemoryStore`, `MemoryDrive`, `MemoryGroupFiles`), including concurrent devices syncing
through one fake Drive. The browser adapters have no tests yet, and no test runs against the
real Drive API.
