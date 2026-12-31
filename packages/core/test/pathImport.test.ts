import { describe, expect, it } from 'vitest';
import {
  ImportError,
  MemoryStore,
  Repository,
  TRACK_REVIEWS_SCHEMA_VERSION,
  TRACK_STEPS_SCHEMA_VERSION,
  SchemaTooNewError,
  importPath,
  pathChanges,
  parseDoc,
  parsePathExport,
  pathTrackId,
  resolveLink,
  sessionOn,
  updatablePathTrack,
} from '../src';

const step = (title: string, url?: string) => ({ title, ...(url ? { url } : {}) });
const file = (overrides: Record<string, unknown> = {}) => ({
  format: 'stepbylearn-path',
  version: 1,
  path: { id: 'p1', title: 'Learn Python', steps: [step('Basics', 'https://example.com/1'), step('Loops'), step('Functions', 'https://example.com/3')] },
  ...overrides,
});
const withSteps = (steps: unknown[]) => file({ path: { id: 'p1', title: 'Learn Python', steps } });

async function repo() {
  const r = new Repository(new MemoryStore(), 'dev');
  await r.load();
  return r;
}

const base = { startDate: '2026-12-21', daysOfWeek: [] as number[], color: '#3f4eb5' }; // A Monday.

/** What a day shows: its label and its resolved link. */
function shown(r: Repository, trackId: string, date: string) {
  const track = r.track(trackId);
  const session = track ? r.session(track, date) : null;
  return session && track ? { label: session.label, link: resolveLink(track, session) } : null;
}

describe('parsePathExport', () => {
  it.each([
    { name: 'a valid file', raw: file(), ok: true },
    { name: 'a title with surrounding spaces', raw: file({ path: { id: 'p1', title: '  Learn  ', steps: [step('A')] } }), ok: true },
    { name: 'exactly 200 steps', raw: withSteps(Array.from({ length: 200 }, (_, i) => step(`S${i}`))), ok: true },
    { name: 'a step title of 200 characters', raw: withSteps([step('x'.repeat(200))]), ok: true },
    { name: 'no steps', raw: withSteps([]), ok: false },
    { name: '201 steps', raw: withSteps(Array.from({ length: 201 }, (_, i) => step(`S${i}`))), ok: false },
    { name: 'a step title of 201 characters', raw: withSteps([step('x'.repeat(201))]), ok: false },
    { name: 'a blank step title', raw: withSteps([step('  ')]), ok: false },
    { name: 'another format', raw: file({ format: 'something-else' }), ok: false },
    { name: 'a newer version', raw: file({ version: 2 }), ok: false },
    { name: 'a javascript: link', raw: withSteps([step('A', 'javascript:alert(1)')]), ok: false },
    { name: 'a link that grows past 2000 characters once encoded', raw: withSteps([step('A', `https://example.com/${'ä'.repeat(700)}`)]), ok: false },
    { name: 'an id with a path separator', raw: file({ path: { id: '../x', title: 'T', steps: [step('A')] } }), ok: false },
    { name: 'an empty title', raw: file({ path: { id: 'p1', title: ' ', steps: [step('A')] } }), ok: false },
    { name: 'not an object', raw: 'text', ok: false },
    { name: 'null', raw: null, ok: false },
  ])('$name', ({ raw, ok }) => {
    if (ok) expect(parsePathExport(raw).path.steps.length).toBeGreaterThan(0);
    else expect(() => parsePathExport(raw)).toThrow(ImportError);
  });

  it('turns control and direction-changing characters in titles into spaces', () => {
    const raw = file({ path: { id: 'p1', title: 'Learn\u202EPython\n', steps: [step('Part\tone')] } });
    const parsed = parsePathExport(raw).path;
    expect([parsed.title, parsed.steps[0]!.title]).toEqual(['Learn Python', 'Part one']);
  });
});

describe('pathChanges', () => {
  it.each([
    { name: 'the same file', raw: file(), want: { added: 0, removed: 0, changed: 0 } },
    { name: 'a step whose link moved', raw: withSteps([step('Basics', 'https://example.org/1'), step('Loops'), step('Functions', 'https://example.com/3')]), want: { added: 0, removed: 0, changed: 1 } },
    { name: 'more steps', raw: withSteps([...file().path.steps, step('Classes')]), want: { added: 1, removed: 0, changed: 0 } },
    { name: 'fewer steps', raw: withSteps([step('Start')]), want: { added: 0, removed: 2, changed: 1 } },
  ])('counts what $name would change', async ({ raw, want }) => {
    const r = await repo();
    const track = await importPath(r, parsePathExport(file()), base);
    expect(pathChanges(track, parsePathExport(raw))).toEqual({ currentTitle: 'Learn Python', ...want });
  });
});

describe('importPath', () => {
  it('shows each step under its own name with its own link, one step per session', async () => {
    const r = await repo();
    const track = await importPath(r, parsePathExport(file()), base);

    expect(track.id).toBe(pathTrackId('p1'));
    expect(track.title).toBe('Learn Python');
    expect(['2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24'].map((d) => shown(r, track.id, d))).toEqual([
      { label: 'Basics', link: 'https://example.com/1' },
      { label: 'Loops', link: null },
      { label: 'Functions', link: 'https://example.com/3' },
      null,
    ]);
  });

  it('writes nothing but the track', async () => {
    const r = await repo();
    await importPath(r, parsePathExport(file()), base);

    expect(r.docNames()).toEqual(['tracks']);
  });

  it('puts sessions only on the chosen weekdays', async () => {
    const r = await repo();
    // Monday and Wednesday: Mon 21, Wed 23, Mon 28.
    const track = await importPath(r, parsePathExport(file()), { ...base, daysOfWeek: [3, 1, 1] });

    expect(shown(r, track.id, '2026-12-21')?.label).toBe('Basics');
    expect(shown(r, track.id, '2026-12-22')).toBeNull();
    expect(shown(r, track.id, '2026-12-28')?.label).toBe('Functions');
  });

  it.each([
    { name: 'moving the start date', edit: { startDate: '2026-12-22' }, date: '2026-12-22' },
    { name: 'studying on other weekdays', edit: { recurrence: { type: 'weekly' as const, daysOfWeek: [2] } }, date: '2026-12-22' },
    { name: 'pacing by completion', edit: { advance: 'completion' as const }, date: '2026-12-21' },
  ])('keeps a step\u2019s name and link together after $name', async ({ edit, date }) => {
    const r = await repo();
    const track = await importPath(r, parsePathExport(file()), base);
    if (track.schedule.kind !== 'sequential') throw new Error('expected a sequential schedule');

    await r.saveTrack({ ...track, schedule: { ...track.schedule, ...edit } });

    expect(shown(r, track.id, date)).toEqual({ label: 'Basics', link: 'https://example.com/1' });
  });

  it('keeps the steps when the track is saved again with a form that has no field for them', async () => {
    const r = await repo();
    const track = await importPath(r, parsePathExport(file()), base);
    const { steps: _steps, ...withoutSteps } = track;

    const saved = await r.saveTrack({ ...withoutSteps, steps: r.track(track.id)?.steps });

    expect(saved.steps).toHaveLength(3);
  });

  it('prefers a link the person attached to a day over the step\u2019s own', async () => {
    const r = await repo();
    const track = await importPath(r, parsePathExport(file()), base);
    await r.setSessionLink(track.id, '2026-12-21', 'https://mine.example/x');

    expect(shown(r, track.id, '2026-12-21')?.link).toBe('https://mine.example/x');
  });

  describe('importing the same path again', () => {
    it('updates the steps and keeps the schedule, colour, link settings and progress', async () => {
      const r = await repo();
      const first = await importPath(r, parsePathExport(file()), base);
      if (first.schedule.kind !== 'sequential') throw new Error('expected a sequential schedule');
      await r.saveTrack({ ...first, link: { provider: 'template', urlTemplate: 'https://t.example/{sessionIndex}' }, schedule: { ...first.schedule, advance: 'completion' } });
      await r.setDone(first.id, '2026-12-21', true);
      await r.setSessionLink(first.id, '2026-12-22', 'https://mine.example/x');

      const again = await importPath(r, parsePathExport(file({ path: { id: 'p1', title: 'Learn Python 2', steps: [step('One', 'https://example.com/new'), step('Two')] } })), {
        ...base,
        startDate: '2027-01-04',
        color: '#b83232',
      });

      expect(r.tracks()).toHaveLength(1);
      expect(again.title).toBe('Learn Python 2');
      expect(again.color).toBe('#3f4eb5');
      expect(again.link).toEqual({ provider: 'template', urlTemplate: 'https://t.example/{sessionIndex}' });
      expect(again.schedule).toMatchObject({ kind: 'sequential', startDate: '2026-12-21', totalUnits: 2, advance: 'completion' });
      expect(r.isDone(again.id, '2026-12-21')).toBe(true);
      expect(r.progress(again.id, '2026-12-22')?.link).toBe('https://mine.example/x');
      expect(sessionOn(again, '2026-12-21')?.label).toBe('One');
    });

    it('takes the schedule from the form when the earlier track is no longer a sequential plan', async () => {
      const r = await repo();
      const first = await importPath(r, parsePathExport(file()), base);
      await r.saveTrack({ ...first, schedule: { kind: 'freeform', startDate: '2026-12-21', recurrence: { type: 'daily' } } });
      expect(updatablePathTrack(r, 'p1')).toBeUndefined();

      const again = await importPath(r, parsePathExport(file()), { ...base, startDate: '2027-01-04' });

      expect(again.schedule).toMatchObject({ kind: 'sequential', startDate: '2027-01-04' });
    });

    it('cannot be updated in place when the path was never imported', async () => {
      expect(updatablePathTrack(await repo(), 'p1')).toBeUndefined();
    });
  });

  it.each([
    { name: 'plain text', title: 'x'.repeat(130), expected: 'x'.repeat(120) },
    { name: 'text whose 120th unit would split an emoji', title: `${'x'.repeat(119)}😀`, expected: 'x'.repeat(119) },
    { name: 'a title that fits', title: 'x'.repeat(120), expected: 'x'.repeat(120) },
  ])('cuts a long title without splitting a character: $name', async ({ title, expected }) => {
    const r = await repo();
    const track = await importPath(r, parsePathExport(file({ path: { id: 'p1', title, steps: [step('A')] } })), base);

    expect(track.title).toBe(expected);
  });

  it.each([
    { duration: '45 minutes', minutes: 45 },
    { duration: '90 min', minutes: 90 },
    { duration: 'about an hour', minutes: undefined },
    { duration: '9999 minutes', minutes: undefined },
  ])('reads the session length from "$duration"', async ({ duration, minutes }) => {
    const r = await repo();
    const track = await importPath(r, parsePathExport(withSteps([{ title: 'S', duration }])), base);

    expect(track.sessionMinutes).toBe(minutes);
  });

  it.each([
    { name: 'a weekday that does not exist', options: { ...base, daysOfWeek: [9] } },
    { name: 'a start date that is not a date', options: { ...base, startDate: 'tomorrow' } },
    { name: 'an empty start date', options: { ...base, startDate: '' } },
  ])('refuses $name and creates nothing', async ({ options }) => {
    const r = await repo();

    await expect(importPath(r, parsePathExport(file()), options)).rejects.toThrow(ImportError);
    expect(r.tracks()).toHaveLength(0);
  });
});

describe('tracks with steps and the document version', () => {
  it('is written at the steps version, which an older app refuses instead of dropping the steps', async () => {
    const r = await repo();
    await importPath(r, parsePathExport(file()), base);

    const doc = r.getDoc('tracks');

    expect(doc.schemaVersion).toBe(TRACK_STEPS_SCHEMA_VERSION);
    expect(parseDoc('tracks', doc).records[pathTrackId('p1')]).toMatchObject({ steps: [{ title: 'Basics' }, { title: 'Loops' }, { title: 'Functions' }] });
    expect(() => parseDoc('tracks', { ...doc, schemaVersion: TRACK_REVIEWS_SCHEMA_VERSION + 1 })).toThrow(SchemaTooNewError);
  });

  it('leaves a document of tracks without steps at its old version, and still reads it', async () => {
    const r = await repo();
    await r.saveTrack({ title: 'Plain', color: '#3f4eb5', schedule: { kind: 'fixedCycle', cycle: 'dafYomi' }, link: { provider: 'builtin' }, reminders: [], archived: false });

    expect(r.getDoc('tracks').schemaVersion).toBe(1);
    expect(parseDoc('tracks', r.getDoc('tracks')).records).not.toEqual({});
  });
});
