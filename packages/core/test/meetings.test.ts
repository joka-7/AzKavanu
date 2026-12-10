import { describe, expect, it } from 'vitest';
import {
  GroupManager,
  MEETING_GROUP_SCHEMA_VERSION,
  MemoryGroupFiles,
  MemoryStore,
  Repository,
  SchemaTooNewError,
  WebCryptoSigner,
  formatHlc,
  parseGroupDoc,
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
  const groups = new GroupManager(repo, store, files, new WebCryptoSigner(store), () => TODAY);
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

  it('refuses a file newer than the meeting version', () => {
    expect(() => parseGroupDoc(doc(MEETING_GROUP_SCHEMA_VERSION + 1, valid))).toThrow(SchemaTooNewError);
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
