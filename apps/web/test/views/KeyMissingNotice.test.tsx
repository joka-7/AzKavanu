// @vitest-environment happy-dom
import { GroupManager, MemoryGroupFiles, MemoryStore, Repository, WebCryptoSealer, WebCryptoSigner, type TrackInput } from '@kavanu/core';
import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { KeyMissingNotice } from '../../src/views/KeyMissingNotice';
import { answerConfirm, renderWith, testServices } from '../services';

const daf: TrackInput = { title: 'Daf Yomi', color: '#27408b', schedule: { kind: 'fixedCycle', cycle: 'dafYomi' }, link: { provider: 'builtin' }, reminders: [], archived: false };

async function person(name: string, files: MemoryGroupFiles) {
  const store = new MemoryStore();
  const repo = new Repository(store, `dev_${name}`);
  await repo.load();
  await repo.setSetting('displayName', name);
  const groups = new GroupManager(repo, store, files, new WebCryptoSigner(store), () => '2026-11-12', new WebCryptoSealer(store));
  return { repo, store, groups };
}

/** Eli joined on one device; the second device has his membership but not his signing key. */
async function secondDevice() {
  const files = new MemoryGroupFiles();
  const dana = await person('Dana', files);
  const id = await dana.groups.createGroup({ name: 'Morning', displayName: 'Dana', trackId: (await dana.repo.saveTrack(daf)).id });
  const eli = await person('Eli', files);
  await eli.groups.joinGroup({ fileId: dana.repo.memberships()[id]!.driveFileId, displayName: 'Eli', trackId: null });
  const later = await person('Eli', files);
  await later.repo.saveMembership(id, { ...eli.repo.memberships()[id]! });
  await later.groups.sync();
  return { dana, later, id, oldMember: eli.repo.memberships()[id]!.memberId };
}

async function show(p: Awaited<ReturnType<typeof person>>, id: string) {
  const group = p.groups.groups().find((g) => g.id === id)!;
  renderWith(await testServices({ repo: p.repo }), <KeyMissingNotice group={group} groups={p.groups} />);
}

describe('KeyMissingNotice', () => {
  afterEach(cleanup);

  it('tells a member what happened in plain words and joins again here after a yes', async () => {
    const { later, id, oldMember } = await secondDevice();
    await show(later, id);

    expect(screen.getByRole('alert').textContent).toContain('another device or browser');
    fireEvent.click(screen.getByRole('button', { name: 'Leave and join again here' }));
    await answerConfirm(true);
    await act(async () => new Promise((resolve) => setTimeout(resolve, 50)));

    expect(later.repo.memberships()[id]!.memberId).not.toBe(oldMember);
    expect(later.repo.memberships()[id]!.left).toBe(false);
    expect(later.groups.groups()[0]!.error).toBeUndefined();
  });

  it('changes nothing when the member says no', async () => {
    const { later, id, oldMember } = await secondDevice();
    await show(later, id);

    fireEvent.click(screen.getByRole('button', { name: 'Leave and join again here' }));
    await answerConfirm(false);

    expect(later.repo.memberships()[id]!.memberId).toBe(oldMember);
  });

  it('offers the owner the explanation only, with no button', async () => {
    const files = new MemoryGroupFiles();
    const dana = await person('Dana', files);
    const id = await dana.groups.createGroup({ name: 'Morning', displayName: 'Dana', trackId: (await dana.repo.saveTrack(daf)).id });
    await show(dana, id);

    expect(screen.getByRole('alert').textContent).toContain('Open Az Kavanu there once');
    expect(screen.queryByRole('button', { name: 'Leave and join again here' })).toBeNull();
  });
});
