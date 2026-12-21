import { describe, expect, it } from 'vitest';
import {
  GroupManager,
  MEETING_GROUP_SCHEMA_VERSION,
  MEETING_POLL_SCHEMA_VERSION,
  RECURRING_MEETING_SCHEMA_VERSION,
  CALL_LINK_GROUP_SCHEMA_VERSION,
  MAX_MEETING_OPTIONS,
  MemoryGroupFiles,
  MemoryStore,
  Repository,
  SchemaTooNewError,
  WebCryptoSealer,
  WebCryptoSigner,
  formatHlc,
  parseGroupDoc,
  APPROVAL_GROUP_SCHEMA_VERSION,
} from '../src';

const TODAY = '2026-11-12';
const MEETING = {
  name: 'Study evening',
  displayName: 'Dana',
  startsAt: '2026-11-20T19:30',
  timeZone: 'Asia/Jerusalem',
  durationMinutes: 90,
  where: 'https://meet.example/abc',
  note: 'Bring Bava Metzia',
};

async function user(name: string, files: MemoryGroupFiles) {
  const store = new MemoryStore();
  const repo = new Repository(store, `dev_${name}`);
  await repo.load();
  await repo.setSetting('displayName', name);
  const groups = new GroupManager(repo, store, files, new WebCryptoSigner(store), () => TODAY, new WebCryptoSealer(store));
  await groups.load();
  return { repo, groups };
}

async function setup() {
  const files = new MemoryGroupFiles();
  const dana = await user('Dana', files);
  const groupId = await dana.groups.createMeeting(MEETING);
  const fileId = dana.repo.memberships()[groupId]!.driveFileId;
  return { files, dana, groupId, fileId };
}

async function withEli() {
  const base = await setup();
  const eli = await user('Eli', base.files);
  await eli.groups.joinGroup({ fileId: base.fileId, displayName: 'Eli', trackId: null });
  await base.dana.groups.sync();
  const rsvpOf = (who: { groups: GroupManager }, name: string) => who.groups.groups()[0]!.members.find((m) => m.displayName === name)?.rsvp;
  return { ...base, eli, rsvpOf };
}

describe('GroupManager.createMeeting', () => {
  it('makes a signed group the owner sees as a meeting, with no study track behind it', async () => {
    const { dana, groupId, fileId, files } = await setup();

    const view = dana.groups.groups()[0]!;
    expect(view).toMatchObject({ id: groupId, name: 'Study evening', role: 'owner', signed: true });
    expect(view.meeting).toEqual({
      startsAt: '2026-11-20T19:30',
      timeZone: 'Asia/Jerusalem',
      durationMinutes: 90,
      where: 'https://meet.example/abc',
      note: 'Bring Bava Metzia',
    });
    expect(dana.repo.tracks()).toHaveLength(0);
    expect(((await files.download(fileId)) as { schemaVersion: number }).schemaVersion).toBe(MEETING_GROUP_SCHEMA_VERSION);
  });

  it.each([
    { name: 'an empty name', patch: { name: '  ' } },
    { name: 'a start that is not a local date and time', patch: { startsAt: '2026-11-20' } },
    { name: 'a start with an impossible hour', patch: { startsAt: '2026-11-20T25:00' } },
    { name: 'a date that does not exist', patch: { startsAt: '2026-02-31T10:00' } },
    { name: 'an unknown time zone', patch: { timeZone: 'Mars/Olympus' } },
    { name: 'a zero duration', patch: { durationMinutes: 0 } },
    { name: 'a duration over a day', patch: { durationMinutes: 1441 } },
  ])('refuses $name and writes nothing', async ({ patch }) => {
    const files = new MemoryGroupFiles();
    const dana = await user('Dana', files);

    await expect(dana.groups.createMeeting({ ...MEETING, ...patch })).rejects.toThrow();

    expect(dana.groups.groups()).toHaveLength(0);
    expect(files.files.size).toBe(0);
  });
});

describe('GroupManager.joinGroup on a meeting', () => {
  it('shows the joiner the meeting, adopts no track, and starts with no answer from anyone', async () => {
    const { eli, rsvpOf } = await withEli();

    const view = eli.groups.groups()[0]!;
    expect(view.meeting).toMatchObject({ startsAt: '2026-11-20T19:30', durationMinutes: 90 });
    expect(eli.repo.tracks()).toHaveLength(0);
    expect(rsvpOf(eli, 'Dana')).toBeUndefined();
    expect(rsvpOf(eli, 'Eli')).toBeUndefined();
  });
});

describe('GroupManager.setRsvp', () => {
  it.each(['yes', 'no', 'maybe'] as const)('lets the others see a %s after they sync', async (answer) => {
    const { dana, eli, rsvpOf } = await withEli();

    await eli.groups.setRsvp(eli.groups.groups()[0]!.id, answer);
    await dana.groups.sync();

    expect(rsvpOf(dana, 'Eli')).toBe(answer);
    expect(rsvpOf(eli, 'Eli')).toBe(answer);
  });

  it('replaces an earlier answer', async () => {
    const { dana, eli, rsvpOf } = await withEli();
    const id = eli.groups.groups()[0]!.id;

    await eli.groups.setRsvp(id, 'yes');
    await eli.groups.setRsvp(id, 'no');
    await dana.groups.sync();

    expect(rsvpOf(dana, 'Eli')).toBe('no');
  });

  it('refuses an answer that is not yes, no or maybe', async () => {
    const { eli } = await withEli();

    await expect(eli.groups.setRsvp(eli.groups.groups()[0]!.id, 'probably' as never)).rejects.toThrow();
  });

  it('refuses a group that is not a meeting', async () => {
    const files = new MemoryGroupFiles();
    const dana = await user('Dana', files);
    const track = await dana.repo.saveTrack({ title: 'Daf', color: '#27408b', schedule: { kind: 'fixedCycle', cycle: 'dafYomi' }, link: { provider: 'builtin' }, reminders: [], archived: false });
    const groupId = await dana.groups.createGroup({ name: 'Daf', displayName: 'Dana', trackId: track.id });

    await expect(dana.groups.setRsvp(groupId, 'yes')).rejects.toThrow();
  });

  it('ignores an answer another member edited into someone else\'s section, and puts the real one back', async () => {
    const { dana, eli, files, fileId, rsvpOf } = await withEli();
    await dana.groups.setRsvp(dana.groups.groups()[0]!.id, 'yes');
    await eli.groups.sync();
    const content = (await files.download(fileId)) as { records: Record<string, { rsvp?: string }> };
    const danaKey = `member:${dana.repo.memberships()[dana.groups.groups()[0]!.id]!.memberId}`;
    content.records[danaKey]!.rsvp = 'no';
    await files.update(fileId, content);

    await dana.groups.sync();

    expect(rsvpOf(dana, 'Dana')).toBe('yes');
    expect(((await files.download(fileId)) as typeof content).records[danaKey]!.rsvp).toBe('yes');
  });

  it('keeps both answers when two members answer against stale copies of the file', async () => {
    const { dana, eli, rsvpOf } = await withEli();

    await Promise.all([dana.groups.setRsvp(dana.groups.groups()[0]!.id, 'yes'), eli.groups.setRsvp(eli.groups.groups()[0]!.id, 'no')]);
    await dana.groups.sync();
    await eli.groups.sync();
    await dana.groups.sync();

    expect([rsvpOf(dana, 'Dana'), rsvpOf(dana, 'Eli')]).toEqual(['yes', 'no']);
    expect([rsvpOf(eli, 'Dana'), rsvpOf(eli, 'Eli')]).toEqual(['yes', 'no']);
  });
});

describe('GroupManager.updateMeeting', () => {
  it('lets the owner move the meeting and members see the new time after they sync', async () => {
    const { dana, eli } = await withEli();

    await dana.groups.updateMeeting(dana.groups.groups()[0]!.id, { startsAt: '2026-11-21T20:00', where: 'Beit Midrash' });
    await eli.groups.sync();

    expect(eli.groups.groups()[0]!.meeting).toMatchObject({ startsAt: '2026-11-21T20:00', where: 'Beit Midrash', durationMinutes: 90 });
  });

  it('is for the owner only', async () => {
    const { eli } = await withEli();

    await expect(eli.groups.updateMeeting(eli.groups.groups()[0]!.id, { startsAt: '2026-11-21T20:00' })).rejects.toThrow();
  });

  it('refuses a start that is not a local date and time, and leaves the meeting as it was', async () => {
    const { dana } = await setup();
    const id = dana.groups.groups()[0]!.id;

    await expect(dana.groups.updateMeeting(id, { startsAt: 'tomorrow' })).rejects.toThrow();

    expect(dana.groups.groups()[0]!.meeting!.startsAt).toBe('2026-11-20T19:30');
  });
});

describe('meeting group files', () => {
  const doc = (schemaVersion: number, meeting: Record<string, unknown> | undefined) => ({
    schemaVersion,
    records: {
      meta: {
        kind: 'meta',
        id: 'g_1',
        name: 'Evening',
        mode: 'progress',
        ...(meeting ? { meeting } : {}),
        hlc: formatHlc(1, 0, 'n'),
      },
    },
  });
  const valid = { startsAt: '2026-11-20T19:30', timeZone: 'Asia/Jerusalem', durationMinutes: 60 };

  it('reads a meeting file at the meeting version', () => {
    expect(parseGroupDoc(doc(MEETING_GROUP_SCHEMA_VERSION, valid)).records.meta).toMatchObject({ meeting: valid });
  });

  it('refuses a file newer than the poll version', () => {
    expect(() => parseGroupDoc(doc(CALL_LINK_GROUP_SCHEMA_VERSION + 1, valid))).toThrow(SchemaTooNewError);
  });

  it.each([
    { name: 'a start without a time', meeting: { ...valid, startsAt: '2026-11-20' } },
    { name: 'a date that does not exist', meeting: { ...valid, startsAt: '2026-02-31T10:00' } },
    { name: 'a duration of zero', meeting: { ...valid, durationMinutes: 0 } },
    { name: 'a place longer than allowed', meeting: { ...valid, where: 'x'.repeat(301) } },
  ])('rejects $name written by another member', ({ meeting }) => {
    expect(() => parseGroupDoc(doc(MEETING_GROUP_SCHEMA_VERSION, meeting))).toThrow();
  });
});

const OPTIONS = ['2026-11-20T19:30', '2026-11-21T20:00', '2026-11-22T18:00'];
const POLL = { ...MEETING, options: OPTIONS };

async function pollWithEli() {
  const files = new MemoryGroupFiles();
  const dana = await user('Dana', files);
  const groupId = await dana.groups.createMeeting(POLL);
  const fileId = dana.repo.memberships()[groupId]!.driveFileId;
  const eli = await user('Eli', files);
  await eli.groups.joinGroup({ fileId, displayName: 'Eli', trackId: null });
  await dana.groups.sync();
  const optionIds = dana.groups.groups()[0]!.meeting!.options!.map((o) => o.id);
  const votesOf = (who: { groups: GroupManager }, name: string) => who.groups.groups()[0]!.members.find((m) => m.displayName === name)?.votes;
  return { files, dana, eli, groupId, fileId, optionIds, votesOf };
}

describe('GroupManager.createMeeting with several times', () => {
  it('writes the options at the poll version and has no chosen time yet', async () => {
    const { dana, fileId, files } = await pollWithEli();

    const meeting = dana.groups.groups()[0]!.meeting!;
    expect(meeting.options!.map((o) => o.startsAt)).toEqual(OPTIONS);
    expect(meeting.chosen).toBeUndefined();
    expect(meeting.startsAt).toBe(OPTIONS[0]);
    expect(((await files.download(fileId)) as { schemaVersion: number }).schemaVersion).toBe(MEETING_POLL_SCHEMA_VERSION);
  });

  it.each([
    { name: 'a single option', options: [OPTIONS[0]!] },
    { name: 'more options than allowed', options: Array.from({ length: MAX_MEETING_OPTIONS + 1 }, (_, i) => `2026-11-${String(10 + i).padStart(2, '0')}T19:00`) },
    { name: 'the same time twice', options: [OPTIONS[0]!, OPTIONS[0]!] },
    { name: 'an option that is not a local date and time', options: [OPTIONS[0]!, 'tomorrow'] },
  ])('refuses $name and writes nothing', async ({ options }) => {
    const files = new MemoryGroupFiles();
    const dana = await user('Dana', files);

    await expect(dana.groups.createMeeting({ ...MEETING, options })).rejects.toThrow();

    expect(dana.groups.groups()).toHaveLength(0);
  });
});

describe('GroupManager.setVote', () => {
  it.each(['yes', 'maybe', 'no'] as const)('lets the others see a %s after they sync', async (answer) => {
    const { dana, eli, optionIds, votesOf } = await pollWithEli();

    await eli.groups.setVote(eli.groups.groups()[0]!.id, optionIds[1]!, answer);
    await dana.groups.sync();

    expect(votesOf(dana, 'Eli')).toEqual({ [optionIds[1]!]: answer });
  });

  it('keeps votes on other times when one is changed', async () => {
    const { dana, eli, optionIds, votesOf } = await pollWithEli();
    const id = eli.groups.groups()[0]!.id;

    await eli.groups.setVote(id, optionIds[0]!, 'yes');
    await eli.groups.setVote(id, optionIds[1]!, 'no');
    await eli.groups.setVote(id, optionIds[0]!, 'maybe');
    await dana.groups.sync();

    expect(votesOf(dana, 'Eli')).toEqual({ [optionIds[0]!]: 'maybe', [optionIds[1]!]: 'no' });
  });

  it('refuses an unknown time, a bad answer and a meeting that is not a poll', async () => {
    const { eli, optionIds } = await pollWithEli();
    const id = eli.groups.groups()[0]!.id;
    const plain = await withEli();

    await expect(eli.groups.setVote(id, 'nope', 'yes')).rejects.toThrow();
    await expect(eli.groups.setVote(id, optionIds[0]!, 'probably' as never)).rejects.toThrow();
    await expect(plain.eli.groups.setVote(plain.eli.groups.groups()[0]!.id, optionIds[0]!, 'yes')).rejects.toThrow();
  });

  it('refuses a vote once a time is chosen', async () => {
    const { dana, eli, optionIds } = await pollWithEli();
    await dana.groups.chooseTime(dana.groups.groups()[0]!.id, optionIds[0]!);
    await eli.groups.sync();

    await expect(eli.groups.setVote(eli.groups.groups()[0]!.id, optionIds[0]!, 'yes')).rejects.toThrow();
  });
});

describe('GroupManager.chooseTime', () => {
  it('makes the chosen option the meeting time for everyone after they sync, and keeps the votes', async () => {
    const { dana, eli, optionIds, votesOf } = await pollWithEli();
    await eli.groups.setVote(eli.groups.groups()[0]!.id, optionIds[1]!, 'yes');

    await dana.groups.chooseTime(dana.groups.groups()[0]!.id, optionIds[1]!);
    await eli.groups.sync();

    expect(eli.groups.groups()[0]!.meeting).toMatchObject({ chosen: optionIds[1], startsAt: OPTIONS[1] });
    expect(votesOf(eli, 'Eli')).toEqual({ [optionIds[1]!]: 'yes' });
  });

  it('is for the owner only and only for a listed time', async () => {
    const { dana, eli, optionIds } = await pollWithEli();

    await expect(eli.groups.chooseTime(eli.groups.groups()[0]!.id, optionIds[0]!)).rejects.toThrow();
    await expect(dana.groups.chooseTime(dana.groups.groups()[0]!.id, 'nope')).rejects.toThrow();
    expect(dana.groups.groups()[0]!.meeting!.chosen).toBeUndefined();
  });

  it('refuses to choose again once a time is chosen', async () => {
    const { dana, optionIds } = await pollWithEli();
    const id = dana.groups.groups()[0]!.id;
    await dana.groups.chooseTime(id, optionIds[0]!);

    await expect(dana.groups.chooseTime(id, optionIds[1]!)).rejects.toThrow('already');

    expect(dana.groups.groups()[0]!.meeting!.chosen).toBe(optionIds[0]);
  });

  it('lets members answer yes, no or maybe to the chosen time as for any meeting', async () => {
    const { dana, eli, optionIds } = await pollWithEli();
    await dana.groups.chooseTime(dana.groups.groups()[0]!.id, optionIds[0]!);
    await eli.groups.sync();

    await eli.groups.setRsvp(eli.groups.groups()[0]!.id, 'yes');
    await dana.groups.sync();

    expect(dana.groups.groups()[0]!.members.find((m) => m.displayName === 'Eli')?.rsvp).toBe('yes');
  });
});

describe('GroupManager.updateMeeting on a poll', () => {
  it('keeps the options and the choice when only the place changes', async () => {
    const { dana, optionIds } = await pollWithEli();
    const id = dana.groups.groups()[0]!.id;
    await dana.groups.chooseTime(id, optionIds[1]!);

    await dana.groups.updateMeeting(id, { startsAt: OPTIONS[1]!, where: 'Room 4' });

    expect(dana.groups.groups()[0]!.meeting).toMatchObject({ where: 'Room 4', chosen: optionIds[1], startsAt: OPTIONS[1] });
    expect(dana.groups.groups()[0]!.meeting!.options).toHaveLength(3);
  });

  it('refuses to move a poll before a time is chosen', async () => {
    const { dana } = await pollWithEli();

    await expect(dana.groups.updateMeeting(dana.groups.groups()[0]!.id, { startsAt: '2026-12-01T10:00' })).rejects.toThrow('Choose a time');
  });

  it('turns a chosen poll into an ordinary meeting when it is moved, and stops publishing votes', async () => {
    const { dana, eli, optionIds, files, fileId } = await pollWithEli();
    const eliId = eli.groups.groups()[0]!.id;
    await eli.groups.setVote(eliId, optionIds[0]!, 'yes');
    await dana.groups.chooseTime(dana.groups.groups()[0]!.id, optionIds[0]!);

    await dana.groups.updateMeeting(dana.groups.groups()[0]!.id, { startsAt: '2026-12-01T10:00' });
    await eli.groups.sync();

    expect(eli.groups.groups()[0]!.meeting).toMatchObject({ startsAt: '2026-12-01T10:00' });
    expect(eli.groups.groups()[0]!.meeting!.options).toBeUndefined();
    const file = (await files.download(fileId)) as { records: Record<string, { votes?: unknown; displayName?: string }> };
    expect(Object.values(file.records).filter((r) => r.displayName === 'Eli' && r.votes !== undefined)).toHaveLength(0);
  });
});

describe('poll meeting files', () => {
  const meta = (meeting: Record<string, unknown>) => ({
    schemaVersion: MEETING_POLL_SCHEMA_VERSION,
    records: { meta: { kind: 'meta', id: 'g_1', name: 'Evening', mode: 'progress', meeting, hlc: formatHlc(1, 0, 'n') } },
  });
  const base = { startsAt: OPTIONS[0], timeZone: 'Asia/Jerusalem', durationMinutes: 60 };
  const options = OPTIONS.map((startsAt, i) => ({ id: `o${i}`, startsAt }));

  it('reads a poll at the poll version', () => {
    expect(parseGroupDoc(meta({ ...base, options })).records.meta).toMatchObject({ meeting: { options } });
  });

  it.each([
    { name: 'a chosen time that is not an option', meeting: { ...base, options, chosen: 'zzz' } },
    { name: 'a chosen time whose start differs from the meeting start', meeting: { ...base, options, chosen: 'o1' } },
    { name: 'two options with the same id', meeting: { ...base, options: [options[0], { ...options[1], id: 'o0' }] } },
    { name: 'an option id with odd characters', meeting: { ...base, options: [options[0], { ...options[1], id: 'a b' }] } },
    { name: 'a chosen time with no options', meeting: { ...base, chosen: 'o0' } },
  ])('rejects $name written by another member', ({ meeting }) => {
    expect(() => parseGroupDoc(meta(meeting))).toThrow();
  });

  it('rejects more than ten votes in one section', () => {
    const votes = Object.fromEntries(Array.from({ length: 11 }, (_, i) => [`o${i}`, 'yes']));
    const doc = meta({ ...base, options });
    (doc.records as Record<string, unknown>)['member:m_1'] = { kind: 'member', displayName: 'Eli', recent: {}, left: false, votes, hlc: formatHlc(1, 0, 'n') };
    expect(() => parseGroupDoc(doc)).toThrow();
  });
});

describe('GroupManager owner-only meetings', () => {
  it('lets members answer blind while the organizer sees every answer', async () => {
    const files = new MemoryGroupFiles();
    const dana = await user('Dana', files);
    const groupId = await dana.groups.createMeeting({ ...MEETING, visibility: 'owner-only' });
    const fileId = dana.repo.memberships()[groupId]!.driveFileId;
    const eli = await user('Eli', files);
    await eli.groups.joinGroup({ fileId, displayName: 'Eli', trackId: null, ownerKey: dana.repo.memberships()[groupId]!.ownerKey as string });
    await eli.groups.setRsvp(groupId, 'yes');
    await dana.groups.setRsvp(groupId, 'maybe');
    await dana.groups.sync();
    await eli.groups.sync();

    const answers = (u: typeof dana) => u.groups.groups()[0]!.members.map((m) => [m.displayName, m.rsvp]).sort();
    expect(answers(dana)).toEqual([['Dana', 'maybe'], ['Eli', 'yes']]);
    expect(answers(eli)).toEqual([['Eli', 'yes']]);
    expect(eli.groups.groups()[0]!.memberCount).toBe(2);
  });
});

describe('a meeting that repeats', () => {
  const weekly = { type: 'weekly' as const, daysOfWeek: [2, 4] };

  it('keeps its repeat and the Thursday time, and is written at the version that allows it', async () => {
    const files = new MemoryGroupFiles();
    const dana = await user('Dana', files);
    const id = await dana.groups.createMeeting({ ...MEETING, startsAt: '2026-11-17T20:00', recurrence: weekly, dayStarts: { 4: '09:00' } });

    expect(dana.groups.groups()[0]!.meeting).toMatchObject({ recurrence: weekly, dayStarts: { 4: '09:00' } });
    const file = (await files.download(dana.repo.memberships()[id]!.driveFileId)) as { schemaVersion: number };
    expect(file.schemaVersion).toBe(RECURRING_MEETING_SCHEMA_VERSION);
  });

  it('lets the organizer change the repeat or remove it', async () => {
    const files = new MemoryGroupFiles();
    const dana = await user('Dana', files);
    const id = await dana.groups.createMeeting({ ...MEETING, recurrence: { type: 'daily' } });

    await dana.groups.updateMeeting(id, { recurrence: weekly });
    expect(dana.groups.groups()[0]!.meeting?.recurrence).toEqual(weekly);
    await dana.groups.updateMeeting(id, { recurrence: null });
    expect(dana.groups.groups()[0]!.meeting?.recurrence).toBeUndefined();
  });

  it.each([
    { name: 'a number of times a week, which a meeting cannot be', recurrence: { type: 'flexible', times: 2, per: 'week' } },
    { name: 'a Hebrew-calendar month', recurrence: { type: 'monthly', daysOfMonth: [1], calendar: 'hebrew' } },
    { name: 'no days at all', recurrence: { type: 'weekly', daysOfWeek: [] } },
  ])('refuses $name', async ({ recurrence }) => {
    const dana = await user('Dana', new MemoryGroupFiles());
    // @ts-expect-error the point is that a bad value is refused at runtime
    await expect(dana.groups.createMeeting({ ...MEETING, recurrence })).rejects.toThrow();
  });

  it('refuses a repeating meeting in a file written below the version that allows repeats', async () => {
    const files = new MemoryGroupFiles();
    const dana = await user('Dana', files);
    const id = await dana.groups.createMeeting({ ...MEETING, recurrence: weekly });
    const file = (await files.download(dana.repo.memberships()[id]!.driveFileId)) as { schemaVersion: number; records: unknown };

    expect(() => parseGroupDoc({ ...file, schemaVersion: APPROVAL_GROUP_SCHEMA_VERSION })).toThrow();
  });
});
