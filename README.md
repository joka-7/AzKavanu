# Az Kavanu · אז קבענו

Study tracking and scheduling with no backend: your data lives in your own Google Drive, and the app works offline.

Docs: [HLD](docs/HLD.md) (how it is built), [LLD](docs/LLD.md) (module contracts), [STRUCTURE](docs/STRUCTURE.md) (which file to open), and [ARCHITECTURE](docs/ARCHITECTURE.md) (the original design and the reasons behind it).

## Screenshots

Phone width, English (left to right) and Hebrew (right to left), light and dark. Fonts (Inter, Heebo, Noto Serif Hebrew) are bundled with the app, so nothing is fetched from a font server.

| | Calendar | Tracks | Groups | Settings |
|---|---|---|---|---|
| English, light | <img src="docs/screenshots/en-light-calendar.png" width="150"> | <img src="docs/screenshots/en-light-tracks.png" width="150"> | <img src="docs/screenshots/en-light-groups.png" width="150"> | <img src="docs/screenshots/en-light-settings.png" width="150"> |
| English, dark | <img src="docs/screenshots/en-dark-calendar.png" width="150"> | <img src="docs/screenshots/en-dark-tracks.png" width="150"> | <img src="docs/screenshots/en-dark-groups.png" width="150"> | <img src="docs/screenshots/en-dark-settings.png" width="150"> |
| Hebrew, light | <img src="docs/screenshots/he-light-calendar.png" width="150"> | <img src="docs/screenshots/he-light-tracks.png" width="150"> | <img src="docs/screenshots/he-light-groups.png" width="150"> | <img src="docs/screenshots/he-light-settings.png" width="150"> |
| Hebrew, dark | <img src="docs/screenshots/he-dark-calendar.png" width="150"> | <img src="docs/screenshots/he-dark-tracks.png" width="150"> | <img src="docs/screenshots/he-dark-groups.png" width="150"> | <img src="docs/screenshots/he-dark-settings.png" width="150"> |

## Status

Implemented (architecture phases 1a and 1b):

- Study tracks from a catalogue or your own:
  - about 20 established cycles (Daf Yomi, Mishna Yomi, Daf Yomi B'Halacha, Kitzur, Rambam, Nach Yomi, 929, Tehillim, Tanya and more) and the weekly parasha
  - Gemara with reviews: a new daf Sunday to Thursday, the week's dapim on Friday and Shabbat, and a week of review after every 20, joining the current order or from a date of your own
  - Talmud daf by daf or Mishnah one by one at your own pace, from any tractate
  - numbered units (chapters, simanim, lessons) or plain counted sessions for anything else: a language, exam preparation, a book, a discussion
- Flexible timing: every day, chosen weekdays, chosen days of the month, or a number of times per week or month on whichever days you choose. Own-pace tracks advance only when a session is marked done.
- Calendar in Hebrew or Gregorian months with per-day check-off, holidays and streaks; the month can show one track alone, with what it studies on each day; schedules can use days of the Hebrew month
- Daily links: built-in Sefaria links for the fixed cycles, URL templates for everything else
- Local-first storage in IndexedDB, installable as a PWA, English, Hebrew (RTL) and French
- Google Drive sync into the hidden app-data folder, with per-record merge between devices
- Every day's study has a large check to mark it done, its links as plain links, and a ⋯ menu with an add-or-change link control (for when no link is found or you prefer your own page), and add-to-calendar (in the Android app also a reminder)
- A separate page, `apps/hub`, explains the author's study apps (Shas Radar, Ot va-Ot, Helech va-Ruach, Az Kavanu, KachMispar) and links to each, with a "what's inside" dialog of screenshots and a line each for every app (`apps/hub/tours.js`, images in `apps/hub/tour/`); the settings of Az Kavanu link to it, in Hebrew, English and French. It is plain HTML with no build; deploy it as its own Vercel project with the root directory `apps/hub`. A test checks its addresses against the ones in `packages/core/src/apps.ts`. The app itself has no such pictures: a short introduction (`apps/web/src/Introduction.tsx`) explains it on its own screens on the first visit, unless the person arrives by a link, and again from the settings.
- Direct links into the author's own study apps: Talmud days (Daf Yomi, Amud Yomi, Daf Weekly, own-pace Talmud) open the page in Shas Radar, and Mishnah days (Mishna Yomi, own-pace Mishnah) open the chapter there (`#/mishnah/<tractate>/<chapter>`, all 63 tractates); the day card labels its links "Open in Sefaria", "Open in Shas Radar" and "Open in אות ואות"; the daily cycles Helech va-Ruach also has (Daily Rambam in one and three chapters, Kitzur Shulchan Arukh, Arukh HaShulchan, Shemirat HaLashon, Chafetz Chaim, Sefer HaMitzvot, Dirshu's Daf Halacha) open that day in it ("Open in Helech va-Ruach", `#/daily/<cycle>/<date>`); Nach Yomi, 929, Tanakh Yomi and Tehillim open the chapter in אות ואות, and the weekly parasha opens its "פרשה" tab (`#/week`), which splits the portion into days. The two addresses are set in `packages/core/src/apps.ts`. On the web these links open in the same tab, so coming back keeps the Google sign-in. Each link carries the track and day (`?kavanu=<track>&day=<date>`); the app then offers a "Done · back to Az Kavanu" button that marks there what the day held (never a whole chapter for one mishnah; `&side=1` says the day is one side of a daf) and returns here as `#done=<track>&day=<date>`, which marks that day done (`parseDoneHash`, shown as a banner).
- Add a study to your own calendar (in the Android app it opens the phone's calendar on a filled-in event; in a browser Google Calendar comes first, and a file for any other calendar after it: a phone hands it to its calendar app, a computer downloads it) with a start time and a length, a repeat rule (the same "when" fields as a track and a meeting: once, daily, weekly on chosen days with a different time for some of them, monthly; ends never, on a date or after N times) and an alert
- Shared-progress groups sign every entry (a key per device, kept on that device), so a change another member makes to your entry is ignored; the owner can restore the group file from their device's copy
- Reminders: in a browser through your own calendar, since a browser cannot remind with the app closed; the Android app schedules them itself, up to 90 days ahead, optionally only on chosen weekdays or only while the day is not done, and can leave out Shabbat and holidays. Reminders saved earlier or on Android stay in the synced data, and their hours fill the calendar event in a browser
- The day page and the Progress screen say when the tractate or book you are in ends; days learned before a track was added can be marked by date range; a track can be archived and brought back
- Someone who never connects Drive is reminded once a month to save a backup file; what is in Drive can be deleted from Settings
- Export everything as JSON and import it back (validated first, merged per record), from Settings
- Import a learning path exported by StepByLearn (`{ format: 'stepbylearn-path', version: 1, path: { id, title, steps: [{ title, url?, duration? }] } }`, validated by `parsePathExport`): one session per step on the chosen weekdays, each named and linked after its step. The steps live on the track itself (`steps`, tracks document version 4, so an older app refuses the document instead of dropping them), which keeps each name and link with its step when the schedule is edited; a link attached to a day still wins. Importing the same path again first says how many steps change, are added or are removed (`pathChanges`), then updates them and keeps the schedule, colour, reminders, link settings and progress (`importPath`, `packages/core/src/pathImport.ts`), from Settings
- Create a track with AI from a few words: with the user's own key (Gemini, OpenAI, Anthropic, Groq or a local Ollama, through `modeldispatcher-browser-agent`), or with no key by copying a ready request to ChatGPT, Claude or Gemini and pasting the answer back. The proposed track, with a link per step, opens in the track form for review; nothing is saved before that
- Duplicate tracks (the same study created on two devices before they synced) are detected, and one button merges them without losing done days, notes or links
- Study groups on any track, in one of two modes. **Schedule only** (the default): the shared Drive file holds just the plan, members add it to their own calendar and keep their progress to themselves, and the link can be view-only for anyone or limited to listed Google accounts. **Shared progress**: members see each other's days and streaks, joining by the link or, in a group the owner keeps closed, only with a Google account the owner added; an optional description and maximum size, and a seven-day view of each member's progress. In a group with a size limit the owner approves each new member, so made-up members cannot fill it; an owner can hand the group over to another member; when the owner changes their track, they can update the group's plan and each member chooses whether to apply it A group can be managed, and a section updated, from every device of the same person; the key that opens an organizer-only group moves to another device with a passphrase

- Finishing a text together: a group divides the Mishnah or the Talmud Bavli or Yerushalmi (all of it, an order or chosen tractates), Tanakh, Psalms on its own, the Rambam or the Shulchan Arukh, with an optional target date and dedication. Each member takes a tractate or some chapters, which become a track paced to the date, and the group shows what is free, taken and learned (`packages/core/src/siyum.ts`, `apps/web/src/views/SiyumView.tsx`). Who took what is seen by the organizer only (the default), by everyone, or is not kept at all when the organizer hands parts out
- Meetings: under Together, beside the study groups, a gathering with a date, time (kept in its own time zone), an optional repeat (every day, chosen weekdays with a time of their own on some, chosen dates of the month; `nextMeetingStart`), length, place or call link and note, shared as a signed group file. The owner can instead suggest up to 10 times; members vote yes, maybe or no on each, the names and their number stand under each time, and the owner chooses one (`setVote`, `chooseTime`). The calendar lists a meeting on its day and marks it in the month, once its time is set. Members answer yes, no or maybe, everyone in the meeting sees the answers, and the meeting can be added to the device's calendar in the device's own time zone (`GroupManager.createMeeting`, `setRsvp`, `apps/web/src/views/MeetingView.tsx`). A link can open Az Kavanu with a meeting filled in, `#meeting=1&name=…&start=…&tz=…&dur=…`, which only pre-fills the new-meeting form (`parseMeetingLink`, `packages/core/src/meetingLink.ts`); the person still taps Create.
- A Progress screen, under My study: each track's streak, the days done in the last 30, a year heat map, a month with what was studied on each day, and a catch-up list of days missed in the last two weeks, each with a button to mark it done; missed days count only from the track's start or first day done. A deleted track can be brought back with Undo
- Notes: a track's note shows on its card; a day can have a note of its own, which only you see; the owner of a group can edit the group's note, which members see after their next sync
- Invitations: an email-only group (Google account emails the owner adds) is worded the same in both group types; the owner can add a note to an invitation and send it to a phone number through the phone's own SMS or WhatsApp (the number is never stored or sent by the app)
- An About card in Settings introduces the app in English and Hebrew

- Android app (Capacitor shell), linked from Settings in an Android browser; it says when a newer version is published (`platform/androidApp.ts`): the same interface, with reminders that fire while the app is closed, and Drive sync through Android's own Google sign-in (Google blocks its web sign-in inside an app).
- A link to <https://kavanu-yahad.vercel.app> opens the Android app when it is installed (App Links), so "done" sent back by a study app marks it in the app. `apps/web/public/.well-known/assetlinks.json` holds the signing key's fingerprint, so a new key means a new file.

Not yet implemented: the Google Calendar reminder mirror, the desktop shell. Joining someone else's group on Android depends on Google's Picker working inside the app, which has not been tried.

## Layout

| Path | Contents |
|---|---|
| `packages/core` | Platform-free TypeScript: data model, schedule engine, link resolver, merge, sync engine, reminder planner |
| `apps/web` | React PWA and the browser adapters (IndexedDB, Google sign-in, Drive, notifications) |
| `apps/web/android` | Android project generated by Capacitor; wraps the web build |

## Repo structure

The full annotated tree is in [docs/STRUCTURE.md](docs/STRUCTURE.md).

<!-- BEGIN GENERATED TREE (depth=2 entries=all) -->
```text
AzKavanu/
├── .claude/                       # Copied from .ai by ai-sync; regenerate, don't edit
│   ├── agents/
│   ├── commands/
│   └── skills/
├── .github/
│   ├── ISSUE_TEMPLATE/
│   ├── workflows/
│   ├── dependabot.yml             # Weekly updates for npm, Actions, Gradle and the .ai submodule
│   └── pull_request_template.md   # Summary
├── apps/
│   ├── hub/
│   └── web/
├── docs/
│   ├── screenshots/
│   ├── .structure-notes.toml
│   ├── ARCHITECTURE.md            # Kavanu — Architecture Document
│   ├── HLD.md                     # High-level design
│   ├── LLD.md                     # Low-level design
│   ├── PRIVATE-MEMBERS-DESIGN.md  # Design: a group mode where only the organizer sees members' data
│   └── STRUCTURE.md               # Repository structure
├── e2e/                           # Playwright end-to-end tests of the critical paths, desktop and phone
│   ├── critical-paths.spec.ts
│   ├── fake-drive.ts
│   ├── screens.spec.ts
│   └── tsconfig.json
├── packages/
│   └── core/                      # Platform-free TypeScript: model, schedules, merge, sync, groups, reminders
├── scripts/
│   ├── check-privacy-page.mjs     # Build check: privacy page shipped, still describes what leaves the device,…
│   ├── gen-icons.py               # Regenerate every app icon and splash screen from the two masters in…
│   └── gen-materials.mjs
├── .ai                            # Ogen-ai submodule: shared AI-assistant rules, skills and agents
├── .ai-sync-state.json            # Hashes of the files ai-sync generated, so re-runs don't clobber edits
├── .gitignore
├── .gitmodules
├── .oxlintrc.json                 # Lint rules (Oxlint): correctness errors, no any, ! or unchecked casts in…
├── AGENTS.md                      # Generated by ai-sync: coding rules for AI assistants
├── CLAUDE.md                      # Generated by ai-sync: copy of AGENTS.md for Claude Code
├── LICENSE
├── README.md                      # Az Kavanu · אז קבענו
├── SECURITY.md                    # Security Policy
├── ai-config.local.md             # Project rules appended to AGENTS.md
├── ai-config.toml                 # Which ogen-ai rule fragments, tools and options ai-sync compiles
├── package-lock.json
├── package.json
└── playwright.config.ts           # End-to-end test settings: serves the build with vite preview
```
<!-- END GENERATED TREE -->

## Running

```sh
npm install
npm run dev        # web app at http://localhost:5173
npm test           # core and web unit tests
npm run typecheck
npm run lint       # Oxlint with type-aware rules, configured in .oxlintrc.json
npm run e2e        # end-to-end tests of the built site (after npm run build)
npm run build      # static site in apps/web/dist
python scripts/gen-icons.py   # after changing the logo in apps/web/icon/ (needs Pillow)
```

The privacy policy is `apps/web/public/privacy.html`, in English and Hebrew, linked from the foot of every screen. `scripts/check-privacy-page.mjs` fails the build if it goes missing or stops describing what leaves the device; update it in the same change as any feature that sends data somewhere new.

## Getting a build without a development machine

Every push runs the **Build** workflow on GitHub Actions. Open the run under the repository's *Actions* tab and download:

- `kavanu-debug-apk`: an installable debug APK (allow installing from unknown sources on the phone). It is not signed with the app's key, so Google sign-in does not work in it.
- `kavanu-web`: the static web build

Every push to `main` also runs **Android release**, which signs the APK with the app's permanent key and publishes it as a GitHub release. The latest is always at <https://github.com/joka-7/AzKavanu/releases/latest/download/AzKavanu.apk>. It also signs an app bundle for Google Play with the same key, kept as the run's `-play-aab` artifact. It needs the signing secrets described under *Android* below.

The web app is published by Vercel (project root `apps/web`) on every push to `main`, at <https://kavanu-yahad.vercel.app>. CI reads the Google settings from repository variables named like the `.env` entries below; Vercel reads them from its own project settings.

To build the APK locally (needs JDK 21 and the Android SDK):

```sh
npm run build
cd apps/web && npx cap sync android
cd android && ./gradlew assembleDebug
```

## Enabling Google Drive sync

Without configuration the app runs in local-only mode. To enable sync:

1. In Google Cloud Console, create a project and enable the **Google Drive API**.
2. Configure the OAuth consent screen with the scopes `https://www.googleapis.com/auth/drive.appdata` and `https://www.googleapis.com/auth/drive.file`. The app asks for both when Drive is connected; the Groups screen asks again for the second if it was left unticked. Use the deployed `privacy.html` (`https://kavanu-yahad.vercel.app/privacy.html`) as the privacy policy link, and set the app to *In production*: in *Testing*, sign-ins expire after 7 days.
3. Create an OAuth client ID of type **Web application** and add your origins (for example `http://localhost:5173`) under *Authorized JavaScript origins*.
4. Copy `apps/web/.env.example` to `apps/web/.env.local` and set `VITE_GOOGLE_CLIENT_ID`.

Joining a group that someone else created also needs the Google Picker, so that the user can grant the app access to that one shared file:

5. Enable the **Google Picker API**, create an API key restricted to it, and set `VITE_GOOGLE_API_KEY` and `VITE_GOOGLE_APP_ID` (the Cloud project number).

### Android

Android signs in through the OS, so it needs two more things:

6. **A permanent signing key.** Create a PKCS12 keystore with the key alias `azkavanu` (`keytool -genkeypair -storetype PKCS12 -alias azkavanu -keyalg RSA -keysize 2048 -validity 10000`), base64-encode it, and add it to *Settings → Secrets and variables → Actions* as `ANDROID_KEYSTORE_B64` (first 1800 characters) and `ANDROID_KEYSTORE_B64_2` (the rest), with its password as `ANDROID_KEY_PASSWORD`. Back the keystore up outside the repository: without it, installed apps can no longer be updated. Never commit it; `release.keystore` and `secrets/` are ignored.
7. **An Android OAuth client** in Google Cloud: package name `app.kavanu` and the SHA-1 of that key (the Android release workflow prints it). No client ID from it goes into the app: Google matches it to the Web client by package name and key.

The sync and group logic is covered by unit tests and by a browser test against a simulated Drive API; none of it has yet been run against a real Google account, and the Picker step of joining a group is not exercised by any test.
