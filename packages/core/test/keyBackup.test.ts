import { describe, expect, it } from 'vitest';
import {
  GroupManager,
  KeysLockedError,
  LOCKED_KEYS_SCHEMA_VERSION,
  MemoryDrive,
  MemoryGroupFiles,
  MemoryStore,
  Repository,
  RepositoryKeyBackup,
  SCHEMA_VERSION,
  SchemaTooNewError,
  SyncEngine,
  WebCryptoSealer,
  WebCryptoSigner,
  WrongPassphraseError,
  parseDoc,
  parseGroupDoc,
  type TrackInput,
} from '../src';

const TODAY = '2026-11-12';
const daf: TrackInput = { title: 'Daf Yomi', color: '#27408b', schedule: { kind: 'fixedCycle', cycle: 'dafYomi' }, link: { provider: 'builtin' }, reminders: [], archived: false };
const PASSPHRASE = 'four quiet green lamps';

/** One device of the person whose private Drive is `drive`. `oldApp` signs as the app did before keys were backed up. */
async function device(name: string, drive: MemoryDrive, files: MemoryGroupFiles, store = new MemoryStore(), oldApp = false) {
  const repo = new Repository(store, `dev_${name}`);
  await repo.load();
  const keys = oldApp ? undefined : new RepositoryKeyBackup(repo);
  const groups = new GroupManager(repo, store, files, new WebCryptoSigner(store, keys), () => TODAY, new WebCryptoSealer(store, keys));
  await groups.load();
  const engine = new SyncEngine(repo, drive, store);
  const syncPrivate = async () => expect((await engine.sync()).errors).toEqual([]);
  /** What the app does on every sync: private documents first, then the groups. */
  const sync = async () => {
    await syncPrivate();
    await groups.sync();
  };
  return { repo, store, groups, sync, syncPrivate };
}

type Device = Awaited<ReturnType<typeof device>>;

async function settle(...devices: Device[]) {
  for (let i = 0; i < 3; i++) for (const d of devices) await d.sync();
}

async function ownedGroup(options: { visibility?: 'owner-only'; approval?: boolean; oldApp?: boolean } = {}) {
  const { oldApp = false, ...rest } = options;
  const files = new MemoryGroupFiles();
  const drive = new MemoryDrive();
  const first = await device('first', drive, files, new MemoryStore(), oldApp);
  const track = await first.repo.saveTrack(daf);
  await first.repo.setSetting('displayName', 'Dana');
  const groupId = await first.groups.createGroup({ name: 'Morning', displayName: 'Dana', trackId: track.id, ...rest });
  const { driveFileId: fileId, ownerKey } = first.repo.memberships()[groupId]!;
  return { files, drive, first, track, groupId, fileId, ownerKey: ownerKey! };
}

const names = (d: Device) => d.groups.groups()[0]!.members.map((m) => m.displayName).sort();

describe('RepositoryKeyBackup', () => {
  it('lets the owner manage the group from a second device', async () => {
    const { files, drive, first, groupId } = await ownedGroup();
    await first.sync();
    const second = await device('second', drive, files);
    await second.sync();

    await second.groups.updateNote(groupId, 'From the second device');
    await first.sync();

    expect(second.groups.groups()[0]).toMatchObject({ role: 'owner', error: undefined });
    expect(first.groups.groups()[0]!.description).toBe('From the second device');
  });

  it.each(['members', 'owner-only'] as const)('keeps a member\u2019s answer when their other device syncs, and the two stop rewriting the file (%s)', async (visibility) => {
    const files = new MemoryGroupFiles();
    const owner = await device('owner', new MemoryDrive(), files);
    await owner.repo.setSetting('displayName', 'Dana');
    const groupId = await owner.groups.createMeeting({ name: 'Evening', displayName: 'Dana', startsAt: '2026-11-20T19:30', timeZone: 'Asia/Jerusalem', durationMinutes: 60, ...(visibility === 'owner-only' ? { visibility } : {}) });
    const { driveFileId: fileId, ownerKey } = owner.repo.memberships()[groupId]!;
    const drive = new MemoryDrive();
    const phone = await device('phone', drive, files);
    await phone.groups.joinGroup({ fileId, displayName: 'Eli', trackId: null, ownerKey: ownerKey! });
    await phone.groups.setRsvp(groupId, 'yes');
    await phone.sync();
    const laptop = await device('laptop', drive, files);
    await settle(laptop, phone);
    const settled = await files.version(fileId);

    await settle(laptop, phone);
    await owner.sync();

    expect(await files.version(fileId)).toBe(settled);
    expect(owner.groups.groups()[0]!.members.find((m) => m.displayName === 'Eli')?.rsvp).toBe('yes');
  });

  describe('for a group whose key was made before keys were backed up', () => {
    it('replaces the key, keeps the members and the old invitation, and opens the group to another device', async () => {
      const { files, drive, first, groupId, fileId, ownerKey } = await ownedGroup({ oldApp: true, approval: true });
      const eli = await device('eli', new MemoryDrive(), files);
      await eli.groups.joinGroup({ fileId, displayName: 'Eli', trackId: null, ownerKey });
      await first.groups.approveMember(groupId, eli.repo.memberships()[groupId]!.memberId);

      const updated = await device('first', drive, files, first.store);
      await settle(updated);
      const second = await device('second', drive, files);
      await second.sync();
      await second.groups.updateNote(groupId, 'Managed from anywhere');
      await settle(eli, updated);

      expect(second.groups.groups()[0]).toMatchObject({ role: 'owner', error: undefined });
      expect(names(second)).toEqual(['Dana', 'Eli']);
      expect(names(eli)).toEqual(['Dana', 'Eli']);
      expect(eli.groups.groups()[0]).toMatchObject({ role: 'member', description: 'Managed from anywhere', error: undefined });
      expect(updated.groups.groups()[0]!.role).toBe('owner');
      const noa = await device('noa', new MemoryDrive(), files);
      expect((await noa.groups.peek(fileId, ownerKey)).name).toBe('Morning');
    });

    it('does not use the new key before it is in Drive', async () => {
      const { files, drive, first, groupId, ownerKey } = await ownedGroup({ oldApp: true });
      const updated = await device('first', drive, files, first.store);

      await updated.groups.sync();
      await updated.groups.sync();
      expect(updated.repo.memberships()[groupId]!.ownerKey).toBe(ownerKey);

      await settle(updated);
      expect(updated.repo.memberships()[groupId]!.ownerKey).not.toBe(ownerKey);
    });

    it('stays the owner when the app closed after the file was written and before the membership was saved', async () => {
      const { files, drive, first, groupId } = await ownedGroup({ oldApp: true });
      const updated = await device('first', drive, files, first.store);
      const before = updated.repo.memberships()[groupId]!;
      await settle(updated);
      await updated.repo.saveMembership(groupId, before);

      const reopened = await device('first', drive, files, first.store);
      await settle(reopened);
      await reopened.groups.updateNote(groupId, 'Still mine');

      expect(reopened.groups.groups()[0]).toMatchObject({ role: 'owner', description: 'Still mine', error: undefined });
      expect(names(reopened)).toEqual(['Dana']);
    });
  });

  describe('for a group whose data is sealed to the organizer', () => {
    async function sealedGroup() {
      const made = await ownedGroup({ visibility: 'owner-only' });
      const eli = await device('eli', new MemoryDrive(), made.files);
      await eli.groups.joinGroup({ fileId: made.fileId, displayName: 'Eli', trackId: null, ownerKey: made.ownerKey });
      await made.first.sync();
      return { ...made, eli };
    }

    it('opens on another device with the passphrase, and only with it', async () => {
      const { files, drive, first, eli, groupId } = await sealedGroup();
      await first.groups.backUpSealingKey(groupId, PASSPHRASE);
      await eli.sync();
      await first.sync();
      expect(names(first)).toEqual(['Dana', 'Eli']);
      expect(first.groups.groups()[0]!.sealKeyBackedUp).toBe(true);
      const second = await device('second', drive, files);
      await second.sync();
      expect(second.groups.groups()[0]).toMatchObject({ sealKeyLost: true, sealKeyBackedUp: true });

      await expect(second.groups.unlockSealingKey(groupId, 'four quiet green lights')).rejects.toThrow(WrongPassphraseError);
      await second.groups.unlockSealingKey(groupId, PASSPHRASE);

      expect(names(second)).toEqual(['Dana', 'Eli']);
      expect(second.groups.groups()[0]!.sealKeyLost).toBeUndefined();
    });

    it('is readable again for an organizer who lost the key, once members seal to a new one', async () => {
      const { files, drive, first, eli, groupId } = await sealedGroup();
      await first.sync();
      const second = await device('second', drive, files);
      await second.sync();
      expect(second.groups.groups()[0]).toMatchObject({ sealKeyLost: true });

      await second.groups.backUpSealingKey(groupId, PASSPHRASE);
      await eli.sync();
      await second.sync();

      expect(names(second)).toEqual(['Dana', 'Eli']);
    });

    it('refuses a short passphrase and changes nothing', async () => {
      const { files, first, fileId, groupId } = await sealedGroup();
      const before = parseGroupDoc(await files.download(fileId)).records.meta;

      await expect(first.groups.backUpSealingKey(groupId, 'short')).rejects.toThrow('at least 12 characters');

      expect(parseGroupDoc(await files.download(fileId)).records.meta).toEqual(before);
    });

    it('never stores the sealing key readable', async () => {
      const { first, groupId } = await sealedGroup();
      await first.groups.backUpSealingKey(groupId, PASSPHRASE);

      const sealed = Object.values(first.repo.keyRecords()).filter((r) => r.kind === 'seal');

      expect(sealed).toHaveLength(1);
      expect(Object.keys(sealed[0]!).sort()).toEqual(['ct', 'hlc', 'iterations', 'iv', 'kind', 'pub', 'salt']);
    });
  });

  it('keeps the keys out of an export and refuses them in an import', async () => {
    const { first } = await ownedGroup();

    expect(first.repo.docNames()).toContain('keys');
    expect(Object.keys(first.repo.exportAll())).not.toContain('keys');
    await expect(first.repo.importAll({ keys: first.repo.getDoc('keys') })).rejects.toThrow('Unknown document: keys');
  });
});

describe('a passphrase on the signing keys', () => {
  const stored = (d: Device) => JSON.stringify(d.repo.getDoc('keys'));

  async function protectedGroup() {
    const made = await ownedGroup();
    await made.first.groups.protectKeys(PASSPHRASE);
    await made.first.sync();
    return made;
  }

  it('leaves no readable signing key in the synced document, and the owner keeps working', async () => {
    const { drive, files, first, groupId } = await ownedGroup();
    await first.sync();
    const [id, key] = Object.entries(first.repo.keyRecords())[0]!;
    if (key.kind !== 'sign') throw new Error('expected a readable key');

    await first.groups.protectKeys(PASSPHRASE);
    await first.sync();
    await first.groups.updateNote(groupId, 'Still mine');
    const reader = await device('reader', drive, files);
    await reader.syncPrivate();

    expect(stored(reader)).not.toContain(key.pkcs8);
    expect(reader.repo.keyRecords()[id]!.kind).toBe('lockedSign');
    expect(first.groups.groups()[0]).toMatchObject({ role: 'owner', description: 'Still mine', error: undefined });
    expect(await first.groups.keyLock()).toBe('open');
  });

  it('shows the group on another device, which manages it once given the passphrase', async () => {
    const { drive, files, first, groupId } = await protectedGroup();
    const second = await device('second', drive, files);
    await second.repo.setSetting('displayName', 'Dana B');
    await second.sync();
    expect(await second.groups.keyLock()).toBe('locked');
    expect(second.groups.groups()[0]).toMatchObject({ role: 'owner', errorCode: 'keysLocked' });

    await expect(second.groups.unlockKeys('four quiet green lights')).rejects.toThrow(WrongPassphraseError);
    await second.groups.unlockKeys(PASSPHRASE);
    await second.groups.updateNote(groupId, 'From the second device');
    await first.sync();

    expect(second.groups.groups()[0]!.error).toBeUndefined();
    expect(first.groups.groups()[0]!.description).toBe('From the second device');
  });

  it('encrypts keys made after it was set, on every unlocked device', async () => {
    const { drive, files } = await protectedGroup();
    const second = await device('second', drive, files);
    await second.sync();
    await second.groups.unlockKeys(PASSPHRASE);
    const track = await second.repo.saveTrack(daf);

    await second.groups.createGroup({ name: 'Evening', displayName: 'Dana', trackId: track.id });

    expect(Object.values(second.repo.keyRecords()).map((k) => k.kind).sort()).toEqual(['lock', 'lockedSign', 'lockedSign']);
  });

  it('makes no new key on a device that was not given the passphrase', async () => {
    const { drive, files } = await protectedGroup();
    const second = await device('second', drive, files);
    await second.sync();
    const track = await second.repo.saveTrack(daf);

    await expect(second.groups.createGroup({ name: 'Evening', displayName: 'Dana', trackId: track.id })).rejects.toThrow(KeysLockedError);
  });

  it('encrypts a key another device backed up before it knew of the passphrase', async () => {
    const { drive, files, first } = await ownedGroup();
    await first.sync();
    const second = await device('second', drive, files);
    await second.sync();
    await first.groups.protectKeys(PASSPHRASE);
    const track = await second.repo.saveTrack(daf);
    await second.groups.createGroup({ name: 'Evening', displayName: 'Dana', trackId: track.id });

    await settle(first, second);

    expect(stored(first)).not.toContain('pkcs8');
    expect(first.groups.groups().map((g) => g.error)).toEqual([undefined, undefined]);
  });

  it('asks the other devices for the new passphrase after a change', async () => {
    const { drive, files, first } = await protectedGroup();
    const second = await device('second', drive, files);
    await second.sync();
    await second.groups.unlockKeys(PASSPHRASE);

    await first.groups.protectKeys('five loud orange boats');
    await settle(first, second);

    expect(await second.groups.keyLock()).toBe('locked');
    await expect(second.groups.unlockKeys(PASSPHRASE)).rejects.toThrow(WrongPassphraseError);
    await second.groups.unlockKeys('five loud orange boats');
    expect(await second.groups.keyLock()).toBe('open');
  });

  it('unlocks keys left under both passphrases when two devices set one at the same moment', async () => {
    const { drive, files, first } = await ownedGroup();
    await first.sync();
    const second = await device('second', drive, files);
    await second.sync();
    const track = await second.repo.saveTrack(daf);
    await second.groups.createGroup({ name: 'Evening', displayName: 'Dana', trackId: track.id });
    await second.groups.protectKeys(PASSPHRASE);
    await first.groups.protectKeys(PASSPHRASE);
    await settle(first, second);
    expect(await second.groups.keyLock()).toBe('locked');

    await second.groups.unlockKeys(PASSPHRASE);

    expect(await second.groups.keyLock()).toBe('open');
    expect(second.groups.groups().map((g) => g.error)).toEqual([undefined, undefined]);
  });

  it('can start over with a new passphrase, and the owner\u2019s first device replaces the key that was given up', async () => {
    const { drive, files, first, groupId } = await protectedGroup();
    const second = await device('second', drive, files);
    await second.sync();

    await second.groups.protectKeys('five loud orange boats');
    expect(await second.groups.keyLock()).toBe('open');
    await second.sync();
    await first.sync();
    await first.groups.unlockKeys('five loud orange boats');
    await settle(first, second);
    await second.groups.updateNote(groupId, 'Managed again');

    expect(second.groups.groups()[0]).toMatchObject({ role: 'owner', description: 'Managed again', error: undefined });
  });

  it('refuses a short passphrase and changes nothing', async () => {
    const { first } = await ownedGroup();
    const before = stored(first);

    await expect(first.groups.protectKeys('short')).rejects.toThrow('at least 12 characters');

    expect(stored(first)).toBe(before);
  });

  it('writes the keys at a version an older app refuses, and only then', async () => {
    const { first } = await ownedGroup();
    expect(first.repo.getDoc('keys').schemaVersion).toBe(SCHEMA_VERSION);

    await first.groups.protectKeys(PASSPHRASE);

    expect(first.repo.getDoc('keys').schemaVersion).toBe(LOCKED_KEYS_SCHEMA_VERSION);
    expect(() => parseDoc('keys', { schemaVersion: LOCKED_KEYS_SCHEMA_VERSION + 1, records: {} })).toThrow(SchemaTooNewError);
  });
});
