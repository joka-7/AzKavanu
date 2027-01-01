# Repository structure

Every file in this repo and what is inside it. The tree below is **generated** —
run `python .ai/skills/repo-tree/gen_tree.py --project . --output docs/STRUCTURE.md`
to refresh it, and never edit between the markers by hand.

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
│       │   ├── 404.html
│       │   ├── apple-touch-icon.png              # Generated by scripts/gen-icons.py
│       │   ├── favicon.png                       # Generated by scripts/gen-icons.py
│       │   ├── icon-192.png                      # Generated by scripts/gen-icons.py
│       │   ├── privacy.html                      # Privacy policy in English and Hebrew; the consent screen links here
│       │   ├── robots.txt
│       │   ├── sitemap.xml
│       │   ├── sw-notify.js                      # Service-worker hook: tapping a reminder opens the day's study link
│       │   ├── web-192.png                       # Generated by scripts/gen-icons.py: installed-website icon, with a globe
│       │   ├── web-512.png                       # Generated by scripts/gen-icons.py: installed-website icon, with a globe
│       │   └── web-maskable-512.png              # Generated by scripts/gen-icons.py: art inside the maskable safe circle
│       ├── src/
│       │   ├── platform/
│       │   │   ├── ai.ts
│       │   │   ├── aiStore.ts
│       │   │   ├── androidApp.ts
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
│       │   │   ├── AiSettings.tsx
│       │   │   ├── AiTrackPanel.tsx
│       │   │   ├── CalendarView.tsx              # The day: its date, holidays, and each study with check-off and streak
│       │   │   ├── DateInput.tsx
│       │   │   ├── DayMeetings.tsx
│       │   │   ├── DurationField.tsx
│       │   │   ├── EventPanel.tsx                # Adds a study to the user's own calendar: details, repeat rule and alert
│       │   │   ├── GroupsView.tsx                # Create, join, invite to and leave study groups
│       │   │   ├── Icon.tsx
│       │   │   ├── KeyMissingNotice.tsx
│       │   │   ├── LeadPicker.tsx
│       │   │   ├── LearnedBefore.tsx
│       │   │   ├── Linkified.tsx
│       │   │   ├── MeetingReminder.tsx
│       │   │   ├── MeetingView.tsx
│       │   │   ├── MonthCard.tsx                 # Hebrew or Gregorian month, of every track or of one with its material on each…
│       │   │   ├── MoreOptionsSummary.tsx
│       │   │   ├── NoteWithChat.tsx
│       │   │   ├── PassphraseForm.tsx
│       │   │   ├── PathImport.tsx
│       │   │   ├── PendingMembers.tsx
│       │   │   ├── ProgressView.tsx
│       │   │   ├── ReminderOrCalendar.tsx
│       │   │   ├── ReminderPanel.tsx
│       │   │   ├── ReminderStatus.tsx
│       │   │   ├── ReviewsFields.tsx             # Form part of the Talmud with reviews: join the current order, or a tractate…
│       │   │   ├── SealKeyBackup.tsx
│       │   │   ├── SettingsView.tsx              # Language, Drive connection, reminders, export and reset
│       │   │   ├── Sheet.tsx
│       │   │   ├── SigningKeyLock.tsx
│       │   │   ├── SiyumView.tsx
│       │   │   ├── TimeField.tsx
│       │   │   ├── TracksView.tsx                # Your tracks: adding one from the catalogue or your own, and editing it
│       │   │   ├── WeekdayPicker.tsx
│       │   │   └── WhenFields.tsx
│       │   ├── App.tsx                           # App shell: tabs for tracks, calendar, groups and settings
│       │   ├── AppUpdateNotice.tsx
│       │   ├── BackupNotice.tsx
│       │   ├── InstallBanner.tsx                 # On a phone without the web app installed: how to install it
│       │   ├── InstallButton.tsx
│       │   ├── Introduction.tsx
│       │   ├── ScreenSwitch.tsx
│       │   ├── StartupError.tsx                  # Shown instead of the app when it cannot start: retry, save a copy, start over
│       │   ├── SyncStartNotice.tsx
│       │   ├── ViewBoundary.tsx
│       │   ├── backLayers.ts
│       │   ├── backupFile.ts
│       │   ├── calendarFile.ts                   # Downloads a track's upcoming reminders as an .ics calendar file
│       │   ├── confirm.tsx
│       │   ├── context.tsx                       # React context and hooks for the services and the local replica
│       │   ├── css-custom-properties.d.ts        # Lets the style prop take --custom CSS properties without a cast
│       │   ├── describe.ts                       # One-line human summaries of schedules; weekday names
│       │   ├── deviceLanguage.ts
│       │   ├── download.ts                       # Hands the browser a file to save (exports, calendar files)
│       │   ├── errors.ts                         # Turns each known sync, Drive and group error into a translated sentence
│       │   ├── hebrewDate.ts
│       │   ├── i18n.fr.ts
│       │   ├── i18n.ts                           # Every user-facing string, in English and Hebrew, and the language switch
│       │   ├── inviteLink.ts
│       │   ├── joinLink.ts                       # Reads an invitation link's #join= hash: Drive file id and the owner's key
│       │   ├── main.tsx                          # Entry point: creates the services and renders the app
│       │   ├── materialSearch.ts
│       │   ├── meetingReminders.ts
│       │   ├── presets.ts                        # Catalogue of track presets shown when adding a track
│       │   ├── readJsonFile.ts
│       │   ├── reminderLead.ts
│       │   ├── reminderPlan.ts
│       │   ├── services.ts                       # Composition root: local store, repository, SyncController, reminder replanning
│       │   ├── styles.css
│       │   ├── tabLink.ts
│       │   ├── theme.ts
│       │   ├── useModal.ts
│       │   ├── useToday.ts
│       │   ├── vite-env.d.ts
│       │   └── when.ts
│       ├── test/                                 # Vitest: web adapters and errors in Node; screens (.tsx) in happy-dom
│       │   ├── platform/
│       │   │   ├── ai.test.ts
│       │   │   ├── androidApp.test.ts
│       │   │   ├── appLinks.test.ts
│       │   │   ├── boundedJson.test.ts
│       │   │   ├── googleAuth.test.ts
│       │   │   ├── googleDrive.test.ts
│       │   │   ├── googleGroupFiles.test.ts
│       │   │   ├── idbStore.test.ts
│       │   │   ├── notifications.test.ts
│       │   │   ├── prefs.test.ts
│       │   │   └── share.test.ts
│       │   ├── views/
│       │   │   ├── AiTrackPanel.test.tsx
│       │   │   ├── CalendarView.test.tsx
│       │   │   ├── EventPanel.test.tsx
│       │   │   ├── GroupsView.test.tsx
│       │   │   ├── Icon.test.tsx
│       │   │   ├── KeyMissingNotice.test.tsx
│       │   │   ├── LeadPicker.test.tsx
│       │   │   ├── LearnedBefore.test.tsx
│       │   │   ├── Linkified.test.tsx
│       │   │   ├── PathImport.test.tsx
│       │   │   ├── ProgressView.test.tsx
│       │   │   ├── ReminderOrCalendar.test.tsx
│       │   │   ├── ReminderPanel.test.tsx
│       │   │   ├── ReminderStatus.test.tsx
│       │   │   ├── SealKeyBackup.test.tsx
│       │   │   ├── SettingsView.test.tsx
│       │   │   ├── Sheet.test.tsx
│       │   │   ├── SigningKeyLock.test.tsx
│       │   │   ├── SiyumView.test.tsx
│       │   │   ├── TimeField.test.tsx
│       │   │   ├── TracksView.test.tsx
│       │   │   └── TracksViewEdit.test.tsx
│       │   ├── App.test.tsx
│       │   ├── AppUpdateNotice.test.tsx
│       │   ├── BackupNotice.test.tsx
│       │   ├── InstallBanner.test.tsx
│       │   ├── Introduction.test.tsx
│       │   ├── StartupError.test.tsx
│       │   ├── SyncStartNotice.test.tsx
│       │   ├── ViewBoundary.test.tsx
│       │   ├── backLayers.test.tsx
│       │   ├── confirm.test.tsx
│       │   ├── deviceLanguage.test.ts
│       │   ├── errors.test.ts
│       │   ├── hebrewDate.test.ts
│       │   ├── hub.test.ts                       # Checks that the apps page links to the addresses Az Kavanu links to
│       │   ├── i18n.test.ts
│       │   ├── joinLink.test.ts
│       │   ├── readJsonFile.test.ts
│       │   ├── reminderLead.test.ts
│       │   ├── services.test.ts
│       │   ├── services.tsx                      # Test services: real Repository and SyncController over memory, rendered in…
│       │   ├── tabLink.test.ts
│       │   └── theme.test.ts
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
│   ├── fake-drive.ts
│   ├── screens.spec.ts
│   └── tsconfig.json
├── packages/
│   └── core/                                     # Platform-free TypeScript: model, schedules, merge, sync, groups, reminders
│       ├── src/
│       │   ├── apps.ts                           # Addresses of Shas Radar, Ot va-Ot and Helech va-Ruach, and which studies open…
│       │   ├── base64url.ts
│       │   ├── calendarEvent.ts                  # Calendar events for a study: repeat rules, end conditions, Google Calendar…
│       │   ├── crdt.ts                           # Per-record last-writer-wins merge of record documents
│       │   ├── curricula.ts                      # Ordered unit lists: Talmud by daf, Mishnah by mishna
│       │   ├── dates.ts                          # Calendar-date (YYYY-MM-DD) helpers
│       │   ├── dayRef.ts                         # A day's material in a few characters, for the month grid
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
│       │   ├── meetingReminders.ts
│       │   ├── memory.ts                         # In-memory store, Drive and group-file doubles for tests
│       │   ├── model.ts                          # Zod schemas and types for every document; parseDoc, parseGroupDoc
│       │   ├── passphrase.ts
│       │   ├── pathImport.ts
│       │   ├── ports.ts                          # DrivePort and LocalStorePort interfaces
│       │   ├── progress.ts
│       │   ├── reminderLead.ts
│       │   ├── reminders.ts                      # PlanReminders: the notifications wanted in the coming window
│       │   ├── replan.ts
│       │   ├── repository.ts                     # Repository: the local replica, writes stamped with HLCs, dirty tracking
│       │   ├── restDays.ts
│       │   ├── safeText.ts
│       │   ├── schedule.ts                       # Schedule engine: which session falls on a date, period progress
│       │   ├── sealing.ts
│       │   ├── sectionFinish.ts
│       │   ├── signing.ts
│       │   ├── siyum.ts
│       │   ├── sync.ts                           # SyncEngine: pull, merge and push documents with Drive
│       │   ├── talmudReviews.ts
│       │   ├── trackProposal.ts
│       │   └── weekly.ts
│       ├── test/                                 # Vitest: schedules, links, merge, multi-device sync and groups
│       │   ├── core.test.ts
│       │   ├── dayRef.test.ts
│       │   ├── dedupe.test.ts
│       │   ├── groups.test.ts
│       │   ├── keyBackup.test.ts
│       │   ├── locale.test.ts
│       │   ├── materials.test.ts
│       │   ├── meeting.test.ts
│       │   ├── meetingLink.test.ts
│       │   ├── meetingReminders.test.ts
│       │   ├── meetings.test.ts
│       │   ├── pathImport.test.ts
│       │   ├── progress.test.ts
│       │   ├── reminderLead.test.ts
│       │   ├── replan.test.ts
│       │   ├── repository.test.ts
│       │   ├── restDays.test.ts
│       │   ├── sealing.test.ts
│       │   ├── sectionFinish.test.ts
│       │   ├── signing.test.ts
│       │   ├── siyum.test.ts
│       │   ├── sync.test.ts
│       │   ├── talmudReviews.test.ts
│       │   ├── trackProposal.test.ts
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
