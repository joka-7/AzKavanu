import { describe, expect, it, vi } from 'vitest';
import { ImportError, MemoryStore, Repository, SchemaTooNewError, formatHlc, parseDoc, type TrackInput } from '../src';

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

  it.each(['not a url', 'notaurl', 'https://not a url'])('refuses %j, which is not an address', async (typed) => {
    const r = await repo('a');
    const track = await r.saveTrack(daf);

    await expect(r.setSessionLink(track.id, '2026-11-11', typed)).rejects.toThrow('Invalid link');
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

describe('Repository.saveTrack with a text only newer apps know', () => {
  it.each(['yerushalmi', 'tanakh', 'rambam', 'shulchanArukh'] as const)('writes the tracks document at version 3 for %s', async (curriculum) => {
    const r = await repo('a');

    await r.saveTrack({
      ...daf,
      title: curriculum,
      schedule: {
        kind: 'sequential', startDate: '2026-12-01', curriculum, unitLabel: '', startUnit: 5, unitsPerSession: 1,
        recurrence: { type: 'daily' }, advance: 'completion',
      },
    });

    expect(r.exportAll().tracks?.schemaVersion).toBe(3);
  });

  it('leaves a Talmud track at the old version', async () => {
    const r = await repo('a');

    await r.saveTrack({
      ...daf,
      schedule: { kind: 'sequential', startDate: '2026-12-01', curriculum: 'talmud', unitLabel: '', startUnit: 1, unitsPerSession: 1, recurrence: { type: 'daily' }, advance: 'completion' },
    });

    expect(r.exportAll().tracks?.schemaVersion).toBe(1);
  });
});

describe('Repository.saveTrack with a session length or a goal', () => {
  it.each([
    ['neither', {}, 1],
    ['a session length', { sessionMinutes: 20 }, 2],
    ['a goal date', { goal: { date: '2027-01-20', kind: 'exam' as const } }, 2],
  ])('writes the tracks document at the version its content needs, for %s', async (_name, extra, version) => {
    const r = await repo('a');

    await r.saveTrack({ ...daf, ...extra });

    expect(r.exportAll().tracks?.schemaVersion).toBe(version);
  });

  it('keeps the newer version once a track with a goal has been saved', async () => {
    const r = await repo('a');
    await r.saveTrack({ ...daf, sessionMinutes: 20 });

    await r.saveTrack({ ...daf, title: 'Another' });

    expect(r.exportAll().tracks?.schemaVersion).toBe(2);
  });

  it.each([
    ['a session length of zero', { sessionMinutes: 0 }],
    ['a session length over ten hours', { sessionMinutes: 601 }],
    ['a goal that is not a date', { goal: { date: 'soon', kind: 'exam' as const } }],
  ])('refuses %s', async (_name, extra) => {
    await expect((await repo('a')).saveTrack({ ...daf, ...extra })).rejects.toThrow();
  });
});

describe('parseDoc and the tracks document version', () => {
  const doc = (schemaVersion: number) => ({ schemaVersion, records: {} });

  it.each([
    ['tracks at 2', 'tracks', 2, true],
    ['tracks at 3', 'tracks', 3, true],
    ['tracks at 4', 'tracks', 4, true],
    ['tracks at 5', 'tracks', 5, true],
    ['tracks at 6', 'tracks', 6, true],
    ['tracks at 7', 'tracks', 7, false],
    ['settings at 2', 'settings', 2, false],
    ['progress at 2', 'progress-2026', 2, false],
  ])('%s', (_label, name, version, accepted) => {
    if (accepted) expect(() => parseDoc(name, doc(version))).not.toThrow();
    else expect(() => parseDoc(name, doc(version))).toThrow(SchemaTooNewError);
  });
});

describe('Repository.seedSetting', () => {
  it('sets a default only where nothing is stored, and keeps what is', async () => {
    const r = await repo('a');
    await r.seedSetting('locale', 'en');
    expect(r.setting('locale', 'he')).toBe('en');
    await r.setSetting('locale', 'fr');
    await r.seedSetting('locale', 'en');
    expect(r.setting('locale', 'he')).toBe('fr');
  });

  it.each([
    { name: 'a device that chose first', chooseFirst: true },
    { name: 'a device that chose after the other device seeded', chooseFirst: false },
  ])('loses to a language chosen on another device, whichever synced first: $name', async ({ chooseFirst }) => {
    const chosen = await repo('a');
    const fresh = await repo('b');
    if (chooseFirst) await chosen.setSetting('locale', 'he');
    await fresh.seedSetting('locale', 'en');
    if (!chooseFirst) await chosen.setSetting('locale', 'he');

    await fresh.importAll(JSON.parse(JSON.stringify(chosen.exportAll())));
    await chosen.importAll(JSON.parse(JSON.stringify(fresh.exportAll())));

    expect([chosen.setting('locale', 'en'), fresh.setting('locale', 'en')]).toEqual(['he', 'he']);
  });
});

describe('two instances of the app on one device', () => {
  const settingsKey = (v: string) => `locale:${v}`;

  async function pair() {
    const store = new MemoryStore();
    const open = async () => {
      const r = new Repository(store, 'web_phone');
      await r.load();
      return r;
    };
    return { store, open, a: await open(), b: await open() };
  }

  it('keeps what each one saved, whichever writes last', async () => {
    const { open, a, b } = await pair();

    await b.setSetting(settingsKey('web_phone'), 'he');
    await a.setSetting('textSize', 'large'); // `a` has not seen what `b` saved

    const fresh = await open();
    expect(fresh.setting(settingsKey('web_phone'), 'en')).toBe('he');
    expect(fresh.setting('textSize', 'normal')).toBe('large');
  });

  it('keeps a track one instance saved when the other saves a different one', async () => {
    const { open, a, b } = await pair();

    await b.saveTrack({ ...daf, id: 't_b', title: 'From the tab' });
    await a.saveTrack({ ...daf, id: 't_a', title: 'From the app' });

    expect((await open()).tracks().map((t) => t.id).sort()).toEqual(['t_a', 't_b']);
  });

  it('keeps the list of documents waiting to upload from both', async () => {
    const { open, a, b } = await pair();

    await b.setSetting('x', 1);
    await a.saveTrack(daf);

    const fresh = await open();
    expect([fresh.isDirty('settings'), fresh.isDirty('tracks')]).toEqual([true, true]);
  });

  it.each([
    ['right after loading', 0, async (_a: Repository, b: Repository) => b.refresh()],
    [
      'twice in a row after another instance saved',
      1,
      async (a: Repository, b: Repository) => {
        await a.setSetting('x', 1);
        await b.refresh();
        await b.refresh();
      },
    ],
  ])('tells listeners about a change only when there is one: %s', async (_name, expected, act) => {
    const { a, b } = await pair();
    let notified = 0;
    b.subscribe(() => notified++);

    await act(a, b);

    // A listener that starts a sync on every notification would otherwise start one sync after another.
    expect(notified).toBe(expected);
  });

  it('shows the other instance\u2019s saves after refresh, and says when it saved something itself', async () => {
    const { a, b } = await pair();
    let saved = 0;
    b.onPersisted(() => saved++);

    await a.setSetting('x', 1);
    expect(b.setting('x', 0)).toBe(0);
    await b.refresh();
    await b.setSetting('y', 2);

    expect(b.setting('x', 0)).toBe(1);
    expect(saved).toBe(1);
  });
});

describe('a local document that cannot be read', () => {
  const newer = { schemaVersion: 99, records: { displayName: { value: 'Dana', hlc: '000001700000000-00000-other' } } };

  async function withUnreadableSettings() {
    const store = new MemoryStore();
    await store.set('doc:settings', newer);
    const r = new Repository(store, 'dev');
    await r.load();
    return { store, repo: r };
  }

  it('is left exactly as it was when the person changes a setting, and the change is refused', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const { store, repo: r } = await withUnreadableSettings();

    await expect(r.setSetting('lang', 'he')).rejects.toThrow(SchemaTooNewError);

    expect(await store.get('doc:settings')).toEqual(newer);
  });

  it('does not stop the other documents from being saved', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const { repo: r } = await withUnreadableSettings();

    await r.saveTrack(daf);

    expect(r.tracks()).toHaveLength(1);
  });

  it('is named, with why, so the person can be told', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const { repo: r } = await withUnreadableSettings();

    expect(r.unreadableDocs().map(([name]) => name)).toEqual(['settings']);
  });
});

describe('time stamps in a document', () => {
  const doc = (hlc: string) => ({ schemaVersion: 1, records: { a: { value: 1, hlc } } });

  it.each([
    ['a well formed stamp', '000001700000000-00000-dev_a', true],
    ['letters where the time should be', 'zzzzzzzzzzzzzzzzzzzzzzzz', false],
    ['a time of too few digits', '1700000000-00000-dev_a', false],
    ['a missing device', '000001700000000-00000-', false],
    ['an empty stamp', '', false],
  ])('accepts only a well formed one: %s', (_name, hlc, accepted) => {
    if (accepted) expect(() => parseDoc('settings', doc(hlc))).not.toThrow();
    else expect(() => parseDoc('settings', doc(hlc))).toThrow();
  });
});

describe('Repository.markLearned', () => {
  const days = ['2025-12-31', '2026-01-01', '2026-01-02'];

  it('marks days across years, returns only the ones it changed, and undoes exactly those', async () => {
    const r = await repo('a');
    const { id } = await r.saveTrack(daf);
    await r.setDone(id, '2026-01-01', true);
    await r.setDayNote(id, '2026-01-02', 'Hard one');

    const marked = await r.markLearned(id, days);
    expect(marked).toEqual(['2025-12-31', '2026-01-02']);
    expect(r.doneDates(id)).toEqual(days);
    expect(r.progress(id, '2026-01-02')).toMatchObject({ note: 'Hard one' });
    expect(r.progress(id, '2026-01-02')?.doneAt).toBeUndefined();
    expect(['progress-2025', 'progress-2026'].every((name) => r.isDirty(name))).toBe(true);

    await r.markLearned(id, marked, false);
    expect(r.doneDates(id)).toEqual(['2026-01-01']);
  });
});

describe('Repository.setDayNote', () => {
  it('keeps the day as it was, and removes the note when it is emptied', async () => {
    const r = await repo('a');
    const { id } = await r.saveTrack(daf);
    await r.setDone(id, '2026-01-01', true);

    await r.setDayNote(id, '2026-01-01', '  Ask about Rashi ');
    expect(r.progress(id, '2026-01-01')).toMatchObject({ done: true, note: 'Ask about Rashi' });

    await r.setDayNote(id, '2026-01-01', ' ');
    expect(r.progress(id, '2026-01-01')).toMatchObject({ done: true });
    expect(r.progress(id, '2026-01-01')).not.toHaveProperty('note');
  });
});

describe('Repository.setArchived', () => {
  it('takes a track off the days and back, keeping what it holds', async () => {
    const r = await repo('a');
    const { id } = await r.saveTrack(daf);

    await r.setArchived(id, true);
    expect(r.sessions('2026-01-01')).toEqual([]);

    await r.setArchived(id, false);
    expect(r.sessions('2026-01-01')).toHaveLength(1);
  });
});
