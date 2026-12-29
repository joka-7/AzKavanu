import { describe, expect, it } from 'vitest';
import {
  GroupManager,
  MemoryGroupFiles,
  MemoryStore,
  PartsTakenError,
  Repository,
  SIYUM_GROUP_SCHEMA_VERSION,
  WebCryptoSealer,
  WebCryptoSigner,
  addDays,
  givenWith,
  parseGroupDoc,
  partHolders,
  partState,
  partsLearned,
  planToEdit,
  replan,
  runsOf,
  scopeParts,
  siyumOrders,
  siyumSchedule,
  siyumSections,
  unitsOfRun,
  type SequentialSchedule,
  type Siyum,
} from '../src';

const TODAY = '2026-11-12';
const at = (ms: number) => `${String(ms).padStart(15, '0')}-00000-dev`;
const berakhot: Siyum = { curriculum: 'mishnah', scope: [{ from: 1, to: 9 }] };
const PLAN = { title: 'Berakhot', color: '#27408b', unitsPerSession: 5 };

describe('siyumSections', () => {
  it('numbers the chapters of the Mishnah through its tractates', () => {
    const sections = siyumSections('mishnah');
    const [first, second] = sections;

    expect(sections).toHaveLength(63);
    expect(sections.at(-1)!.to).toBe(525);
    expect(first).toMatchObject({ name: 'Berakhot', from: 1, to: 9 });
    expect(first!.parts[0]).toEqual({ number: 1, ref: '1', refHe: 'א', firstUnit: 1, lastUnit: 5 });
    expect(second).toMatchObject({ name: 'Peah', from: 10, to: 17 });
  });

  it.each([
    ['talmud', 2711],
    ['tanakh', 929],
    ['rambam', 1000],
  ] as const)('takes %s by its own units', (text, atLeast) => {
    const parts = siyumSections(text).flatMap((s) => s.parts);
    expect(parts.length).toBeGreaterThanOrEqual(atLeast - 20);
    expect(parts.every((p, i) => p.number === i + 1 && p.firstUnit === i + 1 && p.lastUnit === i + 1)).toBe(true);
  });

  it.each([
    ['mishnah', ['0 Berakhot-Bikkurim', '1 Shabbat-Chagigah', '2 Yevamot-Kiddushin', '3 Bava Kamma-Horayot', '4 Zevachim-Kinnim', '5 Kelim-Oktzin']],
    ['talmud', ['0 Berachot-Berachot', '1 Shabbat-Chagigah', '2 Yevamot-Kiddushin', '3 Baba Kamma-Horayot', '4 Zevachim-Midot', '5 Niddah-Niddah']],
    ['yerushalmi', ['0 Berakhot-Bikkurim', '1 Shabbat-Moed Katan', '2 Yevamot-Kiddushin', '3 Bava Kamma-Horayot', '5 Niddah-Niddah']],
    ['tanakh', []],
  ] as const)('groups the tractates of %s into its orders', (text, expected) => {
    const sections = siyumSections(text);
    expect(siyumOrders(text).map((o) => `${o.order} ${sections[o.from]!.name}-${sections[o.to]!.name}`)).toEqual(expected);
  });
});

describe('runs of parts', () => {
  it.each([
    [[], []],
    [[3, 1, 2, 2], [{ from: 1, to: 3 }]],
    [[1, 3, 4], [{ from: 1, to: 1 }, { from: 3, to: 4 }]],
  ])('runsOf %j', (numbers, runs) => {
    expect(runsOf(numbers)).toEqual(runs);
  });

  it.each([
    ['taken', [{ from: 1, to: 1, learned: false }, { from: 2, to: 3, learned: false }, { from: 4, to: 5, learned: false }]],
    ['learned', [{ from: 1, to: 1, learned: false }, { from: 2, to: 3, learned: true }, { from: 4, to: 5, learned: false }]],
    ['free', [{ from: 1, to: 1, learned: false }, { from: 4, to: 5, learned: false }]],
  ] as const)('givenWith sets only the run to %s', (state, expected) => {
    expect(givenWith([{ from: 1, to: 5, learned: false }], { from: 2, to: 3 }, state)).toEqual(expected);
  });

  it('leaves out parts the text does not have, and counts a repeated one once', () => {
    expect(scopeParts({ curriculum: 'mishnah', scope: [{ from: 524, to: 530 }, { from: 525, to: 525 }] })).toEqual([524, 525]);
    expect(unitsOfRun('mishnah', { from: 525, to: 526 })).toBeNull();
  });
});

describe('partHolders', () => {
  it('gives a part taken twice to whoever took it first, and passes over a released run', () => {
    const takes = [
      { key: 'b', takes: [{ from: 1, to: 3, at: at(1), learned: 0 }, { from: 5, to: 5, at: at(3), learned: 0 }] },
      { key: 'a', takes: [{ from: 3, to: 5, at: at(2), learned: 0 }] },
    ];
    const who = (siyum: Siyum) => [1, 2, 3, 4, 5].map((n) => partHolders(siyum, takes).get(n)?.key);

    expect(who(berakhot)).toEqual(['b', 'b', 'b', 'a', 'a']);
    expect(who({ ...berakhot, released: [at(2)] })).toEqual(['b', 'b', 'b', undefined, 'b']);
  });

  it('keeps what was learned of a released run, unless someone else has it by now', () => {
    const early = { key: 'a', takes: [{ from: 1, to: 9, at: at(1), learned: 6 }] };
    const states = (takes: { key: string; takes: { from: number; to: number; at: string; learned: number }[] }[]) => {
      const holders = partHolders({ ...berakhot, released: [at(1)] }, takes);
      return [1, 6, 7].map((n) => [partState(holders.get(n), n), holders.get(n)?.key]);
    };

    expect(states([early])).toEqual([['learned', 'a'], ['learned', 'a'], ['free', undefined]]);
    expect(states([early, { key: 'b', takes: [{ from: 6, to: 7, at: at(2), learned: 0 }] }])).toEqual([['learned', 'a'], ['taken', 'b'], ['taken', 'b']]);
  });
});

describe('partsLearned', () => {
  // Berakhot's chapters hold 5, 8, 6... mishnayot.
  it.each([
    [0, 0],
    [1, 1],
    [2, 1],
    [3, 2],
    [100, 3],
  ])('after %i days of five mishnayot, %i chapters are learned', (days, learned) => {
    const run = { from: 1, to: 3 };
    expect(partsLearned('mishnah', run, siyumSchedule('mishnah', run, 5, TODAY), Array.from({ length: days }, (_, i) => addDays(TODAY, i)))).toBe(learned);
  });
});

async function user(name: string, files: MemoryGroupFiles) {
  const store = new MemoryStore();
  const repo = new Repository(store, `dev_${name}`);
  await repo.load();
  await repo.setSetting('displayName', name);
  const groups = new GroupManager(repo, store, files, new WebCryptoSigner(store), () => TODAY, new WebCryptoSealer(store));
  await groups.load();
  return { repo, groups, siyum: () => groups.groups()[0]!.siyum! };
}

async function pair(how: { mode?: 'schedule' | 'progress'; visibility?: 'owner-only' } = {}) {
  const files = new MemoryGroupFiles();
  const dana = await user('Dana', files);
  const id = await dana.groups.createGroup({ name: 'For Grandpa', displayName: 'Dana', siyum: { ...berakhot, goal: '2026-12-31', dedication: 'In memory of Avraham' }, ...how });
  const { driveFileId: fileId, ownerKey } = dana.repo.memberships()[id]!;
  const eli = await user('Eli', files);
  await eli.groups.joinGroup({ fileId, displayName: 'Eli', trackId: null, ...(ownerKey ? { ownerKey } : {}) });
  await dana.groups.sync();
  return { files, dana, eli, id, fileId };
}
const states = (u: Awaited<ReturnType<typeof user>>) => u.siyum().parts.map((p) => (p.mine ? p.state.toUpperCase() : p.state));

describe('a group that finishes a text together', () => {
  it('takes chapters into a track of their own, and shows the others that they are taken and then learned', async () => {
    const { dana, eli, id } = await pair();

    await eli.groups.takeParts(id, { from: 1, to: 2 }, PLAN);
    await dana.groups.sync();

    const track = eli.repo.tracks()[0]!;
    expect(track).toMatchObject({ title: 'Berakhot', goal: { date: '2026-12-31', kind: 'finish' }, schedule: { curriculum: 'mishnah', startUnit: 1, totalUnits: 13, unitsPerSession: 5 } });
    expect(states(eli).slice(0, 3)).toEqual(['TAKEN', 'TAKEN', 'free']);
    expect(states(dana).slice(0, 3)).toEqual(['taken', 'taken', 'free']);
    expect(dana.siyum()).toMatchObject({ dedication: 'In memory of Avraham', takes: [{ from: 1, to: 2, displayName: 'Eli', isMe: false }] });

    await eli.repo.setDone(track.id, TODAY, true);
    await eli.groups.sync();
    await dana.groups.sync();
    expect(states(dana).slice(0, 3)).toEqual(['learned', 'taken', 'free']);

    await eli.repo.deleteTrack(track.id);
    await eli.groups.sync();
    await dana.groups.sync();
    expect(states(dana).slice(0, 3)).toEqual(['learned', 'taken', 'free']);
  });

  it('does not let a part be taken twice', async () => {
    const { dana, eli, id } = await pair();
    await dana.groups.takeParts(id, { from: 2, to: 2 }, PLAN);

    await expect(eli.groups.takeParts(id, { from: 1, to: 3 }, PLAN)).rejects.toThrow(PartsTakenError);
    await expect(eli.groups.takeParts(id, { from: 9, to: 10 }, PLAN)).rejects.toThrow(PartsTakenError);
    expect(eli.repo.tracks()).toEqual([]);
  });

  it('leaves a part two people took at once with the first, and lets the second keep the rest', async () => {
    const { files, dana, eli, id, fileId } = await pair();
    const before = await files.download(fileId);
    await dana.groups.takeParts(id, { from: 2, to: 2 }, PLAN);
    // Eli's device read the file before Dana's change reached it.
    await files.update(fileId, before);
    await eli.groups.takeParts(id, { from: 1, to: 3 }, PLAN);
    await dana.groups.sync();
    await eli.groups.sync();

    expect(states(dana).slice(0, 4)).toEqual(['taken', 'TAKEN', 'taken', 'free']);
    expect(eli.siyum().mine).toMatchObject([{ from: 1, to: 3, lost: [2] }]);

    await eli.groups.keepHeldParts(id, { from: 1, to: 3 }, { ...PLAN, titleOf: (r) => `Berakhot ${r.from}` });

    expect(eli.siyum().mine).toMatchObject([{ from: 1, to: 1, lost: [] }, { from: 3, to: 3, lost: [] }]);
    expect(eli.repo.tracks().map((x) => x.title).sort()).toEqual(['Berakhot 1', 'Berakhot 3']);
  });

  it('keeps what was already learned when a part of the run turns out to be taken', async () => {
    const { files, dana, eli, id, fileId } = await pair();
    const before = await files.download(fileId);
    await dana.groups.takeParts(id, { from: 3, to: 3 }, PLAN);
    await files.update(fileId, before);
    await eli.groups.takeParts(id, { from: 1, to: 4 }, PLAN);
    await eli.repo.setDone(eli.repo.tracks()[0]!.id, TODAY, true);
    await dana.groups.sync();
    await eli.groups.sync();

    await eli.groups.keepHeldParts(id, { from: 1, to: 4 }, { ...PLAN, titleOf: (r) => `Berakhot ${r.from}` });

    expect(eli.siyum().mine).toMatchObject([{ from: 1, to: 1, learned: 1 }, { from: 2, to: 2, learned: 0 }, { from: 4, to: 4, learned: 0 }]);
    expect(states(eli).slice(0, 4)).toEqual(['LEARNED', 'TAKEN', 'taken', 'TAKEN']);
  });

  it.each([{}, { visibility: 'owner-only' as const }])('keeps the parts a member learned before leaving, and frees the rest (%j)', async (how) => {
    const { dana, eli, id } = await pair(how);
    await eli.groups.takeParts(id, { from: 1, to: 3 }, PLAN);
    await eli.repo.setDone(eli.repo.tracks()[0]!.id, TODAY, true);

    await eli.groups.leaveGroup(id);
    await dana.groups.sync();

    expect(states(dana).slice(0, 3)).toEqual(['learned', 'free', 'free']);
    expect(dana.siyum().takes[0]!.displayName).toBeUndefined();
  });

  it('frees a part that is returned, whose holder leaves, or that the organizer releases', async () => {
    const { dana, eli, id } = await pair();
    await eli.groups.takeParts(id, { from: 1, to: 1 }, PLAN);
    await eli.groups.returnParts(id, { from: 1, to: 1 });
    expect(eli.repo.tracks()).toEqual([]);

    await eli.groups.takeParts(id, { from: 2, to: 2 }, PLAN);
    await dana.groups.sync();
    expect(states(dana).slice(0, 2)).toEqual(['free', 'taken']);
    await dana.groups.releaseMemberParts(id, dana.siyum().takes[0]!.at!);
    await eli.groups.sync();
    expect(states(dana)[1]).toBe('free');
    expect(eli.siyum().mine).toMatchObject([{ released: true, lost: [2] }]);
    await dana.groups.takeParts(id, { from: 2, to: 2 }, PLAN);
    expect(states(dana)[1]).toBe('TAKEN');

    await eli.groups.takeParts(id, { from: 3, to: 3 }, PLAN);
    await eli.groups.leaveGroup(id);
    await dana.groups.sync();
    expect(states(dana)[2]).toBe('free');
  });

  it('keeps the chapters already learned when the rest is given back or released', async () => {
    const { dana, eli, id } = await pair();
    const learnOne = async (run: { from: number; to: number }) => {
      await eli.groups.takeParts(id, run, PLAN);
      const track = eli.repo.tracks().find((x) => !x.archived)!;
      await eli.repo.setDone(track.id, TODAY, true);
      await eli.groups.sync();
      await dana.groups.sync();
    };
    // The first chapter has five mishnayot, a day at this pace.
    await learnOne({ from: 1, to: 3 });
    await eli.groups.returnParts(id, { from: 1, to: 3 });
    await dana.groups.sync();
    expect(states(eli).slice(0, 3)).toEqual(['LEARNED', 'free', 'free']);
    expect(states(dana).slice(0, 3)).toEqual(['learned', 'free', 'free']);

    // The fourth chapter has seven, so two days at this pace.
    await eli.groups.takeParts(id, { from: 4, to: 6 }, PLAN);
    const track = eli.repo.tracks().find((x) => !x.archived)!;
    for (const date of [TODAY, addDays(TODAY, 1)]) await eli.repo.setDone(track.id, date, true);
    await eli.groups.sync();
    await dana.groups.sync();
    await dana.groups.releaseMemberParts(id, dana.siyum().takes.find((x) => x.from === 4)!.at!);
    await eli.groups.sync();
    expect(states(dana).slice(0, 6)).toEqual(['learned', 'free', 'free', 'learned', 'free', 'free']);
    await eli.groups.returnParts(id, { from: 4, to: 6 });
    await dana.groups.sync();
    expect(states(dana).slice(0, 6)).toEqual(['learned', 'free', 'free', 'learned', 'free', 'free']);
    expect(eli.siyum().mine).toMatchObject([{ from: 1, to: 1, released: false }, { from: 4, to: 4, released: false }]);
  });

  it('does not call chapters learned because the pace of their track went up', async () => {
    const { dana, eli, id } = await pair();
    await eli.groups.takeParts(id, { from: 1, to: 3 }, { ...PLAN, unitsPerSession: 1 });
    const track = eli.repo.tracks()[0]!;
    const done = Array.from({ length: 4 }, (_, i) => addDays(TODAY, i));
    for (const date of done) await eli.repo.setDone(track.id, date, true);
    const schedule = track.schedule as SequentialSchedule;
    const opened = planToEdit(schedule, done, addDays(TODAY, 4));
    await eli.repo.saveTrack({ ...track, schedule: replan(schedule, opened, { ...opened, unitsPerSession: 5 }, done, addDays(TODAY, 4)) });
    await eli.groups.sync();
    await dana.groups.sync();
    expect(states(dana).slice(0, 3)).toEqual(['taken', 'taken', 'taken']);
  });

  it('names the group of a track that studies a part taken there', async () => {
    const { eli, id } = await pair();
    await eli.groups.takeParts(id, { from: 1, to: 1 }, PLAN);
    expect(eli.groups.groupsDividedBy(eli.repo.tracks()[0]!.id)).toEqual(['For Grandpa']);
    expect(eli.groups.groupsDividedBy('other')).toEqual([]);
  });

  it('counts parts as learned when their holder says so, and takes it back', async () => {
    const { dana, eli, id } = await pair();
    await eli.groups.takeParts(id, { from: 1, to: 2 }, PLAN);

    await eli.groups.setPartsFinished(id, { from: 1, to: 2 }, true);
    await dana.groups.sync();
    expect(states(dana).slice(0, 2)).toEqual(['learned', 'learned']);

    await eli.groups.setPartsFinished(id, { from: 1, to: 2 }, false);
    await dana.groups.sync();
    expect(states(dana).slice(0, 2)).toEqual(['taken', 'taken']);
  });

  it('shows who took a part only to the organizer of an owner-only group, and keeps the name out of the file', async () => {
    const { files, dana, eli, id, fileId } = await pair({ visibility: 'owner-only' });
    await eli.groups.takeParts(id, { from: 1, to: 1 }, PLAN);
    await dana.groups.takeParts(id, { from: 2, to: 2 }, PLAN);
    await eli.groups.sync();

    expect(dana.siyum().takes.map((x) => x.displayName)).toEqual(['Eli', 'Dana']);
    expect(states(eli).slice(0, 3)).toEqual(['TAKEN', 'taken', 'free']);
    expect(eli.siyum().takes.map((x) => x.displayName)).toEqual(['Eli', undefined]);
    const text = JSON.stringify(await files.download(fileId));
    expect(text).not.toContain('"Eli"');
    expect(text).not.toContain('"Dana"');
  });

  it('lets the organizer divide a schedule-only group, whose members write nothing', async () => {
    const { files, dana, eli, id, fileId } = await pair({ mode: 'schedule' });
    await dana.groups.setGiven(id, { from: 1, to: 3 }, 'taken');
    const written = JSON.stringify(await files.download(fileId));

    await expect(eli.groups.takeParts(id, { from: 4, to: 4 }, PLAN)).rejects.toThrow(PartsTakenError);
    await eli.groups.takeParts(id, { from: 1, to: 1 }, PLAN);
    await eli.repo.setDone(eli.repo.tracks()[0]!.id, TODAY, true);
    await eli.groups.sync();

    expect(states(eli).slice(0, 4)).toEqual(['TAKEN', 'taken', 'taken', 'free']);
    expect(eli.siyum().mine).toMatchObject([{ from: 1, to: 1, learned: 1 }]);
    expect(JSON.stringify(await files.download(fileId))).toBe(written);

    await dana.groups.setGiven(id, { from: 1, to: 1 }, 'learned');
    await dana.groups.setGiven(id, { from: 3, to: 3 }, 'free');
    expect(states(dana).slice(0, 4)).toEqual(['learned', 'taken', 'free', 'free']);
    await expect(eli.groups.setGiven(id, { from: 4, to: 4 }, 'taken')).rejects.toThrow('Only the owner');
  });

  it('changes or clears the target and the dedication', async () => {
    const { dana, eli, id } = await pair();
    await dana.groups.updateSiyum(id, { goal: '', dedication: ' For a recovery ' });
    await eli.groups.sync();
    expect(eli.siyum()).toMatchObject({ dedication: 'For a recovery' });
    expect(eli.siyum().goal).toBeUndefined();
  });

  it('is written at a version older apps refuse, and refuses runs that ask for endless work', async () => {
    const { files, fileId } = await pair();
    const raw = (await files.download(fileId)) as { schemaVersion: number; records: Record<string, Record<string, unknown>> };
    expect(raw.schemaVersion).toBe(SIYUM_GROUP_SCHEMA_VERSION);
    expect(() => parseGroupDoc({ ...raw, schemaVersion: SIYUM_GROUP_SCHEMA_VERSION - 1 })).toThrow('written at the version');
    const scoped = (scope: unknown) => ({ ...raw, records: { ...raw.records, meta: { ...raw.records.meta, siyum: { curriculum: 'mishnah', scope } } } });
    for (const scope of [[], [{ from: 3, to: 1 }], [{ from: 1, to: 1e9 }], Array.from({ length: 10 }, () => ({ from: 1, to: 3000 }))]) expect(() => parseGroupDoc(scoped(scope))).toThrow();
  });
});
