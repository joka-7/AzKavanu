# Repository Audit Report

**Project:** AzKavanu · **Stack:** TypeScript (React PWA, Capacitor/Android), Python scripts · **Date:** 2026-12-21
**Overall score:** 77/100 (plain mean of the six scores below; no custom weights or rules)

## Architecture & Design — 70/100 (confidence: medium)
The layering is sound: a platform-free `core`, adapters behind ports, an in-memory double for every port. The weak point is the storage layer, which assumes one running copy of the app per device. Two copies (installed PWA plus a browser tab) overwrite each other's stored documents.

**Issues**
- **Fixed.** `packages/core/src/repository.ts` (`put`, `applyMerged`, `setDirty`) and `packages/core/src/sync.ts` — each instance wrote whole documents from its own in-memory copy, so a stale instance deleted records another instance stored, locally and on Drive (reproduced with the real `SyncEngine`). Writes now merge with the stored document in one store transaction, sync refreshes first, and instances tell each other when they save.
- `packages/core/src/groups.ts` (1522 lines) — one class holds create, join, sync, signing, handover and meetings.

**Recommendations**
1. Merge on write: re-read the stored document and `mergeDocs` it before writing, or tell other instances about writes.
2. Split `groups.ts` by responsibility when next touched; not urgent.

## Clean Code — 90/100 (confidence: high)
Strict TypeScript holds. The only `any` in source is `packages/core/src/schedule.ts:208`, inside an explicit lint-disable block typing a third-party event. The remaining `any` hits are in tests, where the project allows them. The six "dangerous call" hits from the scan are `RegExp.exec`, not command execution.

**Issues**
- `scripts/gen-icons.py:84,92,93` — lines of 101 characters (limit 99).
- `apps/web/src/views/PathImport.tsx:30,49`, `apps/web/src/platform/notifications.ts:106` — `console.warn` in app code; the project asks for a structured logger.
- `apps/web/src/views/SettingsView.tsx:168`, `apps/web/src/TourDialog.tsx:48` — `void setDeviceLocale(...)`: a failed write is an unhandled rejection and the screen shows the new language anyway.

## Documentation — 75/100 (confidence: low)
The standard doc set exists (README tree, STRUCTURE, HLD, LLD) and the generator reports it current. I did not read every docstring; `scripts/gen-icons.py:34,40,52` were flagged as input/output-only and not opened.

**Issues**
- `apps/web/public/privacy.html:297` — Hebrew says the phone number is "signed" where the English (line 136) says "sealed". The two languages disagree on whether it is confidential.
- `apps/web/public/privacy.html:101-102,116-117` and `packages/core/src/signing.ts:38-39` say private keys never leave the device; Android backup can copy them (see Security).
- `apps/web/src/services.ts:379` and `apps/web/src/deviceLanguage.ts:5-7` — comments describe a fallback that no device started after 914cb5a ever uses.

## Security — 72/100 (confidence: high)
No secrets, a strict CSP on the web host, Drive content validated before merge, signed and sealed group records, and an http(s)-only allowlist on every link. Nothing critical. The StepByLearn import is validated correctly.

**Issues**
- **Fixed.** `allowBackup` was `true` while the group signing and sealing keys sit in the WebView's IndexedDB. Backups are now off and both rule files exclude all app data from cloud backup and device transfer. Not tried on a device.
- **Changed, not solvable in full.** `packages/core/src/groups.ts` (`removeMember`): Drive can only revoke a named account or the link as a whole, and the app does not know members' accounts, so one member cannot be cut off. The confirmation now says they can still open the file until the owner closes the group to the accounts they add.
- **Fixed.** `.github/workflows/android.yml` now builds in a job with read-only permission and no secrets, and a second job that runs no project code signs and publishes. Not run on GitHub yet.
- **Fixed.** HLC stamps from Drive were only length-checked, so a non-numeric or far-future stamp pinned a record or the clock for good (reproduced). They are now format-checked on every document, and sync refuses a Drive document more than a day ahead.
- **Fixed.** Joining from a link without `&key=` now asks first and explains that the app cannot check the file is the owner's (`GroupsView.tsx`, with tests).
- **Fixed.** A `#done=` link now asks before it marks anything.
- `apps/web/index.html:3-10` — no CSP in the Android build. **Left open on purpose:** Capacitor injects an inline script that a policy can block, and a wrong policy would break the app. It needs trying on a device first.
- **Fixed.** A lone carriage return in calendar text is now escaped, with a test.
- **Fixed.** Drive downloads and both import buttons stop at 5 MB.

## Scalability — 80/100 (confidence: medium)
The script found no loop or memory problems, and the schedule engine counted correctly against a brute-force check over 500 days. The one real gap is unbounded downloads (above).

## Testing — 75/100 (confidence: medium)
829 tests pass (471 core, 358 web), mostly behavioural with in-memory fakes and few mocks. Coverage cannot be measured: `@vitest/coverage-v8` is not installed, so any percentage would be invented.

**Issues**
- No core test uses two `Repository` instances over one store, which is why the data-loss bug above went unnoticed.
- `packages/core/test/sync.test.ts` — no test makes a Drive call fail midway.
- No timezone or DST test for reminders; a 02:30 reminder on the spring-forward day moves to 03:30 in `Asia/Jerusalem` and nothing pins that.
- `playwright.config.ts:12` blocks the service worker, so the production caching and update path is never exercised.
- Fixed sleeps in web tests, e.g. `apps/web/test/App.test.tsx:29` (400 ms).

## Findings from the core and web reviews that are not in a domain above

| Where | Problem | Status |
|---|---|---|
| `packages/core/src/dedupe.ts:76` | "Merge duplicates" dropped a group's `ownerKey`, locking the owner out of their signed group | **Fixed** in 04270e4, with a test |
| `packages/core/src/repository.ts:69-70,376-382` and `packages/core/src/sync.ts:84-115` | A local document that fails to load is later overwritten locally and on Drive, breaking the "never overwrite an unreadable document" rule | **Fixed** |
| `apps/web/src/services.ts:332-339` | Losing the device id (stored in `localStorage`, apart from the data in IndexedDB) reverts the language to the English first-run seed | **Fixed** (the id is also kept with the data) |
| `apps/web/src/main.tsx:16` | An installed PWA never checks for a new service worker while it stays alive | **Fixed** |
| `apps/web/src/services.ts:377-385` | A new device pins its language before the first sync, ignoring the account's | **Fixed**: it pins after the first sync, with a test |
| `apps/web/src/platform/notifications.ts` (`WebNotifier.reconcile`) | Two overlapping calls each set timers and the first set leaked, so a reminder could show twice | **Fixed** |
| `apps/web/src/views/SettingsView.tsx`, `apps/web/src/TourDialog.tsx` | Settings writes were started with `void`, so a failed save passed unseen | **Fixed**: a failed save now shows a notice |
| `packages/core/src/groups.ts:322-327` | The group streak is always 0 for flexible tracks | **Fixed**, with a test |
| `packages/core/src/dedupe.ts:54` | Merging duplicates treats a weekday-limited reminder as identical to an every-day one | **Fixed**, with a test |

## Methodology
`run_audit.py` measured annotation ratios, line lengths, `any` counts, secret and dangerous-call patterns, file sizes and the test-to-source ratio. Four reviewers then read the code: core logic, web app and sync, security and privacy, test quality. They proved the data-loss bugs with throwaway tests and a headless-browser run; nothing was run on a real Android device or against real Google Drive. Scores are my judgement from those findings, not the script's numbers (script overall: 81.5). The Scalability and Documentation numbers rest on thin signal. I did not review `apps/hub` or `groups.ts` handover and sealing in depth, and did not run the Playwright e2e suite or the Android build.
