import { describe, expect, it } from 'vitest';
import {
  GroupFullError,
  GroupKeyMismatchError,
  GroupStaleError,
  GroupUpgradedError,
  NotAGroupFileError,
  GroupManager,
  MemoryGroupFiles,
  MemoryStore,
  Repository,
  SHARED_REVIEW_ORDER,
  SchemaTooNewError,
  TEXT_GROUP_SCHEMA_VERSION,
  WebCryptoSealer,
  WebCryptoSigner,
  formatHlc,
  parseGroupDoc,
  parseHlc,
  PRIVATE_GROUP_SCHEMA_VERSION,
  APPROVAL_GROUP_SCHEMA_VERSION,
  CALL_LINK_GROUP_SCHEMA_VERSION,
  REVIEWS_GROUP_SCHEMA_VERSION,
  recordMessage,
  addDays,
  planToEdit,
  replan,
  trackProgress,
  type SequentialSchedule,
  type TrackInput,
} from '../src';

const TODAY = '2026-11-12';
const daf: TrackInput = {
  title: 'Daf Yomi',
  color: '#27408b',
  schedule: { kind: 'fixedCycle', cycle: 'dafYomi' },
  link: { provider: 'builtin' },
  reminders: [],
  archived: false,
};

async function user(name: string, files: MemoryGroupFiles) {
  const store = new MemoryStore();
  const repo = new Repository(store, `dev_${name}`);
  await repo.load();
  await repo.setSetting('displayName', name);
  const groups = new GroupManager(repo, store, files, new WebCryptoSigner(store), () => TODAY, new WebCryptoSealer(store));
  await groups.load();
  return { repo, groups, store };
}

async function setup() {
  const files = new MemoryGroupFiles();
  const dana = await user('Dana', files);
  const track = await dana.repo.saveTrack(daf);
  await dana.repo.setDone(track.id, '2026-11-11', true);
  const groupId = await dana.groups.createGroup({ name: 'Morning Daf', displayName: 'Dana', trackId: track.id });
  const fileId = dana.repo.memberships()[groupId]!.driveFileId;
  return { files, dana, track, groupId, fileId };
}

describe('GroupManager', () => {
  it('stamps private data by this device\u2019s own clock when another member\u2019s clock is ahead, and still writes its section after theirs', async () => {
    const { files, dana, track, groupId, fileId } = await setup();
    const eli = await user('Eli', files);
    await eli.groups.joinGroup({ fileId, displayName: 'Eli', trackId: null });
    const ahead = Date.now() + 23 * 3_600_000;
    const realNow = Date.now;
    Date.now = () => ahead;
    try {
      const fast = await user('Noa', files);
      await fast.groups.joinGroup({ fileId, displayName: 'Noa', trackId: null });
    } finally {
      Date.now = realNow;
    }

    await dana.groups.sync();
    await dana.repo.setDone(track.id, TODAY, true);
    await dana.groups.sync();

    const mark = Object.values(dana.repo.getDoc('progress-2026').records).map((r) => parseHlc(r.hlc).ms);
    expect(Math.max(...mark)).toBeLessThan(ahead - 3_600_000);
    const file = parseGroupDoc(await files.download(fileId));
    const mine = file.records[`member:${dana.repo.memberships()[groupId]!.memberId}`]!;
    expect(parseHlc(mine.hlc).ms).toBeGreaterThanOrEqual(ahead);
    expect(mine).toMatchObject({ recent: { [TODAY]: true } });
  });

  it('writes after what it saw before a restart, even with its own clock behind', async () => {
    const { files, dana, track, groupId, fileId } = await setup();
    const realNow = Date.now;
    const ahead = realNow() + 3_600_000;
    Date.now = () => ahead;
    try {
      await dana.repo.setDone(track.id, TODAY, true);
      await dana.groups.sync();
    } finally {
      Date.now = realNow;
    }
    const again = new GroupManager(dana.repo, dana.store, files, new WebCryptoSigner(dana.store), () => TODAY, new WebCryptoSealer(dana.store));
    await again.load();

    await again.leaveGroup(groupId);

    const file = parseGroupDoc(await files.download(fileId));
    const mine = Object.values(file.records).find((r) => r.kind === 'member')!;
    expect(mine).toMatchObject({ left: true });
    expect(parseHlc(mine.hlc).ms).toBeGreaterThanOrEqual(ahead);
  });

  it('lets a second user join and both see each other', async () => {
    const { files, dana, fileId } = await setup();
    const eli = await user('Eli', files);

    const info = await eli.groups.peek(fileId);
    expect(info).toMatchObject({ name: 'Morning Daf', memberCount: 1 });

    await eli.groups.joinGroup({ fileId, displayName: 'Eli', trackId: null });
    const eliTrack = eli.repo.tracks()[0]!;
    expect(eliTrack.title).toBe('Daf Yomi');
    await eli.repo.setDone(eliTrack.id, TODAY, true);
    await eli.groups.sync();
    await dana.groups.sync();

    const view = dana.groups.groups()[0]!;
    expect(view.members.map((m) => [m.displayName, m.isMe])).toEqual([
      ['Dana', true],
      ['Eli', false],
    ]);
    const eliRow = view.members[1]!;
    expect(eliRow.lastDays.at(-1)).toEqual({ date: TODAY, done: true });
    expect(eliRow.doneLast30).toBe(1);
    expect(view.members[0]!.lastDays.at(-2)).toEqual({ date: '2026-11-11', done: true });
    expect(eli.groups.groups()[0]!.role).toBe('member');
  });

  it('does not write when nothing changed', async () => {
    const { files, dana, fileId } = await setup();
    await dana.groups.sync();
    const before = files.files.get(fileId)!.version;
    await dana.groups.sync();
    await dana.groups.sync();
    expect(files.files.get(fileId)!.version).toBe(before);
  });

  it('converges after a racing overwrite', async () => {
    const { files, dana, fileId } = await setup();
    const eli = await user('Eli', files);
    await eli.groups.joinGroup({ fileId, displayName: 'Eli', trackId: null });
    // Dana's stale copy (without Eli) overwrites the file.
    const stale = { schemaVersion: 1, records: Object.fromEntries(Object.entries(((await files.download(fileId)) as any).records).filter(([k]) => !k.includes(eli.repo.memberships()[Object.keys(eli.repo.memberships())[0]!]!.memberId))) };
    await files.update(fileId, stale);
    await eli.groups.sync();
    await dana.groups.sync();
    expect(dana.groups.groups()[0]!.members).toHaveLength(2);
  });

  it('removes a member who leaves', async () => {
    const { files, dana, fileId } = await setup();
    const eli = await user('Eli', files);
    const id = await eli.groups.joinGroup({ fileId, displayName: 'Eli', trackId: null });
    expect(await eli.groups.leaveGroup(id)).toEqual({ withdrawn: true });
    expect(eli.groups.groups()).toEqual([]);
    await dana.groups.sync();
    expect(dana.groups.groups()[0]!.members.map((m) => m.displayName)).toEqual(['Dana']);
    // Leaving does not delete the member's own track or progress.
    expect(eli.repo.tracks()).toHaveLength(1);
  });

  it('says when leaving could not withdraw the member\'s days from the file', async () => {
    const { files, fileId } = await setup();
    const eli = await user('Eli', files);
    const id = await eli.groups.joinGroup({ fileId, displayName: 'Eli', trackId: null });
    files.files.delete(fileId);
    expect(await eli.groups.leaveGroup(id)).toEqual({ withdrawn: false });
    // Left locally all the same.
    expect(eli.groups.groups()).toEqual([]);
  });

  it('rejects malformed group files and reports revoked access', async () => {
    const { files, dana, fileId } = await setup();
    const bad = await files.create('x', { schemaVersion: 1, records: { meta: { kind: 'meta', name: 'x' } } });
    await expect(dana.groups.peek(bad.id)).rejects.toThrow();
    const empty = await files.create('y', { schemaVersion: 1, records: {} });
    await expect(dana.groups.peek(empty.id)).rejects.toBeInstanceOf(NotAGroupFileError);
    files.files.delete(fileId);
    await dana.groups.sync();
    expect(dana.groups.groups()[0]!.error).toMatch(/revoked/);
    // The error itself, so the app can explain it in the reader's language.
    expect(dana.groups.groups()[0]!.failure).toBeInstanceOf(Error);
  });

  it('keeps showing groups from cache after a restart', async () => {
    const { files, dana } = await setup();
    const reopenedRepo = new Repository(dana.store, 'dev_Dana');
    await reopenedRepo.load();
    const reopened = new GroupManager(reopenedRepo, dana.store, files, new WebCryptoSigner(dana.store), () => TODAY);
    await reopened.load();
    expect(reopened.groups()[0]!.name).toBe('Morning Daf');
  });
});

describe('group options', () => {
  it('carries a description and refuses to exceed the chosen size', async () => {
    const files = new MemoryGroupFiles();
    const dana = await user('Dana', files);
    const track = await dana.repo.saveTrack({
      ...daf,
      title: 'Spanish conversation',
      schedule: { kind: 'freeform', startDate: '2026-11-01', recurrence: { type: 'flexible', times: 2, per: 'week' } },
      link: { provider: 'none' },
    });
    await dana.repo.setDone(track.id, TODAY, true);
    const id = await dana.groups.createGroup({ name: 'Spanish', displayName: 'Dana', trackId: track.id, description: 'Talk for half an hour', maxMembers: 2 });
    const fileId = dana.repo.memberships()[id]!.driveFileId;

    const eli = await user('Eli', files);
    expect(await eli.groups.peek(fileId)).toMatchObject({ description: 'Talk for half an hour', maxMembers: 2, memberCount: 1 });
    await eli.groups.joinGroup({ fileId, displayName: 'Eli', trackId: null });
    expect(eli.repo.tracks()[0]!.schedule).toMatchObject({ recurrence: { type: 'flexible', times: 2 } });

    await dana.groups.sync();
    await dana.groups.approveMember(id, eli.repo.memberships()[id]!.memberId);
    const noa = await user('Noa', files);
    await expect(noa.groups.joinGroup({ fileId, displayName: 'Noa', trackId: null })).rejects.toBeInstanceOf(GroupFullError);
    expect(noa.repo.tracks()).toEqual([]);

    // On a flexible track only completed days are marked; other days are neutral, not missed.
    await dana.groups.sync();
    const me = dana.groups.groups()[0]!.members[0]!;
    expect(me.lastDays.at(-1)).toEqual({ date: TODAY, done: true });
    expect(me.lastDays.at(-2)!.done).toBeNull();
    expect(me.streak).toBe(1);
  });
});

describe('groups that follow a text only newer apps know', () => {
  const tanakhPlan = {
    kind: 'sequential' as const, startDate: '2026-12-01', curriculum: 'tanakh' as const, unitLabel: '', startUnit: 1,
    unitsPerSession: 1, recurrence: { type: 'daily' as const }, advance: 'completion' as const,
  };

  it.each([
    ['a shared-progress group', 'progress' as const],
    ['a schedule-only group', 'schedule' as const],
  ])('writes %s at a version old apps refuse', async (_name, mode) => {
    const files = new MemoryGroupFiles();
    const dana = await user('Dana', files);
    const track = await dana.repo.saveTrack({ ...daf, schedule: tanakhPlan });
    const groupId = await dana.groups.createGroup({ name: 'Nach', displayName: 'Dana', trackId: track.id, mode });

    const written = files.files.get(dana.repo.memberships()[groupId]!.driveFileId)!.content as { schemaVersion: number };
    expect(written.schemaVersion).toBe(TEXT_GROUP_SCHEMA_VERSION);
  });

  it('raises a group made from another plan when the owner moves it to such a text', async () => {
    const files = new MemoryGroupFiles();
    const dana = await user('Dana', files);
    const track = await dana.repo.saveTrack(daf);
    const groupId = await dana.groups.createGroup({ name: 'Daf', displayName: 'Dana', trackId: track.id });
    await dana.repo.saveTrack({ ...daf, id: track.id, schedule: tanakhPlan });

    await dana.groups.updatePlan(groupId);

    const written = files.files.get(dana.repo.memberships()[groupId]!.driveFileId)!.content as { schemaVersion: number };
    expect(written.schemaVersion).toBe(TEXT_GROUP_SCHEMA_VERSION);
  });

  it('writes a group of the Talmud with reviews at a version of its own, also when the owner moves a group to it', async () => {
    const files = new MemoryGroupFiles();
    const dana = await user('Dana', files);
    const reviews = { kind: 'talmudReviews', startDate: '2026-12-31', order: SHARED_REVIEW_ORDER } as const;
    const track = await dana.repo.saveTrack({ ...daf, schedule: reviews });
    const moved = await dana.repo.saveTrack(daf);
    const made = await dana.groups.createGroup({ name: 'Reviews', displayName: 'Dana', trackId: track.id });
    const later = await dana.groups.createGroup({ name: 'Daf', displayName: 'Dana', trackId: moved.id });
    await dana.repo.saveTrack({ ...daf, id: moved.id, schedule: reviews });
    await dana.groups.updatePlan(later);

    const versions = [made, later].map((id) => (files.files.get(dana.repo.memberships()[id]!.driveFileId)!.content as { schemaVersion: number }).schemaVersion);
    expect(versions).toEqual([REVIEWS_GROUP_SCHEMA_VERSION, REVIEWS_GROUP_SCHEMA_VERSION]);
  });

  it('keeps a Talmud group at the old version', async () => {
    const { files, fileId } = await setup();
    expect((files.files.get(fileId)!.content as { schemaVersion: number }).schemaVersion).toBe(4);
  });
});

describe('schedule-only groups', () => {
  async function scheduleGroup(extra: Partial<Parameters<GroupManager['createGroup']>[0]> = {}) {
    const files = new MemoryGroupFiles();
    const dana = await user('Dana', files);
    const track = await dana.repo.saveTrack(daf);
    const groupId = await dana.groups.createGroup({ name: 'Morning Daf', displayName: 'Dana', trackId: track.id, mode: 'schedule', ...extra });
    const fileId = dana.repo.memberships()[groupId]!.driveFileId;
    return { files, dana, track, groupId, fileId };
  }

  it('writes only the plan, at a file version old apps refuse', async () => {
    const { files, fileId } = await scheduleGroup({ maxMembers: 5 });
    const doc = files.files.get(fileId)!.content as { schemaVersion: number; records: Record<string, { kind: string; mode?: string; maxMembers?: number }> };
    expect(doc.schemaVersion).toBe(2);
    expect(JSON.stringify(doc)).not.toContain('"sig"');
    expect(Object.keys(doc.records)).toEqual(['meta']);
    expect(doc.records.meta).toMatchObject({ mode: 'schedule' });
    expect(doc.records.meta!.maxMembers).toBeUndefined();
  });

  it('writes a shared-progress group at the signed version with its member section', async () => {
    const { files, fileId } = await setup();
    const doc = files.files.get(fileId)!.content as { schemaVersion: number; records: Record<string, { mode?: string }> };
    expect(doc.schemaVersion).toBe(4);
    expect(Object.keys(doc.records).sort()).toEqual([expect.stringMatching(/^member:/), 'meta'].sort());
    expect(doc.records.meta).toMatchObject({ mode: 'progress' });
  });

  it('lets anyone join without ever writing to the file, whatever the size', async () => {
    const { files, fileId } = await scheduleGroup({ maxMembers: 2 });
    const versionBefore = files.files.get(fileId)!.version;
    for (const name of ['Eli', 'Noa', 'Yoel']) {
      const member = await user(name, files);
      expect(await member.groups.peek(fileId)).toMatchObject({ mode: 'schedule', memberCount: 0 });
      // A schedule-only group has no use for a name, so joining must not overwrite the saved one.
      await member.groups.joinGroup({ fileId, displayName: '', trackId: null });
      expect(member.repo.setting('displayName', '')).toBe(name);
      await member.groups.sync();
      expect(member.repo.tracks().map((t) => t.title)).toEqual(['Daf Yomi']);
      expect(member.groups.groups()[0]).toMatchObject({ mode: 'schedule', members: [], role: 'member' });
    }
    expect(files.files.get(fileId)!.version).toBe(versionBefore);
  });

  it('does not touch the file when the owner syncs or a member leaves', async () => {
    const { files, dana, fileId, groupId } = await scheduleGroup();
    const eli = await user('Eli', files);
    await eli.groups.joinGroup({ fileId, displayName: 'Eli', trackId: null });
    const versionBefore = files.files.get(fileId)!.version;
    await dana.groups.sync();
    await eli.groups.leaveGroup(groupId);
    expect(files.files.get(fileId)!.version).toBe(versionBefore);
    expect(eli.groups.groups()).toEqual([]);
    expect(dana.groups.groups()[0]).toMatchObject({ mode: 'schedule', role: 'owner', members: [] });
  });

  it.each([
    { name: 'link access is view-only', access: { kind: 'link' as const }, link: 'reader', accounts: {}, recorded: 'link' },
    {
      name: 'listed accounts get view-only access',
      access: { kind: 'accounts' as const, emails: ['eli@example.com', 'noa@example.com'] },
      link: null,
      accounts: { 'eli@example.com': 'reader', 'noa@example.com': 'reader' },
      recorded: 'accounts',
    },
    { name: 'no access given shares with nobody yet', access: undefined, link: null, accounts: {}, recorded: undefined },
  ])('$name', async ({ access, link, accounts, recorded }) => {
    const { files, dana, fileId, groupId } = await scheduleGroup({ ...(access ? { access } : {}), inviteMessage: (id) => `Join: ${id}` });
    expect(files.access(fileId)).toEqual({ link, accounts });
    // The card needs to know which kind of group this is, to offer email invitations only where they matter.
    expect(dana.groups.groups().find((g) => g.id === groupId)?.access).toBe(recorded);
    expect((files.files.get(fileId)!.content as { records: { meta: { access?: string } } }).records.meta.access).toBe(recorded);
    if (access?.kind === 'accounts') expect(files.shares.map((s) => s.message)).toEqual([`Join: ${fileId}`, `Join: ${fileId}`]);
  });

  it.each([
    { name: 'link access lets anyone with the link edit', access: { kind: 'link' as const }, link: 'writer', accounts: {}, recorded: 'link' },
    {
      name: 'listed accounts can edit',
      access: { kind: 'accounts' as const, emails: ['eli@example.com'] },
      link: null,
      accounts: { 'eli@example.com': 'writer' },
      recorded: 'accounts',
    },
    { name: 'no access given shares with nobody yet', access: undefined, link: null, accounts: {}, recorded: undefined },
  ])('shared-progress group: $name', async ({ access, link, accounts, recorded }) => {
    const files = new MemoryGroupFiles();
    const dana = await user('Dana', files);
    const track = await dana.repo.saveTrack(daf);
    const groupId = await dana.groups.createGroup({
      name: 'Morning Daf',
      displayName: 'Dana',
      trackId: track.id,
      mode: 'progress',
      ...(access ? { access } : {}),
    });
    const fileId = dana.groups.groups().find((g) => g.id === groupId)!.driveFileId;
    expect(files.access(fileId)).toEqual({ link, accounts });
    expect(dana.groups.groups().find((g) => g.id === groupId)?.access).toBe(recorded);
  });
});

describe('group document versions', () => {
  const doc = (schemaVersion: number, meta: Record<string, unknown> = {}) => ({
    schemaVersion,
    records: {
      meta: {
        kind: 'meta',
        id: 'g_1',
        name: 'Group',
        track: { title: 'Daf', color: '#27408b', schedule: { kind: 'fixedCycle', cycle: 'dafYomi' }, link: { provider: 'builtin' } },
        hlc: formatHlc(1, 0, 'n'),
        ...meta,
      },
    },
  });

  it.each([
    { name: 'a version 1 file without a mode is a shared-progress group', raw: doc(1), mode: 'progress' },
    { name: 'a version 2 file keeps its schedule-only mode', raw: doc(2, { mode: 'schedule' }), mode: 'schedule' },
  ])('$name', ({ raw, mode }) => {
    expect(parseGroupDoc(raw).records.meta).toMatchObject({ mode });
  });

  it('refuses a file newer than this client understands', () => {
    expect(() => parseGroupDoc(doc(REVIEWS_GROUP_SCHEMA_VERSION + 1))).toThrow(SchemaTooNewError);
  });

  describe('owner-only groups', () => {
    const KEY = 'A'.repeat(87);
    const SIG = 'B'.repeat(86);
    const sealedBlob = { epk: 'a', iv: 'b', ct: 'c' };
    const sealedMember = { kind: 'sealedMember', sealed: sealedBlob, to: KEY, left: false, pub: KEY, sig: SIG, hlc: formatHlc(2, 0, 'n') };
    const plainMember = { kind: 'member', displayName: 'Dana', recent: {}, left: false, hlc: formatHlc(2, 0, 'n') };
    const priv = { visibility: 'owner-only', sealKey: KEY };
    const withMember = (version: number, metaPart: Record<string, unknown>, member: object) => {
      const base = doc(version, metaPart) as { records: Record<string, unknown> };
      return { ...base, records: { ...base.records, 'member:m_1': member } };
    };

    it.each([
      { name: 'a sealed section in an owner-only group', raw: withMember(PRIVATE_GROUP_SCHEMA_VERSION, priv, sealedMember), ok: true },
      { name: 'a plain section in a group that shows members to each other', raw: withMember(PRIVATE_GROUP_SCHEMA_VERSION, {}, plainMember), ok: true },
      { name: 'an owner-only group with no sealing key', raw: doc(PRIVATE_GROUP_SCHEMA_VERSION, { visibility: 'owner-only' }), ok: false },
      { name: 'a sealing key in a group that is not owner-only', raw: doc(PRIVATE_GROUP_SCHEMA_VERSION, { sealKey: KEY }), ok: false },
    ])('$name', ({ raw, ok }) => {
      if (ok) expect(() => parseGroupDoc(raw)).not.toThrow();
      else expect(() => parseGroupDoc(raw)).toThrow();
    });

    it('refuses an older version number that carries owner-only fields', () => {
      expect(() => parseGroupDoc(withMember(TEXT_GROUP_SCHEMA_VERSION, priv, sealedMember))).toThrow();
    });
  });
});

const GROUP_TRACK = { title: 'Daf Yomi', color: '#27408b', schedule: { kind: 'fixedCycle', cycle: 'dafYomi' }, link: { provider: 'builtin' } };

/** A shared-progress file as the app wrote it before entries were signed: version 1, no keys. */
async function legacyGroup() {
  const files = new MemoryGroupFiles();
  const dana = await user('Dana', files);
  const track = await dana.repo.saveTrack(daf);
  await dana.repo.setDone(track.id, '2026-11-11', true);
  const hlc = formatHlc(Date.now(), 0, 'dana');
  const memberId = 'm_dana';
  const file = await files.create('Kavanu group - Old', {
    schemaVersion: 1,
    records: {
      meta: { kind: 'meta', id: 'g_legacy', name: 'Old', track: GROUP_TRACK, mode: 'progress', hlc },
      [`member:${memberId}`]: { kind: 'member', displayName: 'Dana', recent: { '2026-11-11': true }, left: false, hlc },
    },
  });
  await dana.repo.saveMembership('g_legacy', { driveFileId: file.id, memberId, role: 'owner', trackId: track.id, left: false });
  await dana.groups.sync();
  return { files, dana, track, groupId: 'g_legacy', fileId: file.id };
}

describe('shared-progress groups made before entries were signed', () => {
  it('stay unsigned and keep working', async () => {
    const { files, dana, fileId } = await legacyGroup();
    const eli = await user('Eli', files);
    await eli.groups.joinGroup({ fileId, displayName: 'Eli', trackId: null });
    await dana.groups.sync();
    const content = (await files.download(fileId)) as any;
    expect(content.schemaVersion).toBe(1);
    expect(Object.values(content.records).some((r: any) => 'pub' in r || 'sig' in r)).toBe(false);
    expect(dana.groups.groups()[0]!.members.map((m) => m.displayName)).toEqual(['Dana', 'Eli']);
  });

  it('republishes a section that another member tampered with or erased in a file made before signing', async () => {
    const { files, dana, fileId, groupId } = await legacyGroup();
    const memberId = dana.repo.memberships()[groupId]!.memberId;
    const content = files.files.get(fileId)!.content as any;
    content.records[`member:${memberId}`].recent = {};
    const evil = formatHlc(Date.now() + 3_600_000, 0, 'evil');
    content.records[`member:${memberId}`].hlc = evil;
    await files.update(fileId, content);

    await dana.groups.sync();
    const healed = (await files.download(fileId)) as any;
    expect(healed.records[`member:${memberId}`].recent).toEqual({ '2026-11-11': true });
    // The repair must outrank the forged stamp, or other members would keep the forgery.
    expect(healed.records[`member:${memberId}`].hlc > evil).toBe(true);

    content.records[`member:${memberId}`].hlc = formatHlc(Date.now() + 10 * 86_400_000, 0, 'evil');
    await files.update(fileId, content);
    await dana.groups.sync();
    // A stamp too far ahead is left out, not trusted and not fatal: the section is put back.
    expect(dana.groups.groups()[0]!.error).toBeUndefined();
    expect(((await files.download(fileId)) as any).records[`member:${memberId}`].recent).toEqual({ '2026-11-11': true });

    // Wholesale wipe of members: restored from the cached copy.
    await files.update(fileId, { schemaVersion: 1, records: { meta: healed.records.meta } });
    await dana.groups.sync();
    expect(Object.keys(((await files.download(fileId)) as any).records)).toContain(`member:${memberId}`);
  });
});

describe('a group made before signing, whose file turns up signed', () => {
  async function withMember() {
    const g = await legacyGroup();
    const eli = await user('Eli', g.files);
    await eli.groups.joinGroup({ fileId: g.fileId, displayName: 'Eli', trackId: null });
    await g.dana.groups.sync();
    return { ...g, eli };
  }

  it('is not trusted when a member signs it: nobody follows the forger', async () => {
    const { files, dana, eli, groupId, fileId } = await withMember();
    const noa = await user('Noa', files);
    await noa.groups.joinGroup({ fileId, displayName: 'Noa', trackId: null });

    // Eli signs the group record under his own key, as if he had upgraded it.
    const content = (await files.download(fileId)) as any;
    const signer = new WebCryptoSigner(eli.store);
    const eliId = eli.repo.memberships()[groupId]!.memberId;
    const pub = await signer.publicKey(eliId);
    const meta = { ...content.records.meta, pub, hlc: formatHlc(Date.now() + 1000, 0, 'eli') };
    content.records.meta = { ...meta, sig: await signer.sign(eliId, recordMessage(groupId, 'meta', meta)) };
    content.schemaVersion = 4;
    await files.update(fileId, content);

    await noa.groups.sync();
    expect(noa.groups.groups()[0]!.failure).toBeInstanceOf(GroupUpgradedError);
    expect(noa.repo.memberships()[groupId]!.ownerKey).toBeUndefined();
    // The owner's app is not fooled either.
    await dana.groups.sync();
    expect(dana.repo.memberships()[groupId]!.role).toBe('owner');
  });

  it('is not trusted from a member on a device that has no copy of the group, the owner\'s included', async () => {
    const { files, dana, eli, groupId, fileId } = await withMember();
    const content = (await files.download(fileId)) as any;
    const signer = new WebCryptoSigner(eli.store);
    const eliId = eli.repo.memberships()[groupId]!.memberId;
    const pub = await signer.publicKey(eliId);
    const meta = { ...content.records.meta, pub, hlc: formatHlc(Date.now() + 1000, 0, 'eli') };
    content.records.meta = { ...meta, sig: await signer.sign(eliId, recordMessage(groupId, 'meta', meta)) };
    content.schemaVersion = 4;
    await files.update(fileId, content);

    // A second device of the owner: the same memberships, but no copy of the group yet.
    const store = new MemoryStore();
    const repo = new Repository(store, 'dev_Dana2');
    await repo.load();
    await repo.saveMembership(groupId, { ...dana.repo.memberships()[groupId]! });
    const second = new GroupManager(repo, store, files, new WebCryptoSigner(store), () => TODAY);
    await second.sync();
    expect(repo.memberships()[groupId]!.role).toBe('owner');
    expect(repo.memberships()[groupId]!.ownerKey).toBeUndefined();
  });

});

describe('signed shared-progress groups', () => {
  async function trio() {
    const { files, dana, groupId, fileId } = await setup();
    const eli = await user('Eli', files);
    await eli.groups.joinGroup({ fileId, displayName: 'Eli', trackId: null });
    await dana.groups.sync();
    const eliId = eli.repo.memberships()[groupId]!.memberId;
    const read = async () => (await files.download(fileId)) as any;
    const write = (content: unknown) => files.update(fileId, content);
    return { files, dana, eli, groupId, fileId, eliKey: `member:${eliId}`, eliId, read, write };
  }
  const eliRow = (g: { groups: GroupManager }) => g.groups.groups()[0]!.members.find((m) => m.displayName === 'Eli' || m.displayName === 'Evil');

  it('writes a version 4 file whose group record and owner section carry the owner key and a signature', async () => {
    const { files, dana, groupId, fileId } = await setup();
    const content = (await files.download(fileId)) as any;
    const ownerKey = `member:${dana.repo.memberships()[groupId]!.memberId}`;
    expect(content.schemaVersion).toBe(4);
    expect(content.records.meta.pub).toMatch(/^[A-Za-z0-9_-]{87}$/);
    expect(content.records.meta.sig).toMatch(/^[A-Za-z0-9_-]{86}$/);
    expect(content.records[ownerKey].pub).toBe(content.records.meta.pub);
    expect(content.records[ownerKey].sig).toMatch(/^[A-Za-z0-9_-]{86}$/);
  });

  it('gives each member their own key', async () => {
    const { read, eliKey } = await trio();
    const content = await read();
    const pubs = Object.entries(content.records).filter(([k]) => k.startsWith('member:')).map(([, r]: any) => r.pub);
    expect(new Set(pubs).size).toBe(2);
    expect(content.records[eliKey].sig).toBeTruthy();
  });

  it('ignores a section another member edited, and puts the real one back', async () => {
    const { dana, read, write, eliKey } = await trio();
    const content = await read();
    content.records[eliKey].recent['2026-11-10'] = true;
    await write(content);

    await dana.groups.sync();
    expect(eliRow(dana)!.doneLast30).toBe(0);
    expect((await read()).records[eliKey].recent).toEqual({});
  });

  it('does not show an edited section to someone who joins afterwards', async () => {
    const { files, fileId, read, write, eliKey } = await trio();
    const content = await read();
    content.records[eliKey].displayName = 'Evil';
    await write(content);
    const noa = await user('Noa', files);
    expect((await noa.groups.peek(fileId)).memberCount).toBe(1);
  });

  it('refuses a section re-signed under another key for a member already seen', async () => {
    const { dana, groupId, eliId, read, write, eliKey } = await trio();
    const attacker = new WebCryptoSigner(new MemoryStore());
    const content = await read();
    const forged = { ...content.records[eliKey], displayName: 'Evil', pub: await attacker.publicKey(eliId), hlc: formatHlc(Date.now() + 60_000, 0, 'evil') };
    forged.sig = await attacker.sign(eliId, recordMessage(groupId, eliKey, forged));
    content.records[eliKey] = forged;
    await write(content);

    await dana.groups.sync();
    expect(eliRow(dana)!.displayName).toBe('Eli');
    expect((await read()).records[eliKey].displayName).toBe('Eli');
  });

  it('puts back a section that was deleted from the file', async () => {
    const { dana, read, write, eliKey } = await trio();
    const content = await read();
    delete content.records[eliKey];
    await write(content);
    await dana.groups.sync();
    expect((await read()).records[eliKey]).toBeDefined();
  });

  it('ignores an edited group record and puts the real one back', async () => {
    const { dana, read, write } = await trio();
    const content = await read();
    content.records.meta.name = 'Hacked';
    await write(content);
    await dana.groups.sync();
    expect(dana.groups.groups()[0]!.name).toBe('Morning Daf');
    expect((await read()).records.meta.name).toBe('Morning Daf');
  });

  it('ignores a forged far-future stamp without failing the sync', async () => {
    const { dana, read, write, eliKey } = await trio();
    const content = await read();
    content.records[eliKey].hlc = formatHlc(Date.now() + 10 * 86_400_000, 0, 'evil');
    await write(content);
    await dana.groups.sync();
    expect(dana.groups.groups()[0]!.error).toBeUndefined();
    expect(eliRow(dana)).toBeDefined();
  });

  it('drops a member\'s own validly signed far-future section instead of failing the whole group', async () => {
    const { dana, eli, groupId, eliId, read, write, eliKey } = await trio();
    const content = await read();
    const future = { ...content.records[eliKey], displayName: 'Evil', hlc: formatHlc(Date.now() + 10 * 86_400_000, 0, 'evil') };
    future.sig = await new WebCryptoSigner(eli.store).sign(eliId, recordMessage(groupId, eliKey, future));
    content.records[eliKey] = future;
    await write(content);

    await dana.groups.sync();
    expect(dana.groups.groups()[0]!.error).toBeUndefined();
    expect(eliRow(dana)!.displayName).toBe('Eli');
    // Left in the file as it is, not overwritten with the old copy: that would start an upload war with Eli.
    expect((await read()).records[eliKey].displayName).toBe('Evil');
  });

  it('reports a missing key instead of overwriting the member\'s section', async () => {
    const { files, eli, groupId, fileId } = await trio();
    const laterDevice = await user('Eli', files);
    await laterDevice.repo.saveMembership(groupId, { ...eli.repo.memberships()[groupId]! });
    const before = files.files.get(fileId)!.version;
    await laterDevice.groups.sync();
    expect(laterDevice.groups.groups()[0]!.errorCode).toBe('signingKeyMissing');
    expect(files.files.get(fileId)!.version).toBe(before);
  });

  describe('rejoinGroup', () => {
    async function lostKey() {
      const t = await trio();
      const laterDevice = await user('Eli', t.files);
      await laterDevice.repo.saveMembership(t.groupId, { ...t.eli.repo.memberships()[t.groupId]! });
      await laterDevice.groups.sync();
      return { ...t, laterDevice };
    }

    it('starts a new section with this device\'s own key, so the error goes away', async () => {
      const { laterDevice, groupId, eli } = await lostKey();
      expect(laterDevice.groups.groups()[0]!.errorCode).toBe('signingKeyMissing');
      const oldMember = laterDevice.repo.memberships()[groupId]!.memberId;

      await laterDevice.groups.rejoinGroup(groupId, 'Eli');

      const now = laterDevice.repo.memberships()[groupId]!;
      expect(now.left).toBe(false);
      expect(now.memberId).not.toBe(oldMember);
      expect(laterDevice.groups.groups()[0]!.error).toBeUndefined();
      expect(eli.repo.memberships()[groupId]!.memberId).toBe(oldMember);
    });

    it('keeps the group, its file and the track the person was following', async () => {
      const { laterDevice, groupId, fileId } = await lostKey();
      const before = laterDevice.repo.memberships()[groupId]!;

      await laterDevice.groups.rejoinGroup(groupId, 'Eli');

      const now = laterDevice.repo.memberships()[groupId]!;
      expect(now.driveFileId).toBe(fileId);
      expect(now.trackId).toBe(before.trackId);
      expect(now.ownerKey).toBe(before.ownerKey);
    });

    it('refuses for the owner, whose leaving would take the group away from everyone', async () => {
      const { dana, groupId } = await trio();
      await expect(dana.groups.rejoinGroup(groupId, 'Dana')).rejects.toThrow('owner');
    });
  });

  describe('against a file made to look unsigned or replaced', () => {
    async function downgraded() {
      const t = await trio();
      const content = await t.read();
      delete content.records.meta.pub;
      delete content.records.meta.sig;
      content.schemaVersion = 1;
      await t.write(content);
      return { ...t, ownerKey: ((await t.files.download(t.fileId)) as any).records.meta.pub as undefined };
    }

    it('pins the owner key in the membership of the owner and of each joiner', async () => {
      const { dana, eli, groupId, fileId, files } = await trio();
      const metaKey = ((await files.download(fileId)) as any).records.meta.pub as string;
      expect(dana.repo.memberships()[groupId]!.ownerKey).toBe(metaKey);
      expect(eli.repo.memberships()[groupId]!.ownerKey).toBe(metaKey);
    });

    it('refuses a joiner a file whose group record lacks the key from the invitation', async () => {
      const { files, fileId, read, write } = await trio();
      const ownerKey = (await read()).records.meta.pub as string;
      const content = await read();
      delete content.records.meta.pub;
      delete content.records.meta.sig;
      content.schemaVersion = 1;
      await write(content);
      const noa = await user('Noa', files);
      await expect(noa.groups.peek(fileId, ownerKey)).rejects.toBeInstanceOf(GroupKeyMismatchError);
    });

    it('refuses an invitation key that is not the one the file names', async () => {
      const { files, fileId } = await trio();
      const other = await new WebCryptoSigner(new MemoryStore()).publicKey('x');
      await expect((await user('Noa', files)).groups.peek(fileId, other)).rejects.toBeInstanceOf(GroupKeyMismatchError);
    });

    it('treats a version 3 file without a key as signed, so it fails instead of passing as unsigned', async () => {
      const { files, fileId, read, write } = await trio();
      const content = await read();
      delete content.records.meta.pub;
      delete content.records.meta.sig;
      await write(content);
      await expect((await user('Noa', files)).groups.peek(fileId)).rejects.toThrow(/signature check/);
    });

    it('does not let a second device of a member accept a downgraded file', async () => {
      const { files, eli, groupId, fileId } = await downgraded();
      const laterDevice = await user('Eli', files);
      await laterDevice.repo.saveMembership(groupId, { ...eli.repo.memberships()[groupId]! });
      const before = files.files.get(fileId)!.version;
      await laterDevice.groups.sync();
      expect(laterDevice.groups.groups()).toEqual([]);
      expect(files.files.get(fileId)!.version).toBe(before);
    });

    it('will not move a member to a different file unless they confirm', async () => {
      const { files, eli, groupId, fileId, read } = await trio();
      const copy = await files.create('copy', await read());
      await expect(eli.groups.joinGroup({ fileId: copy.id, displayName: 'Eli', trackId: null })).rejects.toThrow(/different file/);
      expect(eli.repo.memberships()[groupId]!.driveFileId).toBe(fileId);

      await eli.groups.joinGroup({ fileId: copy.id, displayName: 'Eli', trackId: null, switchFile: true });
      expect(eli.repo.memberships()[groupId]!.driveFileId).toBe(copy.id);
    });
  });

  it('lets a member who left join again with a fresh section', async () => {
    const { files, dana, eli, groupId, fileId } = await trio();
    const first = eli.repo.memberships()[groupId]!.memberId;
    await eli.groups.leaveGroup(groupId);
    await eli.groups.joinGroup({ fileId, displayName: 'Eli', trackId: null });
    expect(eli.repo.memberships()[groupId]!.memberId).not.toBe(first);
    await dana.groups.sync();
    expect(dana.groups.groups()[0]!.members.map((m) => m.displayName)).toEqual(['Dana', 'Eli']);
    expect(files.files.get(fileId)).toBeDefined();
  });
});

describe('restoring a group file from the owner copy', () => {
  it('rewrites a wrecked file', async () => {
    const { files, dana, fileId, groupId } = await setup();
    const eli = await user('Eli', files);
    await eli.groups.joinGroup({ fileId, displayName: 'Eli', trackId: null });
    await dana.groups.sync();
    await files.update(fileId, { schemaVersion: 3, records: { meta: 'junk' } });
    await dana.groups.sync();
    expect(dana.groups.groups()[0]!.error).toBeDefined();

    expect(await dana.groups.restoreGroup(groupId, 'overwrite')).toEqual({ driveFileId: fileId });
    const content = (await files.download(fileId)) as any;
    expect(Object.keys(content.records).sort()).toHaveLength(3);
    await dana.groups.sync();
    expect(dana.groups.groups()[0]!.error).toBeUndefined();
  });

  it('creates a new file, in the same group, when the old one is gone', async () => {
    const files = new MemoryGroupFiles();
    const dana = await user('Dana', files);
    const track = await dana.repo.saveTrack(daf);
    const groupId = await dana.groups.createGroup({ name: 'Morning Daf', displayName: 'Dana', trackId: track.id, access: { kind: 'link' } });
    const oldId = dana.repo.memberships()[groupId]!.driveFileId;
    files.files.delete(oldId);

    const { driveFileId } = await dana.groups.restoreGroup(groupId, 'recreate');
    expect(driveFileId).not.toBe(oldId);
    expect(dana.repo.memberships()[groupId]!.driveFileId).toBe(driveFileId);
    expect(((await files.download(driveFileId)) as any).records.meta.id).toBe(groupId);
    expect(files.access(driveFileId).link).toBe('writer');
  });

  it('does not overwrite when the file cannot be reached', async () => {
    const files = new MemoryGroupFiles();
    const dana = await user('Dana', files);
    const track = await dana.repo.saveTrack(daf);
    const groupId = await dana.groups.createGroup({ name: 'Morning Daf', displayName: 'Dana', trackId: track.id });
    files.files.delete(dana.repo.memberships()[groupId]!.driveFileId);
    await expect(dana.groups.restoreGroup(groupId, 'overwrite')).rejects.toThrow(/not found/);
    expect(files.files.size).toBe(0);
  });

  it('is for the owner only', async () => {
    const { files, fileId, groupId } = await setup();
    const eli = await user('Eli', files);
    await eli.groups.joinGroup({ fileId, displayName: 'Eli', trackId: null });
    await expect(eli.groups.restoreGroup(groupId, 'overwrite')).rejects.toThrow(/owner/);
  });
});

describe('member approval in groups with a size limit', () => {
  async function limited(maxMembers = 3) {
    const files = new MemoryGroupFiles();
    const dana = await user('Dana', files);
    const track = await dana.repo.saveTrack(daf);
    const groupId = await dana.groups.createGroup({ name: 'Small', displayName: 'Dana', trackId: track.id, maxMembers });
    const fileId = dana.repo.memberships()[groupId]!.driveFileId;
    const join = async (name: string) => {
      const u = await user(name, files);
      await u.groups.joinGroup({ fileId, displayName: name, trackId: null });
      return { ...u, memberId: u.repo.memberships()[groupId]!.memberId };
    };
    return { files, dana, groupId, fileId, join };
  }
  const names = (u: { groups: GroupManager }) => u.groups.groups()[0]!.members.map((m) => m.displayName);

  it('shows a new member to others, and counts them, only once the owner approves', async () => {
    const { dana, groupId, join } = await limited();
    const eli = await join('Eli');
    await dana.groups.sync();
    expect(names(dana)).toEqual(['Dana']);
    expect(dana.groups.groups()[0]!.pending).toEqual([{ memberId: eli.memberId, displayName: 'Eli' }]);
    expect(eli.groups.groups()[0]!.awaitingApproval).toBe(true);

    await dana.groups.approveMember(groupId, eli.memberId);
    await eli.groups.sync();
    expect(names(dana)).toEqual(['Dana', 'Eli']);
    expect(dana.groups.groups()[0]!.pending).toEqual([]);
    expect(eli.groups.groups()[0]!.awaitingApproval).toBe(false);
    expect(names(eli)).toEqual(['Eli', 'Dana']);
  });

  describe('owner approval without a size limit', () => {
    async function approving(kind: 'group' | 'meeting' = 'group') {
      const files = new MemoryGroupFiles();
      const dana = await user('Dana', files);
      const track = await dana.repo.saveTrack(daf);
      const groupId =
        kind === 'group'
          ? await dana.groups.createGroup({ name: 'Closed', displayName: 'Dana', trackId: track.id, approval: true })
          : await dana.groups.createMeeting({ name: 'Evening', displayName: 'Dana', startsAt: '2026-11-20T19:30', timeZone: 'Asia/Jerusalem', durationMinutes: 60, approval: true });
      const fileId = dana.repo.memberships()[groupId]!.driveFileId;
      return { files, dana, groupId, fileId };
    }

    it.each(['group', 'meeting'] as const)('keeps a new member of a %s waiting, with the number they gave, until the owner approves', async (kind) => {
      const { files, dana, groupId, fileId } = await approving(kind);
      const eli = await user('Eli', files);
      expect((await eli.groups.peek(fileId)).approval).toBe(true);
      await eli.groups.joinGroup({ fileId, displayName: 'Eli', trackId: null, contact: '050-123-4567' });
      const eliId = eli.repo.memberships()[groupId]!.memberId;

      await dana.groups.sync();
      expect(dana.groups.groups()[0]!.members.map((m) => m.displayName)).toEqual(['Dana']);
      expect(dana.groups.groups()[0]!.pending).toEqual([{ memberId: eliId, displayName: 'Eli', contact: '050-123-4567' }]);
      expect(eli.groups.groups()[0]!.awaitingApproval).toBe(true);

      await dana.groups.approveMember(groupId, eliId);
      await eli.groups.sync();
      expect(dana.groups.groups()[0]!.members.map((m) => m.displayName)).toEqual(['Dana', 'Eli']);
      expect(eli.groups.groups()[0]!.awaitingApproval).toBe(false);
    });

    it('shows the owner of a private group the number a waiting member gave, though the file holds it sealed', async () => {
      const files = new MemoryGroupFiles();
      const dana = await user('Dana', files);
      const track = await dana.repo.saveTrack(daf);
      const groupId = await dana.groups.createGroup({ name: 'Closed', displayName: 'Dana', trackId: track.id, approval: true, visibility: 'owner-only' });
      const fileId = dana.repo.memberships()[groupId]!.driveFileId;
      const eli = await user('Eli', files);
      await eli.groups.joinGroup({ fileId, displayName: 'Eli', trackId: null, ownerKey: dana.repo.memberships()[groupId]!.ownerKey!, contact: '+972501234567' });

      await dana.groups.sync();

      expect(dana.groups.groups()[0]!.pending).toEqual([{ memberId: eli.repo.memberships()[groupId]!.memberId, displayName: 'Eli', contact: '+972501234567' }]);
      expect(JSON.stringify(await files.download(fileId))).not.toContain('+972501234567');
    });

    it('takes the number, answer and votes out of the file when the member leaves, keeping only the name', async () => {
      const files = new MemoryGroupFiles();
      const dana = await user('Dana', files);
      const groupId = await dana.groups.createMeeting({ name: 'Evening', displayName: 'Dana', startsAt: '2026-11-20T19:30', options: ['2026-11-20T19:30', '2026-11-21T19:30'], timeZone: 'Asia/Jerusalem', durationMinutes: 60, approval: true });
      const { driveFileId: fileId, ownerKey } = dana.repo.memberships()[groupId]!;
      const eli = await user('Eli', files);
      await eli.groups.joinGroup({ fileId, displayName: 'Eli', trackId: null, ownerKey: ownerKey!, contact: '050-123-4567' });
      await eli.groups.setRsvp(groupId, 'yes');
      await eli.groups.setVote(groupId, 'o1', 'yes');
      const key = `member:${eli.repo.memberships()[groupId]!.memberId}`;
      expect(parseGroupDoc(await files.download(fileId)).records[key]).toMatchObject({ contact: '050-123-4567', rsvp: 'yes', votes: { o1: 'yes' } });

      expect(await eli.groups.leaveGroup(groupId)).toEqual({ withdrawn: true });

      const { hlc: _hlc, pub: _pub, sig: _sig, ...kept } = parseGroupDoc(await files.download(fileId)).records[key]!;
      expect(kept).toEqual({ kind: 'member', displayName: 'Eli', recent: {}, left: true });
      await dana.groups.sync();
      expect(dana.groups.groups()[0]!.pending).toEqual([]);
    });

    it('does not publish a number to a group that does not approve its members', async () => {
      const { files, dana, fileId } = await setup();
      const eli = await user('Eli', files);
      await eli.groups.joinGroup({ fileId, displayName: 'Eli', trackId: null, contact: '050-123-4567' });
      await dana.groups.sync();
      expect(JSON.stringify(await files.download(fileId))).not.toContain('050-123-4567');
    });

    it('is written at a version older apps refuse, and is not approving by default', async () => {
      const { files, fileId } = await approving();
      const parsed = parseGroupDoc(await files.download(fileId));
      expect(parsed.schemaVersion).toBe(APPROVAL_GROUP_SCHEMA_VERSION);
      expect(() => parseGroupDoc({ ...parsed, schemaVersion: REVIEWS_GROUP_SCHEMA_VERSION + 1 })).toThrow(SchemaTooNewError);

      const open = await setup();
      expect((await open.dana.groups.peek(open.fileId)).approval).toBe(false);
    });

    it('refuses a file that holds a number or an approval list below the version that allows them', async () => {
      const { files, fileId } = await approving();
      const parsed = parseGroupDoc(await files.download(fileId));
      expect(() => parseGroupDoc({ ...parsed, schemaVersion: PRIVATE_GROUP_SCHEMA_VERSION })).toThrow();
    });
  });

  it('cannot be filled with made-up members', async () => {
    const { dana, files, fileId, join } = await limited(2);
    await join('Fake 1');
    await join('Fake 2');
    await dana.groups.sync();
    // Pending members do not count, so a real person can still join and be approved.
    const noa = await user('Noa', files);
    expect((await noa.groups.peek(fileId)).memberCount).toBe(1);
    await noa.groups.joinGroup({ fileId, displayName: 'Noa', trackId: null });
  });

  it('refuses to approve past the limit, and only the owner may approve', async () => {
    const { dana, groupId, join } = await limited(2);
    const eli = await join('Eli');
    const noa = await join('Noa');
    await dana.groups.sync();
    await dana.groups.approveMember(groupId, eli.memberId);
    await expect(dana.groups.approveMember(groupId, noa.memberId)).rejects.toBeInstanceOf(GroupFullError);
    await expect(eli.groups.approveMember(groupId, noa.memberId)).rejects.toThrow(/owner/);
  });

  it('approves the members of an older limited group automatically on the owner\'s next sync', async () => {
    const { dana, files, groupId, fileId, join } = await limited();
    const eli = await join('Eli');
    // As written by an app from before approvals: no list of approved members.
    const content = (await files.download(fileId)) as any;
    const { admitted: _admitted, sig: _sig, ...meta } = content.records.meta;
    const ownerId = dana.repo.memberships()[groupId]!.memberId;
    const old = { ...meta, hlc: formatHlc(Date.now(), 1, 'old') };
    content.records.meta = { ...old, sig: await new WebCryptoSigner(dana.store).sign(ownerId, recordMessage(groupId, 'meta', old)) };
    content.schemaVersion = 3;
    await files.update(fileId, content);

    await dana.groups.sync();
    expect(names(dana)).toEqual(['Dana', 'Eli']);
    expect(((await files.download(fileId)) as any).schemaVersion).toBe(4);
    await eli.groups.sync();
    expect(eli.groups.groups()[0]!.awaitingApproval).toBe(false);
  });

  it('keeps the file readable when an older limited group holds more sections than its limit', async () => {
    const { dana, files, groupId, fileId } = await limited(2);
    const content = (await files.download(fileId)) as any;
    for (let i = 0; i < 120; i++) {
      const key = `member:m_fake${i}`;
      const signer = new WebCryptoSigner(new MemoryStore());
      const section = { kind: 'member', displayName: `Fake ${i}`, recent: {}, left: false, pub: await signer.publicKey('k'), hlc: formatHlc(Date.now(), 0, 'f') };
      content.records[key] = { ...section, sig: await signer.sign('k', recordMessage(groupId, key, section as any)) };
    }
    const { admitted: _admitted, sig: _sig, ...meta } = content.records.meta;
    const ownerId = dana.repo.memberships()[groupId]!.memberId;
    const old = { ...meta, hlc: formatHlc(Date.now(), 1, 'old') };
    content.records.meta = { ...old, sig: await new WebCryptoSigner(dana.store).sign(ownerId, recordMessage(groupId, 'meta', old)) };
    content.schemaVersion = 3;
    await files.update(fileId, content);

    await dana.groups.sync();
    expect(() => parseGroupDoc((files.files.get(fileId)!.content))).not.toThrow();
    expect(dana.groups.groups()[0]!.error).toBeUndefined();
  });

  it('leaves groups without a limit open, as before', async () => {
    const { files, dana, fileId } = await setup();
    const eli = await user('Eli', files);
    await eli.groups.joinGroup({ fileId, displayName: 'Eli', trackId: null });
    await dana.groups.sync();
    expect(names(dana)).toEqual(['Dana', 'Eli']);
    expect(dana.groups.groups()[0]!.pending).toEqual([]);
  });
});

describe('handing over ownership', () => {
  async function group() {
    const { files, dana, groupId, fileId } = await setup();
    const join = async (name: string) => {
      const u = await user(name, files);
      await u.groups.joinGroup({ fileId, displayName: name, trackId: null });
      return { ...u, memberId: u.repo.memberships()[groupId]!.memberId };
    };
    const eli = await join('Eli');
    const noa = await join('Noa');
    await dana.groups.sync();
    return { files, dana, eli, noa, groupId, fileId, join };
  }
  type Member = { groups: GroupManager; repo: Repository };
  /** Offer, accept, and let both devices finish the handover. */
  async function handOver(groupId: string, from: Member, to: Member & { memberId: string }) {
    await from.groups.offerOwnership(groupId, to.memberId);
    await to.groups.sync();
    await to.groups.acceptOwnership(groupId);
    await from.groups.sync(); // the owner's app signs the handover once it sees the acceptance
    await to.groups.sync(); // the new owner's app takes over
  }

  it('makes the chosen member the owner once they accept and the owner\'s app has signed it', async () => {
    const { dana, eli, noa, groupId } = await group();
    await dana.groups.offerOwnership(groupId, eli.memberId);
    await eli.groups.sync();
    expect(eli.groups.groups()[0]!.successor).toMatchObject({ memberId: eli.memberId, isMe: true, accepted: false });
    await eli.groups.acceptOwnership(groupId);
    expect(eli.groups.groups()[0]!.successor).toMatchObject({ accepted: true });
    expect(eli.repo.memberships()[groupId]!.role).toBe('member'); // not until the owner's app signs

    await dana.groups.sync();
    await eli.groups.sync();
    await noa.groups.sync();
    await dana.groups.sync(); // the old owner follows on its next sync
    const newKey = eli.repo.memberships()[groupId]!.ownerKey;
    for (const u of [dana, noa]) expect(u.repo.memberships()[groupId]!.ownerKey).toBe(newKey);
    expect(eli.repo.memberships()[groupId]!.role).toBe('owner');
    expect(dana.repo.memberships()[groupId]!.role).toBe('member');
    expect(eli.groups.groups()[0]!.successor).toBeUndefined();

    // The new owner's changes to the group record are accepted by the others.
    await eli.groups.restoreGroup(groupId, 'overwrite');
    await noa.groups.sync();
    expect(noa.groups.groups()[0]!.error).toBeUndefined();
  });

  it('is followed through two handovers by a member who was offline, and by an invitation naming the first owner', async () => {
    const { files, dana, eli, noa, groupId, fileId } = await group();
    const firstKey = dana.repo.memberships()[groupId]!.ownerKey!;
    await handOver(groupId, dana, eli);
    await dana.groups.sync();
    const sam = await user('Sam', files);
    await sam.groups.joinGroup({ fileId, displayName: 'Sam', trackId: null });
    await eli.groups.sync();
    await handOver(groupId, eli, { ...sam, memberId: sam.repo.memberships()[groupId]!.memberId });

    const samKey = sam.repo.memberships()[groupId]!.ownerKey;
    await noa.groups.sync(); // Noa saw none of it
    expect(noa.repo.memberships()[groupId]!.ownerKey).toBe(samKey);
    expect(noa.groups.groups()[0]!.error).toBeUndefined();
    const late = await user('Late', files);
    expect((await late.groups.peek(fileId, firstKey)).ownerKey).toBe(samKey);
  });

  it('cannot be claimed without the owner signing it: not by forging a record, nor with a withdrawn offer', async () => {
    const { files, dana, eli, noa, groupId, fileId } = await group();
    await expect(eli.groups.offerOwnership(groupId, noa.memberId)).rejects.toThrow(/owner/);
    await expect(noa.groups.acceptOwnership(groupId)).rejects.toThrow(/offered/);

    // An offer, then a withdrawal before Eli accepts: accepting afterwards does nothing.
    await dana.groups.offerOwnership(groupId, eli.memberId);
    await eli.groups.sync();
    await dana.groups.withdrawOwnershipOffer(groupId);
    await eli.groups.sync();
    await expect(eli.groups.acceptOwnership(groupId)).rejects.toThrow(/offered/);

    // Eli writes a group record under his own key with a made-up chain of owners.
    const content = (await files.download(fileId)) as any;
    const signer = new WebCryptoSigner(eli.store);
    const pub = await signer.publicKey(eli.memberId);
    const { sig: _sig, ...meta } = content.records.meta;
    const forged = { ...meta, name: 'Mine now', pub, chain: [{ pub: meta.pub }, { pub, sig: await signer.sign(eli.memberId, 'anything') }], hlc: formatHlc(Date.now() + 1000, 0, 'evil') };
    content.records.meta = { ...forged, sig: await signer.sign(eli.memberId, recordMessage(groupId, 'meta', forged)) };
    await files.update(fileId, content);
    // A newcomer with the owner's invitation is not fooled.
    const late = await user('Late', files);
    await expect(late.groups.peek(fileId, dana.repo.memberships()[groupId]!.ownerKey)).rejects.toThrow();
    for (const u of [dana, noa]) {
      await u.groups.sync();
      expect(u.groups.groups()[0]!.name).toBe('Morning Daf');
      expect(u.repo.memberships()[groupId]!.ownerKey).not.toBe(pub);
    }
  });

  it('cannot be withdrawn once the member accepted and the owner\'s app signed it', async () => {
    const { dana, eli, groupId } = await group();
    await dana.groups.offerOwnership(groupId, eli.memberId);
    await eli.groups.sync();
    await eli.groups.acceptOwnership(groupId);
    await expect(dana.groups.withdrawOwnershipOffer(groupId)).rejects.toThrow(/accepted/);
  });

  it('does not let an old acceptance answer a new offer', async () => {
    const { files, dana, eli, groupId, fileId } = await group();
    // Eli's section still says takeOver from an offer that is gone.
    const content = (await files.download(fileId)) as any;
    const key = `member:${eli.memberId}`;
    const { sig: _sig, ...section } = content.records[key];
    const stale = { ...section, takeOver: formatHlc(Date.now() - 60_000, 0, 'old-offer'), hlc: formatHlc(Date.now(), 5, 'eli') };
    content.records[key] = { ...stale, sig: await new WebCryptoSigner(eli.store).sign(eli.memberId, recordMessage(groupId, key, stale)) };
    await files.update(fileId, content);

    await dana.groups.offerOwnership(groupId, eli.memberId);
    await dana.groups.sync();
    expect(dana.groups.groups()[0]!.successor).toMatchObject({ accepted: false });
    expect((await files.download(fileId) as any).records.meta.successor.link).toBeUndefined();
  });

  it('stops acting as owner as soon as a sync shows the group changed hands', async () => {
    const { dana, eli, noa, groupId } = await group();
    await dana.groups.offerOwnership(groupId, eli.memberId);
    await eli.groups.sync();
    await eli.groups.acceptOwnership(groupId);
    await dana.groups.sync();
    await eli.groups.sync(); // Eli owns the group; Dana's app has not seen it yet
    await expect(dana.groups.approveMember(groupId, noa.memberId)).rejects.toThrow(/owner/);
    await noa.groups.sync();
    expect(noa.groups.groups()[0]!.error).toBeUndefined();
  });

  it('lets a member who left before a handover join again', async () => {
    const { dana, eli, noa, groupId, fileId } = await group();
    await noa.groups.leaveGroup(groupId);
    await handOver(groupId, dana, eli);
    await noa.groups.joinGroup({ fileId, displayName: 'Noa', trackId: null });
    expect(noa.repo.memberships()[groupId]!.ownerKey).toBe(eli.repo.memberships()[groupId]!.ownerKey);
  });
});

describe('updating the group\'s plan', () => {
  const book: TrackInput = {
    title: 'Book',
    color: '#27408b',
    schedule: { kind: 'sequential', curriculum: 'custom', advance: 'calendar', startDate: '2026-11-01', unitLabel: 'Chapter', startUnit: 1, unitsPerSession: 1, recurrence: { type: 'weekly', daysOfWeek: [0, 2] } },
    link: { provider: 'none' },
    reminders: [],
    archived: false,
  };
  const twiceAWeek = { type: 'weekly', daysOfWeek: [0, 2] } as const;
  const threeTimes = { type: 'weekly', daysOfWeek: [0, 2, 4] } as const;

  async function groupOf(mode: 'progress' | 'schedule') {
    const files = new MemoryGroupFiles();
    const dana = await user('Dana', files);
    const track = await dana.repo.saveTrack(book);
    const groupId = await dana.groups.createGroup({ name: 'Readers', displayName: 'Dana', trackId: track.id, mode, ...(mode === 'schedule' ? { access: { kind: 'link' as const } } : {}) });
    const fileId = dana.repo.memberships()[groupId]!.driveFileId;
    const eli = await user('Eli', files);
    await eli.groups.joinGroup({ fileId, displayName: 'Eli', trackId: null });
    await dana.groups.sync();
    const changeOwnersTrack = async (recurrence: typeof threeTimes | typeof twiceAWeek, advance: 'calendar' | 'completion' = 'calendar') =>
      dana.repo.saveTrack({ ...dana.repo.track(track.id)!, schedule: { ...(dana.repo.track(track.id)!.schedule as any), recurrence, advance } });
    const eliTrack = () => eli.repo.track(eli.repo.memberships()[groupId]!.trackId!)!;
    return { files, dana, eli, groupId, changeOwnersTrack, eliTrack };
  }

  it.each(['progress', 'schedule'] as const)('lets the owner of a %s group publish a changed track, and members apply it to theirs', async (mode) => {
    const { dana, eli, groupId, changeOwnersTrack, eliTrack } = await groupOf(mode);
    await eli.repo.saveTrack({ ...eliTrack(), title: 'My reading', schedule: { ...(eliTrack().schedule as any), advance: 'completion' } });
    await changeOwnersTrack(threeTimes);
    expect(dana.groups.groups()[0]!.planDiffers).toBe(true);

    await dana.groups.updatePlan(groupId);
    expect(dana.groups.groups()[0]!.planDiffers).toBe(false);
    expect(dana.groups.groups()[0]!.track!.schedule).toMatchObject({ recurrence: threeTimes });

    await eli.groups.sync();
    expect(eli.groups.groups()[0]!.planDiffers).toBe(true);
    await eli.groups.applyPlan(groupId);
    // The plan changes; the member's own title and pacing stay theirs.
    expect(eliTrack().schedule).toMatchObject({ recurrence: threeTimes, advance: 'completion' });
    expect(eliTrack().title).toBe('My reading');
    expect(eli.groups.groups()[0]!.planDiffers).toBe(false);
  });

  it('keeps a member at their own place when the owner changes the pace, and does not offer the same plan again', async () => {
    const { dana, eli, groupId, eliTrack } = await groupOf('progress');
    // The owner is at chapter 2 by now and moves on to three a day; Eli studies at their own pace and has done one day.
    const [danas] = dana.repo.tracks();
    const opened = planToEdit(danas!.schedule as SequentialSchedule, [], TODAY);
    const schedule = replan(danas!.schedule as SequentialSchedule, opened, { ...opened, unitsPerSession: 3 }, [], TODAY);
    await dana.repo.saveTrack({ ...danas!, schedule });
    await dana.groups.updatePlan(groupId);
    expect(dana.groups.groups()[0]!.planDiffers).toBe(false);
    // Other people's apps read the plan as an ordinary one, without the owner's earlier plans.
    expect(dana.groups.groups()[0]!.track!.schedule).toMatchObject({ startDate: TODAY, unitsPerSession: 3 });
    expect(dana.groups.groups()[0]!.track!.schedule).not.toHaveProperty('earlier');

    await eli.repo.saveTrack({ ...eliTrack(), schedule: { ...(eliTrack().schedule as any), advance: 'completion' } });
    await eli.repo.setDone(eliTrack().id, addDays(TODAY, -1), true);
    await eli.groups.sync();
    expect(eli.groups.groups()[0]!.planDiffers).toBe(true);
    await eli.groups.applyPlan(groupId);

    const next = Array.from({ length: 7 }, (_, i) => eli.repo.session(eliTrack(), addDays(TODAY, i))).find((x) => x)!;
    expect(next).toMatchObject({ firstUnit: 2, lastUnit: 4 });
    expect(eli.groups.groups()[0]!.planDiffers).toBe(false);
  });

  it('does not call the days before someone joined missed', async () => {
    const { eli, eliTrack } = await groupOf('progress');
    const missed = (adopted?: string) => trackProgress(eliTrack().schedule, [], TODAY, { adopted }).missed.length;
    expect(missed()).toBeGreaterThan(0);
    expect(missed(eli.repo.adoptedOn(eliTrack().id))).toBe(0);
    expect(eli.repo.adoptedOn('t_other')).toBeUndefined();
  });

  it('does not count a different pacing as a different plan', async () => {
    const { dana, changeOwnersTrack } = await groupOf('progress');
    await changeOwnersTrack(twiceAWeek, 'completion');
    expect(dana.groups.groups()[0]!.planDiffers).toBe(false);
  });

  it('stays quiet for a member who keeps their own plan, until the plan changes again', async () => {
    const { dana, eli, groupId, changeOwnersTrack, eliTrack } = await groupOf('progress');
    await changeOwnersTrack(threeTimes);
    await dana.groups.updatePlan(groupId);
    await eli.groups.sync();
    await eli.groups.keepOwnPlan(groupId);
    expect(eli.groups.groups()[0]!.planDiffers).toBe(false);
    expect(eliTrack().schedule).toMatchObject({ recurrence: twiceAWeek });

    await changeOwnersTrack(twiceAWeek);
    await dana.groups.updatePlan(groupId);
    await changeOwnersTrack({ type: 'weekly', daysOfWeek: [1] } as any);
    await dana.groups.updatePlan(groupId);
    await eli.groups.sync();
    expect(eli.groups.groups()[0]!.planDiffers).toBe(true);
  });

  it('is for the owner only', async () => {
    const { eli, groupId } = await groupOf('progress');
    await expect(eli.groups.updatePlan(groupId)).rejects.toThrow(/owner/);
  });

  it.each(['progress', 'schedule'] as const)('lets the owner of a %s group change the group note, which members then see', async (mode) => {
    const { dana, eli, groupId } = await groupOf(mode);

    await dana.groups.updateNote(groupId, '  We start Sunday at 7  ');
    expect(dana.groups.groups()[0]!.description).toBe('We start Sunday at 7');
    await eli.groups.sync();
    expect(eli.groups.groups()[0]!.description).toBe('We start Sunday at 7');

    await dana.groups.updateNote(groupId, '   ');
    await eli.groups.sync();
    expect(eli.groups.groups()[0]!.description).toBeUndefined();
  });

  it.each(['progress', 'schedule'] as const)('lets the owner of a %s group set a call link, which members see and which raises the file version', async (mode) => {
    const { files, dana, eli, groupId } = await groupOf(mode);

    await dana.groups.updateCallLink(groupId, '  https://meet.google.com/abc-defg-hij  ');
    await eli.groups.sync();

    expect(eli.groups.groups()[0]!.callLink).toBe('https://meet.google.com/abc-defg-hij');
    const file = await files.download(dana.repo.memberships()[groupId]!.driveFileId);
    expect(parseGroupDoc(file).schemaVersion).toBe(CALL_LINK_GROUP_SCHEMA_VERSION);

    await dana.groups.updateCallLink(groupId, '   ');
    await eli.groups.sync();
    expect(eli.groups.groups()[0]!.callLink).toBeUndefined();
  });

  it.each([
    ['a member', 'eli', 'https://zoom.us/j/1', /owner/],
    ['the owner, with something that is not a web address', 'dana', 'javascript:alert(1)', /web address/],
    ['the owner, with a link over the limit', 'dana', `https://x.example/${'a'.repeat(300)}`, /web address/],
  ])('refuses a call link from %s', async (_name, who, link, message) => {
    const group = await groupOf('progress');

    await expect(group[who as 'dana' | 'eli'].groups.updateCallLink(group.groupId, link)).rejects.toThrow(message);
  });

  it('makes a group with a call link at the version that allows it', async () => {
    const files = new MemoryGroupFiles();
    const dana = await user('Dana', files);
    const track = await dana.repo.saveTrack(daf);

    const id = await dana.groups.createGroup({ name: 'Morning', displayName: 'Dana', trackId: track.id, callLink: 'https://zoom.us/j/123' });

    expect(dana.groups.groups().find((g) => g.id === id)?.callLink).toBe('https://zoom.us/j/123');
    expect(parseGroupDoc(await files.download(dana.repo.memberships()[id]!.driveFileId)).schemaVersion).toBe(CALL_LINK_GROUP_SCHEMA_VERSION);
  });

  it('rejects a group file that carries a call link below the version that allows it, or one that is not a web address', () => {
    const meta = (callLink: string) => ({ kind: 'meta', id: 'g', name: 'G', callLink, track: { title: 'T', color: '#27408b', schedule: { kind: 'fixedCycle', cycle: 'dafYomi' }, link: { provider: 'builtin' } }, mode: 'progress', hlc: '0000000000001-0000-d' });
    expect(() => parseGroupDoc({ schemaVersion: CALL_LINK_GROUP_SCHEMA_VERSION - 1, records: { meta: meta('https://zoom.us/j/1') } })).toThrow();
    expect(() => parseGroupDoc({ schemaVersion: CALL_LINK_GROUP_SCHEMA_VERSION, records: { meta: meta('javascript:alert(1)') } })).toThrow();
  });

  it('signs a changed group record even when this device has no saved copy of the signed group file', async () => {
    const { files, dana, eli, groupId } = await groupOf('progress');
    // A fresh start of the owner's app: its saved copy of the file is gone, but the file in Drive is signed.
    await dana.store.delete(`group:${groupId}`);
    const restarted = new GroupManager(dana.repo, dana.store, files, new WebCryptoSigner(dana.store), () => TODAY);
    await restarted.load();

    await restarted.updateNote(groupId, 'Bring your own Gemara');

    await eli.groups.sync();
    expect(eli.groups.groups()[0]).toMatchObject({ description: 'Bring your own Gemara', error: undefined });
  });

  it.each([
    ['a member', 'eli', 'x', /owner/],
    ['the owner, with a note over the limit', 'dana', 'x'.repeat(301), /300/],
  ] as const)('refuses a group note from %s', async (_name, who, note, message) => {
    const group = await groupOf('progress');
    await expect(group[who].groups.updateNote(group.groupId, note)).rejects.toThrow(message);
  });
});

describe('GroupManager owner settings', () => {
  async function trio() {
    const { files, dana, groupId, fileId } = await setup();
    const eli = await user('Eli', files);
    await eli.groups.joinGroup({ fileId, displayName: 'Eli', trackId: null });
    await dana.groups.sync();
    const eliId = eli.repo.memberships()[groupId]!.memberId;
    return { files, dana, eli, groupId, fileId, eliId };
  }
  const names = (g: GroupManager) => g.groups()[0]!.members.map((m) => m.displayName).sort();

  it('updateGroup renames, sets and lifts the limit, and refuses bad input', async () => {
    const { dana, eli, groupId, files, fileId } = await trio();
    await dana.groups.updateGroup(groupId, { name: '  Evening Daf ', maxMembers: 5 });
    expect(dana.groups.groups()[0]).toMatchObject({ name: 'Evening Daf', maxMembers: 5 });
    await eli.groups.sync();
    expect(eli.groups.groups()[0]).toMatchObject({ name: 'Evening Daf', maxMembers: 5 });
    await dana.groups.updateGroup(groupId, { name: 'Late Daf' });
    expect(dana.groups.groups()[0]).toMatchObject({ name: 'Late Daf', maxMembers: 5 });
    await dana.groups.updateGroup(groupId, { maxMembers: null });
    expect(dana.groups.groups()[0]!.maxMembers).toBeUndefined();
    await expect(dana.groups.updateGroup(groupId, { name: '  ' })).rejects.toThrow('1 to 80');
    await expect(dana.groups.updateGroup(groupId, { maxMembers: 1 })).rejects.toThrow('2 to 100');
    await expect(eli.groups.updateGroup(groupId, { name: 'Mine' })).rejects.toThrow('Only the owner');
    expect(((await files.download(fileId)) as any).records.meta.name).toBe('Late Daf');
  });

  it('removeMember hides the member for everyone and keeps them out of the count', async () => {
    const { dana, eli, groupId, fileId, files, eliId } = await trio();
    await dana.groups.removeMember(groupId, eliId);
    expect(names(dana.groups)).toEqual(['Dana']);
    expect(((await files.download(fileId)) as any).schemaVersion).toBe(5);
    await eli.groups.sync();
    expect(eli.groups.groups()[0]).toMatchObject({ removed: true });
    expect(names(eli.groups)).toEqual(['Dana']);
    await dana.groups.sync();
    expect(names(dana.groups)).toEqual(['Dana']);
    const peek = await dana.groups.peek(fileId);
    expect(peek.memberCount).toBe(1);
  });

  it('removeMember refuses the owner, a stranger and non-owners', async () => {
    const { dana, eli, groupId, eliId } = await trio();
    const danaId = dana.repo.memberships()[groupId]!.memberId;
    await expect(dana.groups.removeMember(groupId, danaId)).rejects.toThrow('Leave the group');
    await expect(dana.groups.removeMember(groupId, 'm_nobody')).rejects.toThrow('Choose a member');
    await expect(eli.groups.removeMember(groupId, eliId)).rejects.toThrow('Only the owner');
  });

  it('setAccess switches the file between link access and named accounts', async () => {
    const { dana, groupId, fileId, files } = await trio();
    await dana.groups.setAccess(groupId, 'link');
    expect(files.access(fileId).link).toBe('writer');
    expect(dana.groups.groups()[0]!.access).toBe('link');
    await dana.groups.setAccess(groupId, 'accounts');
    expect(files.access(fileId).link).toBeNull();
    expect(dana.groups.groups()[0]!.access).toBe('accounts');
  });
});

describe('GroupManager owner-only groups', () => {
  async function trio() {
    const files = new MemoryGroupFiles();
    const dana = await user('Dana', files);
    const track = await dana.repo.saveTrack(daf);
    await dana.repo.setDone(track.id, '2026-11-11', true);
    const groupId = await dana.groups.createGroup({ name: 'Morning Daf', displayName: 'Dana', trackId: track.id, visibility: 'owner-only' });
    const fileId = dana.repo.memberships()[groupId]!.driveFileId;
    const join = async (name: string) => {
      const u = await user(name, files);
      await u.groups.joinGroup({ fileId, displayName: name, trackId: null, ownerKey: dana.repo.memberships()[groupId]!.ownerKey as string });
      await u.repo.setDone(u.repo.tracks()[0]!.id, TODAY, true);
      await u.groups.sync();
      return { ...u, memberId: u.repo.memberships()[groupId]!.memberId };
    };
    const eli = await join('Eli');
    const noa = await join('Noa');
    await dana.groups.sync();
    const read = async () => (await files.download(fileId)) as { schemaVersion: number; records: Record<string, Record<string, unknown>> };
    return { files, dana, eli, noa, groupId, fileId, read, join };
  }
  const names = (g: GroupManager) => g.groups()[0]!.members.map((m) => m.displayName).sort();

  it('writes version 9 with a sealing key, and no member data in the clear', async () => {
    const { read, dana, groupId } = await trio();
    const file = await read();
    expect(file.schemaVersion).toBe(PRIVATE_GROUP_SCHEMA_VERSION);
    expect(file.records.meta).toMatchObject({ visibility: 'owner-only', sealKey: expect.stringMatching(/^[A-Za-z0-9_-]{87}$/) });
    expect(Object.values(file.records).filter((r) => r.kind === 'sealedMember')).toHaveLength(3);
    const text = JSON.stringify(file);
    // Short names can occur by chance inside base64 keys, so the check is on what the file would have to carry to show them.
    for (const secret of ['"displayName"', '"recent"', '2026-11-11', TODAY]) expect(text).not.toContain(secret);
    expect(dana.groups.groups()[0]).toMatchObject({ id: groupId, visibility: 'owner-only' });
  });

  it('shows the organizer every member, with their days', async () => {
    const { dana } = await trio();
    const view = dana.groups.groups()[0]!;
    expect(names(dana.groups)).toEqual(['Dana', 'Eli', 'Noa']);
    expect(view.members.find((m) => m.displayName === 'Eli')).toMatchObject({ doneLast30: 1, isMe: false });
    expect(view.members.every((m) => !m.unreadable)).toBe(true);
  });

  it('shows a member only themselves, and says how many are in the group', async () => {
    const { eli } = await trio();
    await eli.groups.sync();
    const view = eli.groups.groups()[0]!;
    expect(view.members.map((m) => [m.displayName, m.isMe])).toEqual([['Eli', true]]);
    expect(view.memberCount).toBe(3);
  });

  it('follows a member\'s new progress on the organizer\'s next sync', async () => {
    const { dana, noa } = await trio();
    await noa.repo.setDone(noa.repo.tracks()[0]!.id, '2026-11-10', true);
    await noa.groups.sync();
    await dana.groups.sync();
    expect(dana.groups.groups()[0]!.members.find((m) => m.displayName === 'Noa')?.doneLast30).toBe(2);
  });

  it('drops a member who leaves from the organizer\'s view', async () => {
    const { dana, noa, groupId } = await trio();
    await noa.groups.leaveGroup(groupId);
    await dana.groups.sync();
    expect(names(dana.groups)).toEqual(['Dana', 'Eli']);
  });

  it('reports sections the organizer\'s device cannot open as unreadable, and keeps syncing', async () => {
    const { files, dana, groupId } = await trio();
    // The same account on a device that does not hold the sealing key.
    const lost = new GroupManager(dana.repo, dana.store, files, new WebCryptoSigner(dana.store), () => TODAY, new WebCryptoSealer(new MemoryStore()));
    await lost.load();
    await lost.sync();
    const view = lost.groups().find((g) => g.id === groupId)!;
    expect(view.error).toBeUndefined();
    expect(view.members.filter((m) => m.unreadable).length).toBeGreaterThanOrEqual(2);
    expect(view.members.find((m) => m.isMe)?.displayName).toBe('Dana');
  });

  it('lets the new owner read members after a handover, once they have sealed again', async () => {
    const { dana, eli, noa, groupId } = await trio();
    await dana.groups.offerOwnership(groupId, eli.memberId);
    await eli.groups.sync();
    await eli.groups.acceptOwnership(groupId);
    await dana.groups.sync();
    await eli.groups.sync();
    await noa.groups.sync();
    await dana.groups.sync();
    await eli.groups.sync();
    expect(eli.repo.memberships()[groupId]!.role).toBe('owner');
    expect(names(eli.groups)).toEqual(['Dana', 'Eli', 'Noa']);
    expect(dana.groups.groups()[0]!.members.map((m) => m.displayName)).toEqual(['Dana']);
  });

  describe('after a handover', () => {
    async function handedOver() {
      const t = await trio();
      const oldKey = t.dana.repo.memberships()[t.groupId]!.ownerKey as string;
      const oldMeta = (await t.read()).records.meta!;
      expect(await new WebCryptoSealer(t.dana.store).existingPublicKey(t.groupId)).toBeDefined();
      await t.dana.groups.offerOwnership(t.groupId, t.eli.memberId);
      await t.eli.groups.sync();
      await t.eli.groups.acceptOwnership(t.groupId);
      for (const u of [t.dana, t.eli, t.noa, t.dana, t.eli]) await u.groups.sync();
      return { ...t, oldKey, oldMeta };
    }

    it('makes the former organizer\'s device forget the key members sealed to', async () => {
      const { dana, groupId } = await handedOver();
      expect(await new WebCryptoSealer(dana.store).existingPublicKey(groupId)).toBeUndefined();
    });

    it('lets someone with an invitation from before the handover join the group as it now is', async () => {
      const { files, fileId, oldKey } = await handedOver();
      const newcomer = await user('Newcomer', files);
      await expect(newcomer.groups.peek(fileId, oldKey)).resolves.toMatchObject({ visibility: 'owner-only' });
    });

    it('refuses a file whose group record was put back to before the handover, so nobody seals to the former organizer', async () => {
      const { files, fileId, oldKey, oldMeta, read } = await handedOver();
      const file = await read();
      await files.update(fileId, { ...file, records: { ...file.records, meta: oldMeta } });
      const newcomer = await user('Newcomer', files);
      await expect(newcomer.groups.peek(fileId, oldKey)).rejects.toBeInstanceOf(GroupStaleError);
      const current = ((await read()).records.meta as unknown as { pub: string }).pub;
      expect(current).toBe(oldKey);
    });

    it('refuses the same put-back file for an invitation that names the new owner', async () => {
      const { files, fileId, eli, groupId, oldMeta, read } = await handedOver();
      const file = await read();
      await files.update(fileId, { ...file, records: { ...file.records, meta: oldMeta } });
      const newcomer = await user('Newcomer', files);
      await expect(newcomer.groups.peek(fileId, eli.repo.memberships()[groupId]!.ownerKey)).rejects.toBeInstanceOf(GroupKeyMismatchError);
    });
  });

  it('ignores a plain section a member puts in an owner-only file', async () => {
    const { files, dana, eli, fileId, read } = await trio();
    const file = await read();
    const key = `member:${eli.memberId}`;
    const plain = { kind: 'member', displayName: 'Planted', recent: {}, left: false, pub: file.records[key]!.pub as string, hlc: formatHlc(Date.now() + 5, 0, 'x') };
    const signer = new WebCryptoSigner(eli.store);
    const signed = { ...plain, sig: await signer.sign(eli.memberId, recordMessage(file.records.meta!.id as string, key, plain as never)) };
    await files.update(fileId, { ...file, records: { ...file.records, [key]: signed } });
    await dana.groups.sync();
    const view = dana.groups.groups()[0]!;
    expect(view.error).toBeUndefined();
    expect(view.members.map((m) => m.displayName)).not.toContain('Planted');
  });

  it('gives sections the same size whatever they hold, so length does not show progress', async () => {
    const { read, noa } = await trio();
    const before = (await read()).records[`member:${noa.memberId}`]!.sealed as { ct: string };
    for (const d of ['2026-11-10', '2026-11-09', '2026-11-08']) await noa.repo.setDone(noa.repo.tracks()[0]!.id, d, true);
    await noa.groups.sync();
    const after = (await read()).records[`member:${noa.memberId}`]!.sealed as { ct: string };
    expect(after.ct).not.toBe(before.ct);
    expect(after.ct.length).toBe(before.ct.length);
  });

  it('asks for an invitation from the organizer before showing or joining an owner-only group', async () => {
    const { files, fileId } = await trio();
    const stranger = await user('Stranger', files);
    const key = ((await files.download(fileId)) as { records: { meta: { pub: string } } }).records.meta.pub;
    await expect(stranger.groups.peek(fileId)).rejects.toThrow(/invitation/);
    await expect(stranger.groups.joinGroup({ fileId, displayName: 'S', trackId: null })).rejects.toThrow(/invitation/);
    await expect(stranger.groups.peek(fileId, key)).resolves.toMatchObject({ visibility: 'owner-only' });
  });

  it('does not report a leave as withdrawn from a device that has no signing key for my section', async () => {
    const { files, eli, groupId, read } = await trio();
    const other = await user('Eli', files);
    const { hlc: _hlc, ...membership } = eli.repo.memberships()[groupId]!;
    await other.repo.saveMembership(groupId, membership);
    await other.groups.sync(); // keeps a copy of the file, but cannot rewrite my section without my key
    const before = JSON.stringify((await read()).records);
    const result = await other.groups.leaveGroup(groupId);
    expect(result.withdrawn).toBe(false);
    expect(JSON.stringify((await read()).records)).toBe(before);
  });

  it('says so when this device no longer holds the key members seal to', async () => {
    const { files, dana, groupId } = await trio();
    const lost = new GroupManager(dana.repo, dana.store, files, new WebCryptoSigner(dana.store), () => TODAY, new WebCryptoSealer(new MemoryStore()));
    await lost.load();
    await lost.sync();
    expect(lost.groups().find((g) => g.id === groupId)?.sealKeyLost).toBe(true);
    expect(dana.groups.groups()[0]!.sealKeyLost).toBeUndefined();
  });

  it.each([
    { name: 'a schedule-only group', input: { mode: 'schedule' as const } },
  ])('refuses owner-only for $name', async ({ input }) => {
    const { dana } = await setup();
    const track = dana.repo.tracks()[0]!;
    await expect(dana.groups.createGroup({ name: 'x', displayName: 'Dana', trackId: track.id, visibility: 'owner-only', ...input })).rejects.toThrow(/shared-progress/);
  });

  it('shows what the invitation will do before joining', async () => {
    const { files, fileId, dana, groupId } = await trio();
    const noa = await user('Newcomer', files);
    expect(await noa.groups.peek(fileId, dana.repo.memberships()[groupId]!.ownerKey)).toMatchObject({ visibility: 'owner-only', memberCount: 3 });
  });
});
