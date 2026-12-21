import { describe, expect, it } from 'vitest';
import {
  GroupManager,
  MemoryDrive,
  MemoryGroupFiles,
  MemoryStore,
  Repository,
  SyncEngine,
  WebCryptoSealer,
  WebCryptoSigner,
  findDuplicateTracks,
  mergeDuplicateTracks,
  type TrackInput,
} from '../src';

const daf = (id: string, extra: Partial<TrackInput> = {}): TrackInput => ({
  id,
  title: 'Daf Yomi',
  color: '#27408b',
  schedule: { kind: 'fixedCycle', cycle: 'dafYomi' },
  link: { provider: 'builtin' },
  reminders: [],
  archived: false,
  ...extra,
});

async function device(name: string, drive = new MemoryDrive()) {
  const store = new MemoryStore();
  const repo = new Repository(store, `dev_${name}`);
  await repo.load();
  return { repo, engine: new SyncEngine(repo, drive, store) };
}

describe('findDuplicateTracks', () => {
  it.each([
    {
      name: 'same title, schedule and link, different id, colour and reminders',
      tracks: [daf('t_b', { color: '#1f7a5c' }), daf('t_a', { reminders: [{ id: 'r1', time: '20:00', onlyIfNotDone: true }] })],
      expected: [{ keep: 't_a', extras: ['t_b'] }],
    },
    { name: 'a different cycle is not a duplicate', tracks: [daf('t_a'), daf('t_b', { schedule: { kind: 'fixedCycle', cycle: 'mishnaYomi' } })], expected: [] },
    { name: 'a different title is not a duplicate', tracks: [daf('t_a'), daf('t_b', { title: 'Daf, second pass' })], expected: [] },
    { name: 'an archived copy is not a duplicate of an active one', tracks: [daf('t_a'), daf('t_b', { archived: true })], expected: [] },
    { name: 'a single track has no duplicates', tracks: [daf('t_a')], expected: [] },
    {
      name: 'three copies keep the lowest id',
      tracks: [daf('t_c'), daf('t_a'), daf('t_b')],
      expected: [{ keep: 't_a', extras: ['t_b', 't_c'] }],
    },
  ])('$name', async ({ tracks, expected }) => {
    const { repo } = await device('x');
    for (const t of tracks) await repo.saveTrack(t);
    const found = findDuplicateTracks(repo).map((s) => ({ keep: s.keep.id, extras: s.extras.map((e) => e.id) }));
    expect(found).toEqual(expected);
  });
});

describe('mergeDuplicateTracks', () => {
  it('keeps the lowest id, unions the done days and removes the extras', async () => {
    const { repo } = await device('x');
    await repo.saveTrack(daf('t_a'));
    await repo.saveTrack(daf('t_b'));
    await repo.setDone('t_a', '2026-11-10', true);
    await repo.setDone('t_b', '2026-11-10', true);
    await repo.setDone('t_b', '2026-11-11', true);

    expect(await mergeDuplicateTracks(repo)).toBe(1);

    expect(repo.tracks().map((t) => t.id)).toEqual(['t_a']);
    expect(repo.doneDates('t_a')).toEqual(['2026-11-10', '2026-11-11']);
  });

  it('carries a note and a day link over but never overwrites the kept track', async () => {
    const { repo } = await device('x');
    await repo.saveTrack(daf('t_a'));
    await repo.saveTrack(daf('t_b'));
    await repo.setSessionLink('t_a', '2026-11-10', 'https://kept.example/a');
    await repo.setSessionLink('t_b', '2026-11-10', 'https://dropped.example/b');
    await repo.setSessionLink('t_b', '2026-11-12', 'https://carried.example/c');

    await mergeDuplicateTracks(repo);

    expect(repo.progress('t_a', '2026-11-10')?.link).toBe('https://kept.example/a');
    expect(repo.progress('t_a', '2026-11-12')?.link).toBe('https://carried.example/c');
  });

  it('points a group membership at the kept track', async () => {
    const { repo } = await device('x');
    await repo.saveTrack(daf('t_a'));
    await repo.saveTrack(daf('t_b'));
    await repo.saveMembership('g_1', { driveFileId: 'f1', memberId: 'm1', role: 'owner', trackId: 't_b', left: false });

    await mergeDuplicateTracks(repo);

    expect(repo.memberships()['g_1']?.trackId).toBe('t_a');
  });

  it('merges reminders without repeating one that already exists', async () => {
    const { repo } = await device('x');
    await repo.saveTrack(daf('t_a', { reminders: [{ id: 'r1', time: '20:00', onlyIfNotDone: true }] }));
    await repo.saveTrack(
      daf('t_b', {
        reminders: [
          { id: 'r2', time: '20:00', onlyIfNotDone: true },
          { id: 'r3', time: '07:30', onlyIfNotDone: false },
        ],
      }),
    );

    await mergeDuplicateTracks(repo);

    expect(repo.track('t_a')?.reminders.map((r) => [r.time, r.onlyIfNotDone])).toEqual([
      ['20:00', true],
      ['07:30', false],
    ]);
  });

  it('keeps a weekday-limited reminder that shares its time with an every-day one', async () => {
    const { repo } = await device('x');
    await repo.saveTrack(daf('t_a', { reminders: [{ id: 'r1', time: '14:00', onlyIfNotDone: true }] }));
    await repo.saveTrack(daf('t_b', { reminders: [{ id: 'r2', time: '14:00', onlyIfNotDone: true, days: [5] }] }));

    await mergeDuplicateTracks(repo);

    expect(repo.track('t_a')?.reminders.map((r) => r.days ?? null)).toEqual([null, [5]]);
  });

  it('does nothing when there are no duplicates, and is safe to run twice', async () => {
    const { repo } = await device('x');
    await repo.saveTrack(daf('t_a'));
    await repo.saveTrack(daf('t_b'));
    expect(await mergeDuplicateTracks(repo)).toBe(1);
    expect(await mergeDuplicateTracks(repo)).toBe(0);
    expect(repo.tracks()).toHaveLength(1);
  });

  it('converges when two devices each create the track, merge, and sync', async () => {
    const drive = new MemoryDrive();
    const web = await device('web', drive);
    const phone = await device('phone', drive);
    await web.repo.saveTrack(daf('t_web'));
    await web.repo.setDone('t_web', '2026-11-10', true);
    await phone.repo.saveTrack(daf('t_phone'));
    await phone.repo.setDone('t_phone', '2026-11-11', true);

    await web.engine.sync();
    await phone.engine.sync();
    await web.engine.sync();
    expect(web.repo.tracks()).toHaveLength(2);

    await mergeDuplicateTracks(web.repo);
    await mergeDuplicateTracks(phone.repo);
    for (let i = 0; i < 3; i++) {
      await web.engine.sync();
      await phone.engine.sync();
    }

    for (const d of [web, phone]) {
      expect(d.repo.tracks().map((t) => t.id)).toEqual(['t_phone']);
      expect(d.repo.doneDates('t_phone')).toEqual(['2026-11-10', '2026-11-11']);
    }
  });

  it('keeps the owner key of a signed group, so the group can still be synced after the merge', async () => {
    const today = '2026-11-12';
    const files = new MemoryGroupFiles();
    const user = async (name: string) => {
      const store = new MemoryStore();
      const repo = new Repository(store, `dev_${name}`);
      await repo.load();
      const groups = new GroupManager(repo, store, files, new WebCryptoSigner(store), () => today, new WebCryptoSealer(store));
      await groups.load();
      return { repo, groups };
    };
    const owner = await user('owner');
    const member = await user('member');
    const kept = await owner.repo.saveTrack(daf('t_b'));
    const groupId = await owner.groups.createGroup({ name: 'Group', displayName: 'Owner', trackId: kept.id });
    await member.groups.joinGroup({ fileId: owner.repo.memberships()[groupId]?.driveFileId ?? '', displayName: 'Member', trackId: null });
    await owner.groups.sync();
    const before = owner.repo.memberships()[groupId]?.ownerKey;
    await owner.repo.saveTrack(daf('t_a')); // Sorts first, so the group's track is the one removed.

    await mergeDuplicateTracks(owner.repo);

    expect(before).toBeDefined();
    expect(owner.repo.memberships()[groupId]).toMatchObject({ trackId: 't_a', ownerKey: before });
    await member.repo.setDone(member.repo.tracks()[0]?.id ?? '', today, true);
    await member.groups.sync();
    await owner.groups.sync();
    expect(owner.groups.groups()[0]?.failure).toBeUndefined();
  });
});
