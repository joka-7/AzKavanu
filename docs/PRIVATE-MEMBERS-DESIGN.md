# Design: a group mode where only the organizer sees members' data

Status: **built** (see `docs/LLD.md`, "Owner-only groups"), with two differences from the proposal below: the file version is 9, because 8 was taken, and a sealed section is its own record kind `sealedMember` rather than optional fields on `member`. Written for study groups
and meetings together, because both keep per-member data in the same signed section
(`GroupMember` in `packages/core/src/model.ts`: `recent` for study days, `rsvp` and `votes` for
meetings).

## Why

Today a shared-progress group or a meeting shows every member's days and answers to every other
member. The wish: the organizer sees everything and members do not see each other. A study
group's "Schedule only" mode already shares nothing, so this would be a third mode between the
two, not a replacement. Whether "Shared progress" stays is to be decided once there are users.

## Requirements

- The organizer sees every member's name and data; a member sees only their own.
- No server of ours, no new Drive scope, no new third-party script (`CLAUDE.md` invariants).
- Drive content stays untrusted input: validated by Zod, signed per member, merged by per-record
  last-writer-wins (`crdt.ts`, `hlc.ts`). Two devices editing never lose a change.
- Older apps keep working on older groups and refuse the new files with "update needed"
  (`SchemaTooNewError`).
- Works offline like everything else; no extra step for members.

## What can and cannot be hidden

Hidden by the design below: the *content* of a member's section (name, study days, answers,
votes) from other members, and from anyone who gets the file by accident.

Not hidden, and stated plainly to users:

- **Who has access to the Drive file.** Google shows people with access to each other (the app
  lists them: `peopleWithAccess` in the group panel). With access by email (`access: 'accounts'`)
  members can see each other's accounts in Drive itself. Access by link (`access: 'link'`) lists
  no one, but anyone with the link can open the file. This design hides what members *wrote*, not
  that they were invited.
- **How many sections there are and when they last changed** (the key `member:<id>` and the
  record's `hlc` stay in the clear, because merge needs them).
- **Everything from the organizer.** The organizer is trusted by design, and so is whoever holds
  their key.

A stronger alternative, a separate file per member shared with the organizer only, would also
hide who is in the group. It needs a way for the organizer to learn each file's id without a
server, which today's invitation link (it carries the organizer's file id) cannot do. Not proposed
for now.

## Proposed design

```mermaid
sequenceDiagram
  participant O as Organizer app
  participant D as Drive file
  participant M as Member app
  O->>D: create group, meta {visibility: "owner-only", sealKey: O's ECDH public key} signed by O
  M->>D: join: read meta, verify O's signature on sealKey
  M->>M: seal(data, sealKey) with an ephemeral key, then sign the section
  M->>D: write member:<id> {sealed, pub, sig, hlc}
  O->>D: read all sections, check each signature, open each sealed blob
  M->>D: read: sees only its own section's contents; others are opaque
```

- **Sealing** (all Web Crypto, no new dependency): per write, a fresh ephemeral ECDH P-256 key,
  shared secret with the organizer's `sealKey`, HKDF-SHA-256 with the group id and member id as
  context, AES-256-GCM over the JSON of the member's data. The section stores the ephemeral public
  key, the nonce and the ciphertext. The member keeps their own plain copy locally (as `rsvp:` and
  `votes:` are kept today), so they can show it back.
- **A second key for the organizer.** Today's key is ECDSA, created non-extractable
  (`WebCryptoSigner`), so it cannot also derive secrets. The organizer gets a separate ECDH key
  pair kept the same way; its public half goes in the signed `meta` record as `sealKey`. Members
  accept a `sealKey` only from a `meta` record signed by the key the invitation named.
- **Signatures cover the sealed blob** (`recordMessage` signs everything but `sig`), so another
  member cannot swap or replay a section; the organizer opens only sections whose signature
  verifies.
- **Schema.** `PRIVATE_GROUP_SCHEMA_VERSION = 8`; `meta.visibility` (`'members' | 'owner-only'`);
  `meta.sealKey`; a member section carries `sealed` in place of `displayName`, `recent`, `rsvp`
  and `votes` (those fields become optional only for sections of an `owner-only` group, and the
  group-level `refine` in `parseGroupDoc` checks that). Plain groups and meetings keep versions 6
  and 7.
- **What each view shows.** Organizer: today's views, built from opened sections. Member: their own
  section plus a line saying only the organizer sees answers; no counts and no list of others. For
  a meeting poll this means members vote blind to the tally; only the organizer sees it, and
  chooses.
- **Handover to a new owner.** The new owner publishes their own `sealKey`; members' next sync
  re-seals to it. Until a member syncs, the new owner cannot read that member's data. Needs care in
  `handoverStep` (`groups.ts`).
- **No new scope, no server.** All of it is Drive file content.

## Threat model (STRIDE, short)

| Threat | Where | Mitigation | Residual |
| --- | --- | --- | --- |
| Spoofing: someone writes a section as another member | any member with write access | per-section signature, key pinned at join (exists) | none beyond today |
| Spoofing: a fake `sealKey` so the attacker reads everything | a member or an editor of the file | `sealKey` only in `meta` signed by the organizer's pinned key (`ownerKey` from the invitation) | a first-time joiner who got a tampered invitation link; same trust as today's `ownerKey` |
| Tampering: swapping or replaying sealed blobs | file editors | signature covers the blob; `hlc` ordering as today | replay of an *older valid* section of the same member (a rollback) is already possible today and shows old data |
| Repudiation | | not a goal | |
| Information disclosure: other members read data | members | AES-GCM to the organizer's key | metadata listed above; Drive's own access list |
| Information disclosure: later key compromise | whoever gets the organizer's key | none: no forward secrecy, Drive keeps file history | stated in the privacy page |
| Denial of service: garbage sections the organizer cannot open | file editors | the organizer ignores sections that fail signature or decryption and shows them as "unreadable"; they never block a sync | a member can only spoil their own section |
| Elevation: a member removes the privacy flag | file editors | `visibility` lives in the owner-signed `meta`; older apps refuse the file | none |
| Lost organizer key | organizer | none possible; same as today's `signingKeyMissing` | all sealed data is unreadable, and the UI must say so |

## Decisions needed from the owner

1. **Crypto composition.** The design uses standard primitives (ECDH, HKDF, AES-GCM from the
   platform), but putting them together is ours, and the project rules say not to roll your own
   crypto. Options: (a) accept this composition with an independent review before release;
   (b) add a vetted library for sealed boxes or HPKE. (b) is a new dependency, so it needs a go.
   Recommendation: (a), reviewed.
2. **Third mode or only this one.** Recommendation: add it as a third mode now, decide on removing
   "Shared progress" after there are users.
3. **Drive access wording.** Whether the create screen should steer to access by link for this
   mode so Drive lists no one, at the cost of anyone with the link being able to open the file.
4. **Meetings.** Should members at least see their own tally or "N people answered"? Proposed: no,
   only the organizer sees counts.

## Test plan

Core tests first (RED→GREEN), using the in-memory doubles in `memory.ts`:

- seal and open round trip; a wrong key, a tampered blob and a swapped section all fail;
- a member of an `owner-only` group never gets another member's plain data from `groups()`;
- the organizer sees every opened section; an unreadable one is reported and does not block;
- merge convergence with blind overwrites still holds (two stale writers);
- handover re-seals; older apps refuse version 8;
- the `visibility` flag cannot be cleared by a member.

Web tests: create flow with the new mode, member and organizer views in English and Hebrew
(right-to-left), the privacy page sentence in both languages.

## Rollout

1. Design review with the owner (this document), decisions above.
2. Core: key, sealing, schema, `GroupManager` changes behind the new mode, tests.
3. UI and strings (en, he, fr), privacy page, `LLD.md`.
4. Independent review (code and crypto), then a release.
