import { describe, expect, it, vi } from 'vitest';
import { MemoryDrive, MemoryStore, Repository, SyncEngine, formatHlc, type DrivePort, type TrackInput } from '../src';

const trackInput: TrackInput = {
  id: 't1',
  title: 'Daf Yomi',
  color: '#3b6fd4',
  schedule: { kind: 'fixedCycle', cycle: 'dafYomi' },
  link: { provider: 'builtin' },
  reminders: [],
  archived: false,
};

async function device(id: string, drive: DrivePort, now = () => Date.now()) {
  const store = new MemoryStore();
  const repo = new Repository(store, id, now);
  await repo.load();
  return { repo, store, engine: new SyncEngine(repo, drive, store, now) };
}


describe('SyncEngine.deleteRemote', () => {
  it('empties the Drive folder, keeps this device\'s copy, and uploads it again on a later sync', async () => {
    const drive = new MemoryDrive();
    const phone = await device('phone', drive);
    await phone.repo.saveTrack(trackInput);
    await phone.engine.sync();

    await phone.engine.deleteRemote();
    expect(drive.files.size).toBe(0);
    expect(phone.repo.track('t1')).toBeDefined();

    await phone.engine.sync();
    expect([...drive.files.values()].map((f) => f.name)).toContain('tracks');
  });
});

describe('SyncEngine.fixDates', () => {
  it('lets every device sync again after one saved with its clock two weeks ahead', async () => {
    const drive = new MemoryDrive();
    const DAY = 86_400_000;
    let ahead = 14 * DAY;
    const phone = await device('phone', drive, () => Date.now() + ahead);
    await phone.repo.saveTrack(trackInput);
    await phone.repo.saveTrack({ ...trackInput, title: 'Renamed' });
    await phone.engine.sync();
    const laptop = await device('laptop', drive);
    expect((await laptop.engine.sync()).errors).toMatchObject([{ name: 'tracks', clockAhead: true }]);
    expect(laptop.repo.tracks()).toEqual([]);

    // The phone's clock is put right; its own copy still holds the wrong dates.
    ahead = 0;
    expect((await phone.engine.sync()).errors).toMatchObject([{ clockAhead: true }]);
    await phone.engine.fixDates();

    expect((await phone.engine.sync()).errors).toEqual([]);
    expect((await laptop.engine.sync()).errors).toEqual([]);
    expect(laptop.repo.tracks()).toMatchObject([{ title: 'Renamed' }]);
    await laptop.repo.saveTrack({ ...laptop.repo.track('t1')!, title: 'Edited later' });
    await laptop.engine.sync();
    await phone.engine.sync();
    expect(phone.repo.track('t1')!.title).toBe('Edited later');
  });

  it('works from another device when the one with the wrong clock is gone, and keeps its data', async () => {
    const drive = new MemoryDrive();
    const lost = await device('lost', drive, () => Date.now() + 14 * 86_400_000);
    await lost.repo.saveTrack(trackInput);
    await lost.engine.sync();
    const laptop = await device('laptop', drive);
    await laptop.repo.saveTrack({ ...trackInput, id: 't2', title: 'Mine' });
    await laptop.engine.sync();

    await laptop.engine.fixDates();

    expect((await laptop.engine.sync()).errors).toEqual([]);
    expect(laptop.repo.tracks().map((x) => x.title)).toEqual(['Daf Yomi', 'Mine']);
  });
});

describe('SyncEngine', () => {
  it.each([
    ['an entry that is not an object', { tracks: 'garbage' }],
    ['an entry without a file id', { tracks: { version: '3' } }],
    ['state that is not an object', 'garbage'],
  ])('syncs normally when the saved sync state is damaged: %s', async (_name, damaged) => {
    const drive = new MemoryDrive();
    const phone = await device('phone', drive);
    await phone.repo.saveTrack(trackInput);
    await phone.engine.sync();
    const laptop = await device('laptop', drive);
    await laptop.store.set('meta:sync', damaged);

    const report = await laptop.engine.sync();

    expect(report.errors).toEqual([]);
    expect(laptop.repo.tracks().map((t) => t.id)).toEqual(['t1']);
  });

  it('brings back a track restored on one device after the other device synced its delete', async () => {
    const drive = new MemoryDrive();
    const phone = await device('phone', drive);
    const laptop = await device('laptop', drive);
    await phone.repo.saveTrack(trackInput);
    await phone.repo.setDone('t1', '2026-11-09', true);
    await phone.engine.sync();
    await laptop.engine.sync();

    await phone.repo.deleteTrack('t1');
    await phone.engine.sync();
    await laptop.engine.sync();
    expect(laptop.repo.tracks()).toEqual([]);

    expect(await laptop.repo.restoreTrack('t1')).toBe(true);
    await laptop.engine.sync();
    await phone.engine.sync();

    expect(phone.repo.tracks().map((t) => t.id)).toEqual(['t1']);
    expect(phone.repo.isDone('t1', '2026-11-09')).toBe(true);
  });

  it('propagates changes between devices', async () => {
    const drive = new MemoryDrive();
    const phone = await device('phone', drive);
    const laptop = await device('laptop', drive);

    await phone.repo.saveTrack(trackInput);
    await phone.repo.setDone('t1', '2026-11-09', true);
    await phone.engine.sync();
    await laptop.engine.sync();

    expect(laptop.repo.tracks().map((t) => t.title)).toEqual(['Daf Yomi']);
    expect(laptop.repo.isDone('t1', '2026-11-09')).toBe(true);
  });

  it('does nothing when nothing changed', async () => {
    const drive = new MemoryDrive();
    const phone = await device('phone', drive);
    await phone.repo.setDone('t1', '2026-11-09', true);
    await phone.engine.sync();
    const report = await phone.engine.sync();
    expect(report).toEqual({ pulled: [], pushed: [], errors: [] });
  });

  it('merges offline edits to different days', async () => {
    const drive = new MemoryDrive();
    const phone = await device('phone', drive);
    const laptop = await device('laptop', drive);
    await phone.repo.setDone('t1', '2026-11-08', true);
    await phone.engine.sync();
    await laptop.engine.sync();

    await phone.repo.setDone('t1', '2026-11-09', true);
    await laptop.repo.setDone('t1', '2026-11-10', true);
    await laptop.repo.setDone('t1', '2026-11-08', false);

    await laptop.engine.sync();
    await phone.engine.sync();
    await laptop.engine.sync();

    for (const d of [phone, laptop]) {
      expect(d.repo.isDone('t1', '2026-11-08')).toBe(false);
      expect(d.repo.isDone('t1', '2026-11-09')).toBe(true);
      expect(d.repo.isDone('t1', '2026-11-10')).toBe(true);
    }
  });

  it('resolves the same checkbox by last writer', async () => {
    const drive = new MemoryDrive();
    let t = 1000;
    const phone = await device('phone', drive, () => t);
    const laptop = await device('laptop', drive, () => t);
    await phone.repo.setDone('t1', '2026-11-09', true);
    t = 2000;
    await laptop.repo.setDone('t1', '2026-11-09', false);
    await phone.engine.sync();
    await laptop.engine.sync();
    await phone.engine.sync();
    expect(phone.repo.isDone('t1', '2026-11-09')).toBe(false);
    expect(laptop.repo.isDone('t1', '2026-11-09')).toBe(false);
  });

  it('self-heals when a racing upload overwrites another device', async () => {
    const drive = new MemoryDrive();
    const phone = await device('phone', drive);
    const laptop = await device('laptop', drive);
    await phone.repo.setDone('t1', '2026-11-01', true);
    await phone.engine.sync();
    await laptop.engine.sync();

    await phone.repo.setDone('t1', '2026-11-02', true);
    await laptop.repo.setDone('t1', '2026-11-03', true);

    // Laptop's upload lands in the window between the phone's read and the phone's write.
    const realUpdate = drive.update.bind(drive);
    let raced = false;
    drive.update = async (id, content) => {
      if (!raced) {
        raced = true;
        await laptop.engine.sync();
      }
      return realUpdate(id, content);
    };
    await phone.engine.sync();
    drive.update = realUpdate;

    // Remote now lacks the laptop's tick; nothing is lost because the laptop still holds it.
    const remote = [...drive.files.values()].find((f) => f.name === 'progress-2026')!.content as any;
    expect(Object.keys(remote.records)).not.toContain('t1|2026-11-03');

    await laptop.engine.sync();
    await phone.engine.sync();
    for (const d of [phone, laptop]) {
      expect(d.repo.isDone('t1', '2026-11-02')).toBe(true);
      expect(d.repo.isDone('t1', '2026-11-03')).toBe(true);
    }
  });

  it('collapses duplicate files created simultaneously', async () => {
    const drive = new MemoryDrive();
    const phone = await device('phone', drive);
    const laptop = await device('laptop', drive);
    await phone.repo.setDone('t1', '2026-11-02', true);
    await laptop.repo.setDone('t1', '2026-11-03', true);
    await drive.create('progress-2026', phone.repo.getDoc('progress-2026'));
    await drive.create('progress-2026', laptop.repo.getDoc('progress-2026'));

    await phone.engine.sync();
    await laptop.engine.sync();
    expect((await drive.list()).filter((f) => f.name === 'progress-2026')).toHaveLength(1);
    expect(laptop.repo.isDone('t1', '2026-11-02')).toBe(true);
    expect(laptop.repo.isDone('t1', '2026-11-03')).toBe(true);
  });

  it('keeps a tombstoned track deleted when a stale device syncs', async () => {
    const drive = new MemoryDrive();
    let t = 1000;
    const phone = await device('phone', drive, () => t);
    const laptop = await device('laptop', drive, () => t);
    await phone.repo.saveTrack(trackInput);
    await phone.engine.sync();
    await laptop.engine.sync();
    t = 2000;
    await phone.repo.deleteTrack('t1');
    await phone.engine.sync();
    await laptop.engine.sync();
    expect(laptop.repo.tracks()).toEqual([]);
  });

  it('never overwrites a remote document it cannot validate', async () => {
    const drive = new MemoryDrive();
    const phone = await device('phone', drive);
    await phone.repo.setDone('t1', '2026-11-02', true);
    const bad = await drive.create('progress-2026', { schemaVersion: 1, records: { x: { done: 'yes' } } });
    const report = await phone.engine.sync();
    expect(report.errors).toHaveLength(1);
    expect(report.errors[0]!.needsClientUpdate).toBe(false);
    expect(await drive.download(bad.id)).toEqual({ schemaVersion: 1, records: { x: { done: 'yes' } } });

    await drive.update(bad.id, { schemaVersion: 99, records: {} });
    const report2 = await phone.engine.sync();
    expect(report2.errors[0]!.needsClientUpdate).toBe(true);
  });

  it('survives a restart with pending changes', async () => {
    const drive = new MemoryDrive();
    const phone = await device('phone', drive);
    await phone.repo.setDone('t1', '2026-11-02', true);
    const reopened = new Repository(phone.store, 'phone');
    await reopened.load();
    expect(reopened.isDirty('progress-2026')).toBe(true);
    await new SyncEngine(reopened, drive, phone.store).sync();
    expect((await drive.list()).map((f) => f.name)).toEqual(['progress-2026']);
  });
});

describe('session links and reminders', () => {
  it('stores a per-day link, keeps it through done toggles, and syncs it', async () => {
    const drive = new MemoryDrive();
    const phone = await device('phone', drive);
    const laptop = await device('laptop', drive);
    const track = await phone.repo.saveTrack(trackInput);
    await phone.repo.setSessionLink(track.id, '2026-11-09', 'example.org/shiur');
    await phone.repo.setDone(track.id, '2026-11-09', true);
    expect(phone.repo.progress(track.id, '2026-11-09')).toMatchObject({ done: true, link: 'https://example.org/shiur' });
    await expect(phone.repo.setSessionLink(track.id, '2026-11-09', 'javascript:alert(1)')).rejects.toThrow('Invalid link');
    await phone.engine.sync();
    await laptop.engine.sync();
    const s = laptop.repo.session(laptop.repo.track(track.id)!, '2026-11-09')!;
    expect(s.customUrl).toBe('https://example.org/shiur');
    await laptop.repo.setSessionLink(track.id, '2026-11-09', null);
    expect(laptop.repo.progress(track.id, '2026-11-09')).toMatchObject({ done: true });
    expect(laptop.repo.progress(track.id, '2026-11-09')!.link).toBeUndefined();
  });

  it('adds a reminder to a track once', async () => {
    const drive = new MemoryDrive();
    const phone = await device('phone', drive);
    const track = await phone.repo.saveTrack(trackInput);
    await phone.repo.addReminder(track.id, '07:00');
    await phone.repo.addReminder(track.id, '07:00');
    await phone.repo.addReminder(track.id, '21:00', false);
    expect(phone.repo.track(track.id)!.reminders.map((r) => [r.time, r.onlyIfNotDone])).toEqual([
      ['07:00', true],
      ['21:00', false],
    ]);
  });

  it.each([
    { name: 'the same time on different weekdays is a different reminder', second: [2, 0], expectedDays: [[], [0, 2]] },
    { name: 'the same weekdays in another order are the same reminder', second: [2, 0, 2], expectedDays: [[0, 2]], first: [0, 2] },
  ])('keeps weekdays on a reminder: $name', async ({ second, expectedDays, first }) => {
    const phone = await device('phone', new MemoryDrive());
    const track = await phone.repo.saveTrack(trackInput);
    if (!first) await phone.repo.addReminder(track.id, '07:00');
    else await phone.repo.addReminder(track.id, '07:00', true, first);
    await phone.repo.addReminder(track.id, '07:00', true, second);
    expect(phone.repo.track(track.id)!.reminders.map((r) => r.days ?? [])).toEqual(expectedDays);
  });

  it('rejects a weekday that does not exist', async () => {
    const phone = await device('phone', new MemoryDrive());
    const track = await phone.repo.saveTrack(trackInput);
    await expect(phone.repo.addReminder(track.id, '07:00', true, [7])).rejects.toThrow();
  });
});

describe('sync with two instances of the app on one device', () => {
  const file = (drive: MemoryDrive, name: string) => [...drive.files.values()].find((f) => f.name === name)?.content as { records: Record<string, { value: unknown }> };

  it('does not upload a stale copy over what the other instance saved and uploaded', async () => {
    const store = new MemoryStore();
    const drive = new MemoryDrive();
    const open = async () => {
      const repo = new Repository(store, 'web_phone');
      await repo.load();
      return { repo, engine: new SyncEngine(repo, drive, store) };
    };
    const first = await open();
    await first.repo.seedSetting('locale:web_phone', 'en');
    await first.engine.sync();
    const app = await open(); // The installed app, still running in the background.
    const tab = await open();
    await tab.repo.setSetting('locale:web_phone', 'he');
    await tab.engine.sync();

    await app.repo.setSetting('textSize', 'large');
    await app.engine.sync();

    expect(file(drive, 'settings').records['locale:web_phone']?.value).toBe('he');
    expect(file(drive, 'settings').records.textSize?.value).toBe('large');
    const cold = await open();
    expect(cold.repo.setting('locale:web_phone', '?')).toBe('he');
  });
});

describe('sync with documents that cannot be trusted', () => {
  it('leaves a local document it cannot read alone, on the device and on Drive, and says so', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const drive = new MemoryDrive();
    const store = new MemoryStore();
    const earlier = new Repository(store, 'dev');
    await earlier.load();
    await earlier.setSetting('a', 'old');
    await new SyncEngine(earlier, drive, store).sync(); // Drive version remembered, as on any earlier day.
    // Later an app that wrote a newer layout ran on this device and on Drive, then this older app came back.
    const newer = { schemaVersion: 99, records: { a: { value: 'kept', hlc: '000001700000000-00000-other' } } };
    await store.set('doc:settings', newer);
    const [fileId] = [...drive.files.keys()];
    await drive.update(fileId ?? '', newer);
    const repo = new Repository(store, 'dev');
    await repo.load();
    const engine = new SyncEngine(repo, drive, store);

    await expect(repo.setSetting('lang', 'he')).rejects.toThrow();
    const report = await engine.sync();

    expect(report.pushed).not.toContain('settings');
    expect(report.errors).toEqual([expect.objectContaining({ name: 'settings', needsClientUpdate: true })]);
    expect(drive.files.get(fileId ?? '')?.content).toEqual(newer);
    expect(await store.get('doc:settings')).toEqual(newer);
  });

  it.each([
    ['a stamp from the far future', '999999999999999-00000-evil'],
    ['a stamp that is not a time', 'zzzzzzzzzzzzzzzzzzzzzzzz'],
  ])('refuses a remote document with %s and leaves it untouched', async (_name, hlc) => {
    const drive = new MemoryDrive();
    const remote = { schemaVersion: 1, records: { displayName: { value: 'Old', hlc } } };
    const { id } = await drive.create('settings', remote);
    const { repo, engine } = await device('dev_a', drive);
    await repo.setSetting('displayName', 'Dana');

    const report = await engine.sync();

    expect(report.errors).toEqual([expect.objectContaining({ name: 'settings' })]);
    expect(report.pushed).not.toContain('settings');
    expect(drive.files.get(id)?.content).toEqual(remote);
    expect(repo.setting('displayName', '')).toBe('Dana');
  });

  it('accepts a stamp a little ahead of this device\u2019s clock, as devices disagree by seconds', async () => {
    const drive = new MemoryDrive();
    const ahead = formatHlc(Date.now() + 60_000, 0, 'dev_b');
    await drive.create('settings', { schemaVersion: 1, records: { displayName: { value: 'Eli', hlc: ahead } } });
    const { repo, engine } = await device('dev_a', drive);

    const report = await engine.sync();

    expect(report.errors).toEqual([]);
    expect(repo.setting('displayName', '')).toBe('Eli');
  });
});
