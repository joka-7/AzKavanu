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
  - Talmud daf by daf or Mishnah one by one at your own pace, from any tractate
  - numbered units (chapters, simanim, lessons) or plain counted sessions for anything else: a language, exam preparation, a book, a discussion
- Flexible timing: every day, chosen weekdays, chosen days of the month, or a number of times per week or month on whichever days you choose. Own-pace tracks advance only when a session is marked done.
- Calendar in Hebrew or Gregorian months with per-day check-off, holidays and streaks; schedules can use days of the Hebrew month
- Daily links: built-in Sefaria links for the fixed cycles, URL templates for everything else
- Local-first storage in IndexedDB, installable as a PWA, English, Hebrew (RTL) and French
- Google Drive sync into the hidden app-data folder, with per-record merge between devices
- Every day's study has a large check to mark it done, its links as plain links, and a ⋯ menu with an add-or-change link control (for when no link is found or you prefer your own page), a quick reminder and add-to-calendar
- A separate page, `apps/hub`, explains the author's study apps (Shas Radar, Ot va-Ot, Helech va-Ruach, Az Kavanu, KachMispar) and links to each, with a "what's inside" dialog of screenshots and a line each for every app (`apps/hub/tours.js`, images in `apps/hub/tour/`); the settings of Az Kavanu link to it, in Hebrew, English and French. It is plain HTML with no build; deploy it as its own Vercel project with the root directory `apps/hub`. A test checks its addresses against the ones in `packages/core/src/apps.ts`. The app itself shows the same four screens as a tour (`apps/web/src/TourDialog.tsx`, images in `apps/web/public/tour/`) on the first visit, unless the person arrives by a link, and again from the settings.
- Direct links into the author's own study apps: Talmud days (Daf Yomi, Amud Yomi, Daf Weekly, own-pace Talmud) open the page in Shas Radar, and Mishnah days (Mishna Yomi, own-pace Mishnah) open the chapter there (`#/mishnah/<tractate>/<chapter>`, all 63 tractates); the day card labels its links "Open in Sefaria", "Open in Shas Radar" and "Open in אות ואות"; the daily cycles Helech va-Ruach also has (Daily Rambam in one and three chapters, Kitzur Shulchan Arukh, Arukh HaShulchan, Shemirat HaLashon, Chafetz Chaim, Sefer HaMitzvot, Dirshu's Daf Halacha) open that day in it ("Open in Helech va-Ruach", `#/daily/<cycle>/<date>`); Nach Yomi, 929, Tanakh Yomi and Tehillim open the chapter in אות ואות, and the weekly parasha opens its "פרשה" tab (`#/week`), which splits the portion into days. The two addresses are set in `packages/core/src/apps.ts`. Each link carries the track and day (`?kavanu=<track>&day=<date>`); the app then offers a "Done · back to Az Kavanu" button that marks its page done and returns here as `#done=<track>&day=<date>`, which marks that day done (`parseDoneHash`, shown as a banner).
- Add a study to your own calendar (the phone's or computer's calendar app first: in the Android app it opens the phone's calendar on a filled-in event; on a phone browser the calendar file is handed to the calendar app; on a computer it downloads a calendar file; in a browser Google Calendar is offered beside it) with a start time and a length, a repeat rule (the same "when" fields as a track and a meeting: once, daily, weekly on chosen days with a different time for some of them, monthly; ends never, on a date or after N times) and an alert
- Shared-progress groups sign every entry (a key per device, kept on that device), so a change another member makes to your entry is ignored; the owner can restore the group file from their device's copy
- Reminders: optionally only on chosen weekdays; while the app is open, or as a downloadable calendar file that fires with the app closed on any phone or computer (the Android app schedules them itself)
- Export everything as JSON and import it back (validated first, merged per record), from Settings
- Import a learning path exported by StepByLearn (`{ format: 'stepbylearn-path', version: 1, path: { id, title, steps: [{ title, url?, duration? }] } }`, validated by `parsePathExport`): one session per step on the chosen weekdays, each named and linked after its step. The steps live on the track itself (`steps`, tracks document version 4, so an older app refuses the document instead of dropping them), which keeps each name and link with its step when the schedule is edited; a link attached to a day still wins. Importing the same path again updates its steps and keeps the schedule, colour, reminders, link settings and progress (`importPath`, `packages/core/src/pathImport.ts`), from Settings
- Duplicate tracks (the same study created on two devices before they synced) are detected, and one button merges them without losing done days, notes or links
- Study groups on any track, in one of two modes. **Schedule only** (the default): the shared Drive file holds just the plan, members add it to their own calendar and keep their progress to themselves, and the link can be view-only for anyone or limited to listed Google accounts. **Shared progress**: members see each other's days and streaks, with invitations by email, an optional description and maximum size, and a seven-day view of each member's progress. In a group with a size limit the owner approves each new member, so made-up members cannot fill it; an owner can hand the group over to another member; when the owner changes their track, they can update the group's plan and each member chooses whether to apply it

- Two modes behind a small switch at the top: **Study** (calendar, tracks, progress, groups) and **Meet** (groups for now). Settings and invitation links open in whichever mode you are in; the last mode is remembered on the device (`apps/web/src/App.tsx`)
- Meetings: in Meet mode, a gathering with a date, time (kept in its own time zone), an optional repeat (every day, chosen weekdays with a time of their own on some, chosen dates of the month; `nextMeetingStart`), length, place or call link and note, shared as a signed group file. The owner can instead suggest up to 10 times; members vote yes, maybe or no on each and the owner chooses one (`setVote`, `chooseTime`). Members answer yes, no or maybe, everyone in the meeting sees the answers, and the meeting can be added to the device's calendar in the device's own time zone (`GroupManager.createMeeting`, `setRsvp`, `apps/web/src/views/MeetingView.tsx`). A confirmed LetsTalk meet can open Az Kavanu with `#meeting=1&name=…&start=…&tz=…&dur=…`, which only pre-fills the new-meeting form (`parseMeetingLink`, `packages/core/src/meetingLink.ts`); the person still taps Create.
- A Progress tab: each track's streak, the days done in the last 30, a year heat map and a catch-up list of days missed in the last two weeks, each with a button to mark it done; missed days count only from the track's start or first day done. A deleted track can be brought back with Undo
- Notes: a track's note shows on its card; the owner of a group can edit the group's note, which members see after their next sync
- Invitations: an email-only group (Google account emails the owner adds) is worded the same in both group types; the owner can add a note to an invitation and send it to a phone number through the phone's own SMS or WhatsApp (the number is never stored or sent by the app)
- An About card in Settings introduces the app in English and Hebrew

- Android app (Capacitor shell): the same interface, with reminders that fire while the app is closed, and Drive sync through Android's own Google sign-in (Google blocks its web sign-in inside an app).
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

<!-- BEGIN GENERATED TREE (depth=all entries=all) -->
```text
AzKavanu/
├── .claude/                                      # Copied from .ai by ai-sync; regenerate, don't edit
│   ├── agents/
│   │   ├── .ai-managed
│   │   ├── architect.md                          # Reviews a target repo's structure and reports coupling, module boundaries,…
│   │   ├── ciso.md                               # Reviews a target repo for security exposure and reports hardcoded secrets,…
│   │   ├── developer.md                          # Implements specific, already-approved backlog items in a target repo — the…
│   │   ├── docs-sync.md                          # Keeps a target repo's documentation — in-code docs (README, docs/*.md,…
│   │   ├── engineering-manager.md                # Reviews a target repo's delivery health and reports CI gates, commit and PR…
│   │   ├── frontend.md                           # Reviews a target repo's user interface code and reports accessibility…
│   │   ├── performance.md                        # Reviews a target repo's hot paths and reports N+1 queries, unbounded work,…
│   │   ├── planner.md                            # Aggregates the completed role reports in .ai-reviews/ into one prioritized…
│   │   ├── privacy.md                            # Reviews a target repo's handling of personal data and reports PII collection…
│   │   ├── product.md                            # Reviews a target repo from the user's side and reports docs-vs-behavior…
│   │   ├── qa.md                                 # Reviews a target repo's test suite and reports test coverage, isolation, mock…
│   │   ├── senior-dev.md                         # Reviews a target repo's line-level code quality and reports correctness…
│   │   ├── sre.md                                # Reviews a target repo's operability and reports healthchecks, graceful…
│   │   └── tracker.md                            # Keeps a target repo's Jira project in sync with its review backlog and…
│   ├── commands/
│   │   ├── .ai-managed
│   │   ├── docs-bootstrap.md                     # Create a target repo's standard doc set from scratch
│   │   ├── review.md                             # Review the current diff against this repo's coding rules
│   │   ├── role-backlog.md                       # Re-aggregate the role reports already on disk into a fresh prioritized…
│   │   ├── role-implement.md                     # Implement specific, already-approved items from .ai-reviews/BACKLOG.md by…
│   │   ├── role-review.md                        # Run a full multi-role review over a target repo (local path or git URL) and…
│   │   ├── role.md                               # Run a single role agent (qa, architect, product, engineering-manager, sre,…
│   │   ├── sync-docs.md                          # Sync a target repo's in-code documentation and Confluence space with the…
│   │   ├── sync-tracker.md                       # Sync a target repo's review backlog and implementation status to Jira via the…
│   │   └── test.md                               # Write or extend tests for the code in $ARGUMENTS following the testing rules
│   └── skills/
│       ├── add-logging/
│       │   └── SKILL.md                          # Add or fix logging in code using the project's language-idiomatic structured…
│       ├── audit-repo/
│       │   ├── SKILL.md                          # Scan a target project and produce a scored (0-100) health report,…
│       │   └── run_audit.py                      # Collect objective repository-health signals for the audit-repo skill.
│       ├── conventional-commit/
│       │   └── SKILL.md                          # Write a Conventional Commits-formatted git commit message from staged changes
│       ├── customize-config/
│       │   ├── SKILL.md                          # Scaffold and apply ai-project-config.toml — a project-local override file for…
│       │   └── init_config.py                    # Scaffold `ai-project-config.toml` for the customize-config skill.
│       ├── db-migration-safety/
│       │   └── SKILL.md                          # Write or review a database schema migration so it is safe to deploy —…
│       ├── debug-root-cause/
│       │   └── SKILL.md                          # Find and fix the root cause of a bug instead of patching its symptom —…
│       ├── dependency-upgrade/
│       │   └── SKILL.md                          # Upgrade a project's dependencies safely — read the changelog and breaking…
│       ├── engineering-guides/
│       │   ├── reference/
│       │   │   ├── cpp/
│       │   │   │   ├── architecture-guide-detailed.md  # C++ — Architecture & Framework Design Guide (Detailed)
│       │   │   │   ├── architecture-guide-short.md  # C++ — Architecture & Framework Design Guide (Short)
│       │   │   │   ├── coding-guide-detailed.md  # C++ — Coding Implementation Guide (Detailed)
│       │   │   │   ├── coding-guide-short.md     # C++ — Coding Implementation Guide (Short)
│       │   │   │   ├── testing-guide-detailed.md  # C++ — Testing Guide (Detailed)
│       │   │   │   └── testing-guide-short.md    # C++ — Testing Guide (Short)
│       │   │   ├── general/
│       │   │   │   ├── architecture-principles-detailed.md  # General Architecture Principles (Detailed)
│       │   │   │   ├── architecture-principles-short.md  # General Architecture Principles (Short)
│       │   │   │   ├── coding-principles-detailed.md  # General Coding Principles (Detailed)
│       │   │   │   ├── coding-principles-short.md  # General Coding Principles (Short)
│       │   │   │   ├── documentation-principles-detailed.md  # General Documentation Principles (Detailed)
│       │   │   │   ├── documentation-principles-short.md  # General Documentation Principles (Short)
│       │   │   │   ├── testing-principles-detailed.md  # General Testing Principles (Detailed)
│       │   │   │   └── testing-principles-short.md  # General Testing Principles (Short)
│       │   │   ├── python/
│       │   │   │   ├── architecture-guide-detailed.md  # Python — Architecture & Framework Design Guide (Detailed)
│       │   │   │   ├── architecture-guide-short.md  # Python — Architecture & Framework Design Guide (Short)
│       │   │   │   ├── coding-guide-detailed.md  # Python — Coding Implementation Guide (Detailed)
│       │   │   │   ├── coding-guide-short.md     # Python — Coding Implementation Guide (Short)
│       │   │   │   ├── testing-guide-detailed.md  # Python — Testing Guide (Detailed)
│       │   │   │   └── testing-guide-short.md    # Python — Testing Guide (Short)
│       │   │   └── typescript/
│       │   │       ├── architecture-guide-detailed.md  # TypeScript — Architecture & Framework Design Guide (Detailed)
│       │   │       ├── architecture-guide-short.md  # TypeScript — Architecture & Framework Design Guide (Short)
│       │   │       ├── coding-guide-detailed.md  # TypeScript — Coding Implementation Guide (Detailed)
│       │   │       ├── coding-guide-short.md     # TypeScript — Coding Implementation Guide (Short)
│       │   │       ├── testing-guide-detailed.md  # TypeScript — Testing Guide (Detailed)
│       │   │       └── testing-guide-short.md    # TypeScript — Testing Guide (Short)
│       │   └── SKILL.md                          # Look up the full engineering guides for coding, architecture, testing, and…
│       ├── lesson-capture/
│       │   └── SKILL.md                          # Turn a correction into a written rule instead of just a memory for this…
│       ├── port-module/
│       │   └── SKILL.md                          # Port a module from one language to another (for example JS or Python to…
│       ├── pr-description/
│       │   └── SKILL.md                          # Write a clear pull request title and description from the actual diff — what…
│       ├── release-checklist/
│       │   └── SKILL.md                          # Walk through cutting a release — determine the version bump from commits…
│       ├── repo-tree/
│       │   ├── SKILL.md                          # Generate or refresh a repository's annotated file tree — the map of which…
│       │   └── gen_tree.py                       # Render an annotated file tree of a repository into a docs file.
│       ├── role-review/
│       │   ├── SKILL.md                          # The shared output contract for the role agents (qa, architect, product,…
│       │   └── run_manifest.py                   # Track role-review runs in a target repo's .ai-reviews/ directory.
│       ├── scaffold-python-service/
│       │   ├── template/                         # Scaffold template
│       │   │   ├── src/
│       │   │   │   └── example_service/
│       │   │   │       ├── __init__.py           # TODO: one-line package summary.
│       │   │   │       ├── errors.py             # Custom exception hierarchy, rooted at one base class per the Python rules.
│       │   │   │       ├── logging_config.py     # Called once, from the application entry point only.
│       │   │   │       └── main.py               # Typed FastAPI entrypoint.
│       │   │   ├── tests/
│       │   │   │   └── test_smoke.py             # One real smoke test exercising the entrypoint end to end, per the skill's…
│       │   │   ├── README.md                     # Scaffold template
│       │   │   └── pyproject.toml
│       │   └── SKILL.md                          # Scaffold a new Python backend service or package with the standard project…
│       ├── threat-model/
│       │   └── SKILL.md                          # Produce a threat model for a feature or system using STRIDE over its data…
│       ├── work-issues/
│       │   └── SKILL.md                          # Take the open GitHub issues labeled `ready` in a repo and work them one at a…
│       ├── write-design-doc/
│       │   └── SKILL.md                          # Produce an HLD/LLD design document — either documenting an existing repo's…
│       └── .ai-managed
├── .github/
│   ├── ISSUE_TEMPLATE/
│   │   ├── bug.yml
│   │   └── feature.yml
│   ├── workflows/
│   │   ├── android.yml                           # On main: build, sign with the permanent key and publish AzKavanu.apk as a…
│   │   ├── build.yml                             # CI: typecheck, lint, test, build and end-to-end test the web app, build an…
│   │   └── security.yml                          # Gitleaks, npm audit, Trivy and CodeQL
│   ├── dependabot.yml                            # Weekly updates for npm, Actions, Gradle and the .ai submodule
│   └── pull_request_template.md                  # Summary
├── apps/
│   ├── hub/
│   │   ├── icons/                                # The logos of the apps, 96 px, copied from each app's own icon
│   │   │   ├── az-kavanu.png
│   │   │   ├── helech-va-ruach.png
│   │   │   ├── kach-mispar.png
│   │   │   ├── ot-va-ot.png
│   │   │   └── shas-radar.png
│   │   ├── tour/
│   │   │   ├── az-kavanu/
│   │   │   │   ├── en/
│   │   │   │   │   ├── 1.webp
│   │   │   │   │   ├── 2.webp
│   │   │   │   │   ├── 3.webp
│   │   │   │   │   └── 4.webp
│   │   │   │   ├── fr/
│   │   │   │   │   ├── 1.webp
│   │   │   │   │   ├── 2.webp
│   │   │   │   │   ├── 3.webp
│   │   │   │   │   └── 4.webp
│   │   │   │   └── he/
│   │   │   │       ├── 1.webp
│   │   │   │       ├── 2.webp
│   │   │   │       ├── 3.webp
│   │   │   │       └── 4.webp
│   │   │   ├── helech-va-ruach/
│   │   │   │   ├── en/
│   │   │   │   │   ├── 1.webp
│   │   │   │   │   ├── 2.webp
│   │   │   │   │   ├── 3.webp
│   │   │   │   │   ├── 4.webp
│   │   │   │   │   └── 5.webp
│   │   │   │   ├── fr/
│   │   │   │   │   ├── 1.webp
│   │   │   │   │   ├── 2.webp
│   │   │   │   │   ├── 3.webp
│   │   │   │   │   ├── 4.webp
│   │   │   │   │   └── 5.webp
│   │   │   │   └── he/
│   │   │   │       ├── 1.webp
│   │   │   │       ├── 2.webp
│   │   │   │       ├── 3.webp
│   │   │   │       ├── 4.webp
│   │   │   │       └── 5.webp
│   │   │   ├── kach-mispar/
│   │   │   │   ├── 1.webp
│   │   │   │   ├── 2.webp
│   │   │   │   ├── 3.webp
│   │   │   │   └── 4.webp
│   │   │   ├── ot-va-ot/
│   │   │   │   ├── en/
│   │   │   │   │   ├── 1.webp
│   │   │   │   │   ├── 2.webp
│   │   │   │   │   ├── 3.webp
│   │   │   │   │   ├── 4.webp
│   │   │   │   │   └── 5.webp
│   │   │   │   ├── fr/
│   │   │   │   │   ├── 1.webp
│   │   │   │   │   ├── 2.webp
│   │   │   │   │   ├── 3.webp
│   │   │   │   │   ├── 4.webp
│   │   │   │   │   └── 5.webp
│   │   │   │   └── he/
│   │   │   │       ├── 1.webp
│   │   │   │       ├── 2.webp
│   │   │   │       ├── 3.webp
│   │   │   │       ├── 4.webp
│   │   │   │       └── 5.webp
│   │   │   └── shas-radar/
│   │   │       ├── en/
│   │   │       │   ├── 1.webp
│   │   │       │   ├── 2.webp
│   │   │       │   ├── 3.webp
│   │   │       │   ├── 4.webp
│   │   │       │   └── 5.webp
│   │   │       ├── fr/
│   │   │       │   ├── 1.webp
│   │   │       │   ├── 2.webp
│   │   │       │   ├── 3.webp
│   │   │       │   ├── 4.webp
│   │   │       │   └── 5.webp
│   │   │       └── he/
│   │   │           ├── 1.webp
│   │   │           ├── 2.webp
│   │   │           ├── 3.webp
│   │   │           ├── 4.webp
│   │   │           └── 5.webp
│   │   ├── hub.css                               # Styles of the apps page, light and dark
│   │   ├── hub.js                                # The app list, its texts in Hebrew, English and French, and the language switch
│   │   ├── index.html                            # The page of the author's study apps: what each is and a link to it, in three…
│   │   ├── tours.d.ts
│   │   ├── tours.js
│   │   └── vercel.json                           # Vercel settings for the apps page (root apps/hub, no build) and its headers
│   └── web/
│       ├── android/                              # Capacitor Android project wrapping the web build
│       │   ├── app/
│       │   │   ├── src/
│       │   │   │   ├── androidTest/
│       │   │   │   │   └── java/
│       │   │   │   │       └── com/
│       │   │   │   │           └── getcapacitor/
│       │   │   │   │               └── myapp/
│       │   │   │   │                   └── ExampleInstrumentedTest.java
│       │   │   │   ├── main/
│       │   │   │   │   ├── java/
│       │   │   │   │   │   └── app/
│       │   │   │   │   │       └── kavanu/
│       │   │   │   │   │           ├── DeviceCalendarPlugin.java
│       │   │   │   │   │           └── MainActivity.java
│       │   │   │   │   ├── res/
│       │   │   │   │   │   ├── drawable/
│       │   │   │   │   │   │   ├── ic_launcher_background.xml
│       │   │   │   │   │   │   └── splash.png
│       │   │   │   │   │   ├── drawable-land-hdpi/
│       │   │   │   │   │   │   └── splash.png
│       │   │   │   │   │   ├── drawable-land-mdpi/
│       │   │   │   │   │   │   └── splash.png
│       │   │   │   │   │   ├── drawable-land-xhdpi/
│       │   │   │   │   │   │   └── splash.png
│       │   │   │   │   │   ├── drawable-land-xxhdpi/
│       │   │   │   │   │   │   └── splash.png
│       │   │   │   │   │   ├── drawable-land-xxxhdpi/
│       │   │   │   │   │   │   └── splash.png
│       │   │   │   │   │   ├── drawable-port-hdpi/
│       │   │   │   │   │   │   └── splash.png
│       │   │   │   │   │   ├── drawable-port-mdpi/
│       │   │   │   │   │   │   └── splash.png
│       │   │   │   │   │   ├── drawable-port-xhdpi/
│       │   │   │   │   │   │   └── splash.png
│       │   │   │   │   │   ├── drawable-port-xxhdpi/
│       │   │   │   │   │   │   └── splash.png
│       │   │   │   │   │   ├── drawable-port-xxxhdpi/
│       │   │   │   │   │   │   └── splash.png
│       │   │   │   │   │   ├── drawable-v24/
│       │   │   │   │   │   │   └── ic_launcher_foreground.xml
│       │   │   │   │   │   ├── layout/
│       │   │   │   │   │   │   └── activity_main.xml
│       │   │   │   │   │   ├── mipmap-anydpi-v26/
│       │   │   │   │   │   │   ├── ic_launcher.xml
│       │   │   │   │   │   │   └── ic_launcher_round.xml
│       │   │   │   │   │   ├── mipmap-hdpi/
│       │   │   │   │   │   │   ├── ic_launcher.png
│       │   │   │   │   │   │   ├── ic_launcher_background.png
│       │   │   │   │   │   │   ├── ic_launcher_foreground.png
│       │   │   │   │   │   │   └── ic_launcher_round.png
│       │   │   │   │   │   ├── mipmap-mdpi/
│       │   │   │   │   │   │   ├── ic_launcher.png
│       │   │   │   │   │   │   ├── ic_launcher_background.png
│       │   │   │   │   │   │   ├── ic_launcher_foreground.png
│       │   │   │   │   │   │   └── ic_launcher_round.png
│       │   │   │   │   │   ├── mipmap-xhdpi/
│       │   │   │   │   │   │   ├── ic_launcher.png
│       │   │   │   │   │   │   ├── ic_launcher_background.png
│       │   │   │   │   │   │   ├── ic_launcher_foreground.png
│       │   │   │   │   │   │   └── ic_launcher_round.png
│       │   │   │   │   │   ├── mipmap-xxhdpi/
│       │   │   │   │   │   │   ├── ic_launcher.png
│       │   │   │   │   │   │   ├── ic_launcher_background.png
│       │   │   │   │   │   │   ├── ic_launcher_foreground.png
│       │   │   │   │   │   │   └── ic_launcher_round.png
│       │   │   │   │   │   ├── mipmap-xxxhdpi/
│       │   │   │   │   │   │   ├── ic_launcher.png
│       │   │   │   │   │   │   ├── ic_launcher_background.png
│       │   │   │   │   │   │   ├── ic_launcher_foreground.png
│       │   │   │   │   │   │   └── ic_launcher_round.png
│       │   │   │   │   │   ├── values/
│       │   │   │   │   │   │   ├── strings.xml
│       │   │   │   │   │   │   └── styles.xml
│       │   │   │   │   │   ├── values-he/
│       │   │   │   │   │   │   └── strings.xml
│       │   │   │   │   │   └── xml/
│       │   │   │   │   │       ├── backup_rules.xml
│       │   │   │   │   │       ├── data_extraction_rules.xml
│       │   │   │   │   │       └── file_paths.xml
│       │   │   │   │   └── AndroidManifest.xml
│       │   │   │   └── test/
│       │   │   │       └── java/
│       │   │   │           └── com/
│       │   │   │               └── getcapacitor/
│       │   │   │                   └── myapp/
│       │   │   │                       └── ExampleUnitTest.java
│       │   │   ├── .gitignore
│       │   │   ├── build.gradle
│       │   │   ├── capacitor.build.gradle
│       │   │   └── proguard-rules.pro
│       │   ├── gradle/
│       │   │   └── wrapper/
│       │   │       ├── gradle-wrapper.jar
│       │   │       └── gradle-wrapper.properties
│       │   ├── .gitignore
│       │   ├── build.gradle
│       │   ├── capacitor.settings.gradle
│       │   ├── gradle.properties
│       │   ├── gradlew
│       │   ├── gradlew.bat
│       │   ├── settings.gradle
│       │   └── variables.gradle
│       ├── icon/
│       │   ├── art.png                           # Logo master: the book and check mark on transparency
│       │   └── background.png                    # Logo master: the blue gradient behind the art
│       ├── public/
│       │   ├── .well-known/
│       │   │   └── assetlinks.json
│       │   ├── tour/
│       │   │   ├── en/
│       │   │   │   ├── 1.webp
│       │   │   │   ├── 2.webp
│       │   │   │   ├── 3.webp
│       │   │   │   └── 4.webp
│       │   │   ├── fr/
│       │   │   │   ├── 1.webp
│       │   │   │   ├── 2.webp
│       │   │   │   ├── 3.webp
│       │   │   │   └── 4.webp
│       │   │   └── he/
│       │   │       ├── 1.webp
│       │   │       ├── 2.webp
│       │   │       ├── 3.webp
│       │   │       └── 4.webp
│       │   ├── apple-touch-icon.png              # Generated by scripts/gen-icons.py
│       │   ├── favicon.png                       # Generated by scripts/gen-icons.py
│       │   ├── icon-192.png                      # Generated by scripts/gen-icons.py
│       │   ├── privacy.html                      # Privacy policy in English and Hebrew; the consent screen links here
│       │   ├── sw-notify.js                      # Service-worker hook: tapping a reminder opens the day's study link
│       │   ├── web-192.png                       # Generated by scripts/gen-icons.py: installed-website icon, with a globe
│       │   ├── web-512.png                       # Generated by scripts/gen-icons.py: installed-website icon, with a globe
│       │   └── web-maskable-512.png              # Generated by scripts/gen-icons.py: art inside the maskable safe circle
│       ├── src/
│       │   ├── platform/
│       │   │   ├── appLinks.ts
│       │   │   ├── boundedJson.ts
│       │   │   ├── deviceCalendar.ts             # Opens the phone's calendar app on a filled-in event, through the app's own…
│       │   │   ├── googleAuth.ts                 # AccessTokenSource contract and the browser's Google Identity Services token…
│       │   │   ├── googleDrive.ts                # DrivePort over the Drive REST API, confined to the app-data folder
│       │   │   ├── googleGroupFiles.ts           # Shared group files in the visible Kavanu folder, and their permissions
│       │   │   ├── idbStore.ts                   # LocalStorePort over one IndexedDB object store
│       │   │   ├── install.ts
│       │   │   ├── nativeGoogleAuth.ts           # Android: Drive tokens from the OS through @joka-07/capacitor-auth
│       │   │   ├── notifications.ts              # Reminder schedulers: timers in the browser, local notifications on Android
│       │   │   ├── picker.ts                     # Google Picker: the one explicit grant needed to join someone else's group
│       │   │   ├── prefs.ts                      # Per-device values in localStorage, held in memory when the browser blocks it
│       │   │   └── share.ts
│       │   ├── views/
│       │   │   ├── CalendarView.tsx              # Hebrew or Gregorian month with check-off, holidays and streaks
│       │   │   ├── DurationField.tsx
│       │   │   ├── EventPanel.tsx                # Adds a study to the user's own calendar: details, repeat rule and alert
│       │   │   ├── GroupsView.tsx                # Create, join, invite to and leave study groups
│       │   │   ├── Icon.tsx
│       │   │   ├── KeyMissingNotice.tsx
│       │   │   ├── Linkified.tsx
│       │   │   ├── MeetingView.tsx
│       │   │   ├── NoteWithChat.tsx
│       │   │   ├── PathImport.tsx
│       │   │   ├── PendingMembers.tsx
│       │   │   ├── ProgressView.tsx
│       │   │   ├── ReminderOrCalendar.tsx
│       │   │   ├── ReminderPanel.tsx
│       │   │   ├── SealKeyBackup.tsx
│       │   │   ├── SettingsView.tsx              # Language, Drive connection, reminders, export and reset
│       │   │   ├── Sheet.tsx
│       │   │   ├── TimeField.tsx
│       │   │   ├── TracksView.tsx                # Your tracks: adding one from the catalogue or your own, and editing it
│       │   │   ├── WeekdayPicker.tsx
│       │   │   └── WhenFields.tsx
│       │   ├── App.tsx                           # App shell: tabs for tracks, calendar, groups and settings
│       │   ├── InstallBanner.tsx                 # On a phone without the web app installed: how to install it
│       │   ├── StartupError.tsx                  # Shown instead of the app when it cannot start: retry, save a copy, start over
│       │   ├── SyncStartNotice.tsx
│       │   ├── TourDialog.tsx
│       │   ├── ViewBoundary.tsx
│       │   ├── calendarFile.ts                   # Downloads a track's upcoming reminders as an .ics calendar file
│       │   ├── confirm.tsx
│       │   ├── context.tsx                       # React context and hooks for the services and the local replica
│       │   ├── css-custom-properties.d.ts        # Lets the style prop take --custom CSS properties without a cast
│       │   ├── describe.ts                       # One-line human summaries of schedules; weekday names
│       │   ├── deviceLanguage.ts
│       │   ├── download.ts                       # Hands the browser a file to save (exports, calendar files)
│       │   ├── errors.ts                         # Turns each known sync, Drive and group error into a translated sentence
│       │   ├── i18n.fr.ts
│       │   ├── i18n.ts                           # Every user-facing string, in English and Hebrew, and the language switch
│       │   ├── inviteLink.ts
│       │   ├── joinLink.ts                       # Reads an invitation link's #join= hash: Drive file id and the owner's key
│       │   ├── main.tsx                          # Entry point: creates the services and renders the app
│       │   ├── materialSearch.ts
│       │   ├── presets.ts                        # Catalogue of track presets shown when adding a track
│       │   ├── readJsonFile.ts
│       │   ├── services.ts                       # Composition root: local store, repository, SyncController, reminder replanning
│       │   ├── styles.css
│       │   ├── useToday.ts
│       │   ├── vite-env.d.ts
│       │   └── when.ts
│       ├── test/                                 # Vitest: web adapters and errors in Node; screens (.tsx) in happy-dom
│       │   ├── platform/
│       │   │   ├── appLinks.test.ts
│       │   │   ├── boundedJson.test.ts
│       │   │   ├── googleAuth.test.ts
│       │   │   ├── googleDrive.test.ts
│       │   │   ├── googleGroupFiles.test.ts
│       │   │   ├── idbStore.test.ts
│       │   │   ├── prefs.test.ts
│       │   │   └── share.test.ts
│       │   ├── views/
│       │   │   ├── CalendarView.test.tsx
│       │   │   ├── EventPanel.test.tsx
│       │   │   ├── GroupsView.test.tsx
│       │   │   ├── Icon.test.tsx
│       │   │   ├── KeyMissingNotice.test.tsx
│       │   │   ├── Linkified.test.tsx
│       │   │   ├── PathImport.test.tsx
│       │   │   ├── ProgressView.test.tsx
│       │   │   ├── ReminderOrCalendar.test.tsx
│       │   │   ├── ReminderPanel.test.tsx
│       │   │   ├── SealKeyBackup.test.tsx
│       │   │   ├── SettingsView.test.tsx
│       │   │   ├── Sheet.test.tsx
│       │   │   ├── TimeField.test.tsx
│       │   │   └── TracksView.test.tsx
│       │   ├── App.test.tsx
│       │   ├── InstallBanner.test.tsx
│       │   ├── StartupError.test.tsx
│       │   ├── SyncStartNotice.test.tsx
│       │   ├── TourDialog.test.ts
│       │   ├── TourDialogLanguage.test.tsx
│       │   ├── ViewBoundary.test.tsx
│       │   ├── confirm.test.tsx
│       │   ├── deviceLanguage.test.ts
│       │   ├── errors.test.ts
│       │   ├── hub.test.ts                       # Checks that the apps page links to the addresses Az Kavanu links to
│       │   ├── i18n.test.ts
│       │   ├── joinLink.test.ts
│       │   ├── readJsonFile.test.ts
│       │   ├── services.test.ts
│       │   └── services.tsx                      # Test services: real Repository and SyncController over memory, rendered in…
│       ├── .env.example                          # Google client ID, API key and app id (build-time, not secret)
│       ├── capacitor.config.ts                   # Android app id (app.kavanu), name and web build folder
│       ├── index.html
│       ├── package.json
│       ├── tsconfig.json
│       ├── vercel.json                           # Vercel build settings (root apps/web) and security headers
│       ├── vite.config.ts
│       └── vitest.config.ts                      # Vitest settings, kept apart from vite.config.ts so tests skip the PWA plugin
├── docs/
│   ├── screenshots/
│   │   ├── en-dark-calendar.png
│   │   ├── en-dark-groups.png
│   │   ├── en-dark-settings.png
│   │   ├── en-dark-tracks.png
│   │   ├── en-light-calendar.png
│   │   ├── en-light-groups.png
│   │   ├── en-light-settings.png
│   │   ├── en-light-tracks.png
│   │   ├── he-dark-calendar.png
│   │   ├── he-dark-groups.png
│   │   ├── he-dark-settings.png
│   │   ├── he-dark-tracks.png
│   │   ├── he-light-calendar.png
│   │   ├── he-light-groups.png
│   │   ├── he-light-settings.png
│   │   └── he-light-tracks.png
│   ├── .structure-notes.toml
│   ├── ARCHITECTURE.md                           # Kavanu — Architecture Document
│   ├── HLD.md                                    # High-level design
│   ├── LLD.md                                    # Low-level design
│   ├── PRIVATE-MEMBERS-DESIGN.md                 # Design: a group mode where only the organizer sees members' data
│   └── STRUCTURE.md                              # Repository structure
├── e2e/                                          # Playwright end-to-end tests of the critical paths, desktop and phone
│   ├── critical-paths.spec.ts
│   └── tsconfig.json
├── packages/
│   └── core/                                     # Platform-free TypeScript: model, schedules, merge, sync, groups, reminders
│       ├── src/
│       │   ├── apps.ts                           # Addresses of Shas Radar, Ot va-Ot and Helech va-Ruach, and which studies open…
│       │   ├── calendarEvent.ts                  # Calendar events for a study: repeat rules, end conditions, Google Calendar…
│       │   ├── crdt.ts                           # Per-record last-writer-wins merge of record documents
│       │   ├── curricula.ts                      # Ordered unit lists: Talmud by daf, Mishnah by mishna
│       │   ├── dates.ts                          # Calendar-date (YYYY-MM-DD) helpers
│       │   ├── dedupe.ts
│       │   ├── groups.ts                         # GroupManager: shared group files holding a section per member
│       │   ├── hlc.ts                            # Hybrid logical clock stamps that sort as strings
│       │   ├── ics.ts                            # ICalendar (.ics) text: escaping, line folding, events
│       │   ├── index.ts                          # Public exports of @kavanu/core
│       │   ├── keyBackup.ts
│       │   ├── links.ts                          # Daily study links: Sefaria and URL templates, unsafe schemes rejected
│       │   ├── locale.ts
│       │   ├── materials.ts
│       │   ├── materialsData.ts
│       │   ├── meeting.ts
│       │   ├── meetingLink.ts
│       │   ├── memory.ts                         # In-memory store, Drive and group-file doubles for tests
│       │   ├── model.ts                          # Zod schemas and types for every document; parseDoc, parseGroupDoc
│       │   ├── pathImport.ts
│       │   ├── ports.ts                          # DrivePort and LocalStorePort interfaces
│       │   ├── progress.ts
│       │   ├── reminders.ts                      # PlanReminders: the notifications wanted in the coming window
│       │   ├── repository.ts                     # Repository: the local replica, writes stamped with HLCs, dirty tracking
│       │   ├── schedule.ts                       # Schedule engine: which session falls on a date, period progress
│       │   ├── sealing.ts
│       │   ├── signing.ts
│       │   ├── sync.ts                           # SyncEngine: pull, merge and push documents with Drive
│       │   └── weekly.ts
│       ├── test/                                 # Vitest: schedules, links, merge, multi-device sync and groups
│       │   ├── core.test.ts
│       │   ├── dedupe.test.ts
│       │   ├── groups.test.ts
│       │   ├── keyBackup.test.ts
│       │   ├── locale.test.ts
│       │   ├── materials.test.ts
│       │   ├── meeting.test.ts
│       │   ├── meetingLink.test.ts
│       │   ├── meetings.test.ts
│       │   ├── pathImport.test.ts
│       │   ├── progress.test.ts
│       │   ├── repository.test.ts
│       │   ├── sealing.test.ts
│       │   ├── signing.test.ts
│       │   ├── sync.test.ts
│       │   └── weekly.test.ts
│       ├── package.json
│       └── tsconfig.json
├── scripts/
│   ├── check-privacy-page.mjs                    # Build check: privacy page shipped, still describes what leaves the device,…
│   ├── gen-icons.py                              # Regenerate every app icon and splash screen from the two masters in…
│   └── gen-materials.mjs
├── .ai                                           # Ogen-ai submodule: shared AI-assistant rules, skills and agents
├── .ai-sync-state.json                           # Hashes of the files ai-sync generated, so re-runs don't clobber edits
├── .gitignore
├── .gitmodules
├── .oxlintrc.json                                # Lint rules (Oxlint): correctness errors, no any, ! or unchecked casts in…
├── AGENTS.md                                     # Generated by ai-sync: coding rules for AI assistants
├── AUDIT_REPORT.md                               # Repository Audit Report
├── CLAUDE.md                                     # Generated by ai-sync: copy of AGENTS.md for Claude Code
├── LICENSE
├── README.md                                     # Az Kavanu · אז קבענו
├── SECURITY.md                                   # Security Policy
├── ai-config.local.md                            # Project rules appended to AGENTS.md
├── ai-config.toml                                # Which ogen-ai rule fragments, tools and options ai-sync compiles
├── package-lock.json
├── package.json
└── playwright.config.ts                          # End-to-end test settings: serves the build with vite preview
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

Every push to `main` also runs **Android release**, which signs the APK with the app's permanent key and publishes it as a GitHub release. The latest is always at <https://github.com/joka-7/AzKavanu/releases/latest/download/AzKavanu.apk>. It needs the signing secrets described under *Android* below.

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
