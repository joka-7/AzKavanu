import { describe, expect, it } from 'vitest';
import { ImportError, MemoryStore, Repository, importPath, parsePathExport, pathTrackId, sessionOn } from '../src';

const step = (n: number, url?: string) => ({ title: `Step ${n}`, ...(url ? { url } : {}) });
const file = (overrides: Record<string, unknown> = {}) => ({
  format: 'stepbylearn-path',
  version: 1,
  path: { id: 'p1', title: 'Learn Python', steps: [step(1, 'https://example.com/1'), step(2), step(3, 'https://example.com/3')] },
  ...overrides,
});
const withSteps = (steps: unknown[]) => file({ path: { id: 'p1', title: 'Learn Python', steps } });

async function repo() {
  const r = new Repository(new MemoryStore(), 'dev');
  await r.load();
  return r;
}

describe('parsePathExport', () => {
  it.each([
    { name: 'a valid file', raw: file(), ok: true },
    { name: 'a title with surrounding spaces', raw: file({ path: { id: 'p1', title: '  Learn  ', steps: [step(1)] } }), ok: true },
    { name: 'exactly 200 steps', raw: withSteps(Array.from({ length: 200 }, (_, i) => step(i + 1))), ok: true },
    { name: 'no steps', raw: withSteps([]), ok: false },
    { name: '201 steps', raw: withSteps(Array.from({ length: 201 }, (_, i) => step(i + 1))), ok: false },
    { name: 'another format', raw: file({ format: 'something-else' }), ok: false },
    { name: 'a newer version', raw: file({ version: 2 }), ok: false },
    { name: 'a javascript: link', raw: withSteps([step(1, 'javascript:alert(1)')]), ok: false },
    { name: 'a link that grows past 2000 characters once encoded', raw: withSteps([step(1, `https://example.com/${'ä'.repeat(700)}`)]), ok: false },
    { name: 'an id with a path separator', raw: file({ path: { id: '../x', title: 'T', steps: [step(1)] } }), ok: false },
    { name: 'an empty title', raw: file({ path: { id: 'p1', title: ' ', steps: [step(1)] } }), ok: false },
    { name: 'not an object', raw: 'text', ok: false },
    { name: 'null', raw: null, ok: false },
  ])('$name', ({ raw, ok }) => {
    if (ok) expect(parsePathExport(raw).path.steps.length).toBeGreaterThan(0);
    else expect(() => parsePathExport(raw)).toThrow(ImportError);
  });
});

describe('importPath', () => {
  const base = { startDate: '2026-12-21', daysOfWeek: [] as number[], color: '#3f4eb5' }; // A Monday.

  it('makes one session per step and attaches each step\u2019s link to its day', async () => {
    const r = await repo();
    const track = await importPath(r, parsePathExport(file()), base);

    expect(track.id).toBe(pathTrackId('p1'));
    expect(track.title).toBe('Learn Python');
    const labels = ['2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24'].map((d) => sessionOn(track, d)?.label ?? null);
    expect(labels).toEqual(['Step 1', 'Step 2', 'Step 3', null]);
    expect(r.session(track, '2026-12-21')?.customUrl).toBe('https://example.com/1');
    expect(r.session(track, '2026-12-22')?.customUrl).toBeUndefined();
    expect(r.session(track, '2026-12-23')?.customUrl).toBe('https://example.com/3');
  });

  it('puts sessions only on the chosen weekdays', async () => {
    const r = await repo();
    // Monday and Wednesday: Mon 21, Wed 23, Mon 28.
    const track = await importPath(r, parsePathExport(file()), { ...base, daysOfWeek: [3, 1, 1] });

    expect(r.session(track, '2026-12-21')?.customUrl).toBe('https://example.com/1');
    expect(r.session(track, '2026-12-22')).toBeNull();
    expect(r.session(track, '2026-12-28')?.customUrl).toBe('https://example.com/3');
  });

  it('keeps progress, schedule and colour when the same path is imported again', async () => {
    const r = await repo();
    const first = await importPath(r, parsePathExport(file()), base);
    await r.setDone(first.id, '2026-12-21', true);

    const again = await importPath(r, parsePathExport(file({ path: { id: 'p1', title: 'Learn Python 2', steps: [step(1, 'https://example.com/new'), step(2)] } })), {
      ...base,
      startDate: '2027-01-04',
      color: '#b83232',
    });

    expect(r.tracks()).toHaveLength(1);
    expect(again.title).toBe('Learn Python 2');
    expect(again.color).toBe('#3f4eb5');
    expect(again.schedule).toMatchObject({ kind: 'sequential', startDate: '2026-12-21', totalUnits: 2 });
    expect(r.isDone(again.id, '2026-12-21')).toBe(true);
    expect(r.session(again, '2026-12-21')?.customUrl).toBe('https://example.com/new');
  });

  it('removes the links of steps a newer version of the path no longer has', async () => {
    const r = await repo();
    const first = await importPath(r, parsePathExport(file()), base);
    await importPath(r, parsePathExport(withSteps([step(1)])), base);

    expect(r.progress(first.id, '2026-12-23')?.link).toBeUndefined();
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

  it('refuses a weekday that does not exist and creates nothing', async () => {
    const r = await repo();

    await expect(importPath(r, parsePathExport(file()), { ...base, daysOfWeek: [9] })).rejects.toThrow(ImportError);
    expect(r.tracks()).toHaveLength(0);
  });
});
