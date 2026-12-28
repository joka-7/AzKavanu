// @vitest-environment happy-dom
import { GroupManager, MemoryGroupFiles, MemoryStore, Repository, WebCryptoSealer, WebCryptoSigner } from '@kavanu/core';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { SyncController } from '../../src/services';
import { GroupsView } from '../../src/views/GroupsView';
import { answerConfirm, renderWith, testServices } from '../services';

const TODAY = '2026-11-12';

/** Drive connected with group access, and groups kept in memory instead of Drive. */
class ConnectedSync extends SyncController {
  override get connected(): boolean {
    return true;
  }
  override hasGroupAccess(): boolean {
    return true;
  }
}

async function person(name: string, files: MemoryGroupFiles) {
  const store = new MemoryStore();
  const repo = new Repository(store, `dev_${name}`);
  await repo.load();
  await repo.setSetting('displayName', name);
  return { repo, store, groups: new GroupManager(repo, store, files, new WebCryptoSigner(store), () => TODAY, new WebCryptoSealer(store)) };
}
type Person = Awaited<ReturnType<typeof person>>;

async function show(p: Person) {
  const sync = new ConnectedSync(p.repo, p.store, null);
  sync.groups = p.groups;
  renderWith(await testServices({ repo: p.repo, sync }), <GroupsView kind="study" join={null} onJoinHandled={() => {}} onMeetingJoined={() => {}} onOpenSettings={() => {}} />);
}

async function pair(how: { mode?: 'schedule' | 'progress'; visibility?: 'owner-only' } = {}) {
  const files = new MemoryGroupFiles();
  const dana = await person('Dana', files);
  const id = await dana.groups.createGroup({ name: 'Together', displayName: 'Dana', siyum: { curriculum: 'mishnah', scope: [{ from: 1, to: 17 }] }, ...how });
  const { driveFileId: fileId, ownerKey } = dana.repo.memberships()[id]!;
  const eli = await person('Eli', files);
  await eli.groups.joinGroup({ fileId, displayName: 'Eli', trackId: null, ...(ownerKey ? { ownerKey } : {}) });
  await dana.groups.sync();
  return { dana, eli, id };
}
const PLAN = { title: 'Berakhot 1', color: '#27408b', unitsPerSession: 5 };
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));

afterEach(cleanup);

describe('creating a group that finishes a text together', () => {
  it('needs no track, hides names by default, and finishes only the order that was chosen', async () => {
    const dana = await person('Dana', new MemoryGroupFiles());
    await show(dana);
    press('New group');
    fireEvent.click(screen.getByRole('radio', { name: /Finish together/ }));
    fireEvent.change(screen.getByLabelText('Group name'), { target: { value: 'For Grandpa' } });
    press('Only what I choose');
    press('Create');
    expect(await screen.findByText('Choose at least one part to finish.')).toBeTruthy();

    fireEvent.click(screen.getByRole('checkbox', { name: 'Moed' }));
    fireEvent.change(screen.getByLabelText('Dedication (optional)'), { target: { value: 'In memory of Avraham' } });
    press('Create');

    expect(await screen.findByText('In memory of Avraham')).toBeTruthy();
    const group = dana.groups.groups()[0]!;
    expect(group).toMatchObject({ visibility: 'owner-only', mode: 'progress' });
    expect(group.siyum!.parts).toHaveLength(88);
    expect(screen.queryByRole('button', { name: /^Berakhot/ })).toBeNull();
  });
});

describe('choosing what to finish', () => {
  it('offers Psalms on its own, with its chapters open to take', async () => {
    const dana = await person('Dana', new MemoryGroupFiles());
    await show(dana);
    press('New group');
    fireEvent.click(screen.getByRole('radio', { name: /Finish together/ }));
    fireEvent.change(screen.getByLabelText('Group name'), { target: { value: 'Tehillim' } });
    fireEvent.change(screen.getByRole('combobox', { name: 'What are you finishing?' }), { target: { value: 'Psalms' } });
    expect(screen.queryByRole('button', { name: 'Only what I choose' })).toBeNull();
    press('Create');

    expect(await screen.findByText('Finish together · Psalms')).toBeTruthy();
    expect(dana.groups.groups()[0]!.siyum).toMatchObject({ curriculum: 'tanakh', parts: { length: 150 } });
    expect(screen.getByRole('button', { name: '150, free' })).toBeTruthy();
  });

  it('lets a whole order of the Talmud be chosen at once', async () => {
    const dana = await person('Dana', new MemoryGroupFiles());
    await show(dana);
    press('New group');
    fireEvent.click(screen.getByRole('radio', { name: /Finish together/ }));
    fireEvent.change(screen.getByRole('combobox', { name: 'What are you finishing?' }), { target: { value: 'talmud' } });
    press('Only what I choose');
    fireEvent.click(screen.getByRole('checkbox', { name: 'Nezikin' }));

    const checked = screen.getAllByRole<HTMLInputElement>('checkbox').filter((x) => x.checked);
    expect(checked).toHaveLength(9);
  });
});

describe('SiyumBoard', () => {
  it('takes neighbouring chapters together, at the pace chosen', async () => {
    const { eli } = await pair();
    await show(eli);

    press(/^Berakhot/);
    press('2, free');
    press('3, free');
    expect(screen.getByText('Berakhot 2–3 · 14 mishnayot')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('How many a day?'), { target: { value: '7' } });
    expect(screen.getByText('Finishes in 2 days')).toBeTruthy();
    press('Take it');

    expect(await screen.findByText('Berakhot 2–3 is yours. It is in your tracks and calendar.')).toBeTruthy();
    expect(eli.repo.tracks()).toMatchObject([{ title: 'Berakhot 2–3 · Together', schedule: { unitsPerSession: 7 } }]);
    expect(screen.getByRole<HTMLButtonElement>('button', { name: '2, taken, yours' }).disabled).toBe(true);
  });

  it('starts a new choice at a chapter that is not next to the last one', async () => {
    const { eli } = await pair();
    await show(eli);
    press(/^Berakhot/);
    press('1, free');
    press('5, free');
    expect(screen.getByRole('button', { name: '1, free' }).getAttribute('aria-pressed')).toBe('false');
    expect(screen.getByRole('button', { name: '5, free' }).getAttribute('aria-pressed')).toBe('true');
  });

  it('gives a part back only once that is confirmed', async () => {
    const { eli, id } = await pair();
    await eli.groups.takeParts(id, { from: 1, to: 1 }, PLAN);
    await show(eli);

    press('Give back: Berakhot 1');
    await answerConfirm(true);

    await waitFor(() => expect(screen.queryByText('My parts')).toBeNull());
    expect(eli.groups.groups()[0]!.siyum!.parts[0]!.state).toBe('free');
  });

  it.each([
    { who: 'a member of an open group', visibility: undefined, owner: false, sees: true, frees: false },
    { who: 'a member of an organizer-only group', visibility: 'owner-only' as const, owner: false, sees: false, frees: false },
    { who: 'its organizer', visibility: 'owner-only' as const, owner: true, sees: true, frees: true },
  ])('who took what, as $who sees it', async ({ visibility, owner, sees, frees }) => {
    const { dana, eli, id } = await pair(visibility ? { visibility } : {});
    const [taker, viewer] = owner ? [eli, dana] : [dana, eli];
    await taker.groups.takeParts(id, { from: 1, to: 1 }, PLAN);
    await viewer.groups.sync();
    await show(viewer);

    expect(screen.queryByText('Who took what') !== null).toBe(sees);
    expect(screen.queryByText(owner ? 'Eli' : 'Dana') !== null).toBe(sees);
    expect(screen.queryByRole('button', { name: 'Free it: Berakhot 1', hidden: true }) !== null).toBe(frees);
  });

  it('lets the organizer who hands out mark a chapter, and its member add it to their tracks', async () => {
    const { dana, eli } = await pair({ mode: 'schedule' });
    await show(dana);
    press(/^Berakhot/);
    press('1, free');
    press('Mark as taken: Berakhot 1');
    expect(await screen.findByRole('button', { name: '1, taken' })).toBeTruthy();
    cleanup();

    await eli.groups.sync();
    await show(eli);
    press(/^Berakhot/);
    expect(screen.getByRole<HTMLButtonElement>('button', { name: '2, free' }).disabled).toBe(true);
    expect(screen.queryByRole('button', { name: 'Make it free' })).toBeNull();
    press('This is mine: add to my tracks');
    press('Take it');

    expect(await screen.findByText('My parts')).toBeTruthy();
    expect(eli.repo.tracks()).toHaveLength(1);
  });

  it('tells a member whose part was freed by the organizer', async () => {
    const { dana, eli, id } = await pair();
    await eli.groups.takeParts(id, { from: 1, to: 1 }, PLAN);
    await dana.groups.sync();
    await dana.groups.releaseMemberParts(id, dana.groups.groups()[0]!.siyum!.takes[0]!.at!);
    await eli.groups.sync();
    await show(eli);

    const mine = screen.getByText('The organizer freed this part for others.').closest('li')!;
    fireEvent.click(within(mine).getByRole('button', { name: 'Remove from my parts' }));
    await waitFor(() => expect(eli.groups.groups()[0]!.siyum!.mine).toEqual([]));
  });
});
