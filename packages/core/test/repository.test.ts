import { describe, expect, it } from 'vitest';
import { ImportError, MemoryStore, Repository, formatHlc, type TrackInput } from '../src';

const daf: TrackInput = {
  title: 'Daf Yomi',
  color: '#27408b',
  schedule: { kind: 'fixedCycle', cycle: 'dafYomi' },
  link: { provider: 'builtin' },
  reminders: [],
  archived: false,
};

async function repo(device: string) {
  const r = new Repository(new MemoryStore(), device);
  await r.load();
  return r;
}

describe('Repository.importAll', () => {
  it('merges an export into another replica and marks it for upload', async () => {
    const from = await repo('a');
    const track = await from.saveTrack(daf);
    await from.setDone(track.id, '2026-11-11', true);
    const into = await repo('b');
    await into.setSetting('locale', 'he');

    const result = await into.importAll(JSON.parse(JSON.stringify(from.exportAll())));

    expect(result.changed).toBeGreaterThan(0);
    expect(into.track(track.id)?.title).toBe('Daf Yomi');
    expect(into.isDone(track.id, '2026-11-11')).toBe(true);
    expect(into.setting('locale', 'en')).toBe('he');
    expect(into.isDirty('tracks')).toBe(true);
  });

  it('changes nothing when imported twice', async () => {
    const from = await repo('a');
    await from.saveTrack(daf);
    const into = await repo('b');
    await into.importAll(from.exportAll());
    expect((await into.importAll(from.exportAll())).changed).toBe(0);
  });

  it.each([
    ['not an object', [1, 2]],
    ['an unknown document', { passwords: { schemaVersion: 1, records: {} } }],
    ['an invalid track', { tracks: { schemaVersion: 1, records: { t1: { title: '' } } } }],
    ['a stamp far in the future', { settings: { schemaVersion: 1, records: { locale: { value: 'he', hlc: formatHlc(Date.now() + 10 * 86_400_000, 0, 'x') } } } }],
  ])('refuses %s and leaves the replica untouched', async (_name, raw) => {
    const into = await repo('b');
    await into.setSetting('locale', 'en');
    const before = into.exportAll();
    await expect(into.importAll(raw)).rejects.toBeInstanceOf(ImportError);
    expect(into.exportAll()).toEqual(before);
  });
});

describe('Repository.setSessionLink', () => {
  it('refuses a link whose stored form would exceed the schema limit', async () => {
    const r = await repo('a');
    const track = await r.saveTrack(daf);
    // 400 Hebrew letters become 2400 characters once percent-encoded.
    await expect(r.setSessionLink(track.id, '2026-11-11', `https://example.org/${'א'.repeat(400)}`)).rejects.toThrow();
    await r.setSessionLink(track.id, '2026-11-11', 'https://example.org/ok');
    expect(r.progress(track.id, '2026-11-11')?.link).toBe('https://example.org/ok');
  });
});

describe('Repository.load', () => {
  it.each([
    ['a list of names', ['tracks', 7], true],
    ['something that is not a list', 'tracks', false],
  ])('reads the saved list of documents to upload from %s', async (_name, saved, dirty) => {
    const store = new MemoryStore();
    await store.set('meta:dirty', saved);
    const r = new Repository(store, 'phone');
    await r.load();
    expect(r.isDirty('tracks')).toBe(dirty);
    expect(r.isDirty('t')).toBe(false);
  });
});

describe('Repository.restoreTrack', () => {
  it('brings back a deleted track with its history, and says no for one that was not deleted', async () => {
    const r = await repo('phone');
    const track = await r.saveTrack(daf);
    await r.setDone(track.id, '2026-11-10', true);
    await r.deleteTrack(track.id);
    expect(r.tracks()).toEqual([]);

    expect(await r.restoreTrack(track.id)).toBe(true);
    expect(r.tracks().map((t) => t.id)).toEqual([track.id]);
    expect(r.isDone(track.id, '2026-11-10')).toBe(true);

    expect(await r.restoreTrack(track.id)).toBe(false);
    expect(await r.restoreTrack('missing')).toBe(false);
  });
});
