// @vitest-environment happy-dom
import { GroupManager, MemoryGroupFiles, MemoryStore, Repository, WebCryptoSealer, WebCryptoSigner, type TrackInput } from '@kavanu/core';
import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DriveHttpError } from '../../src/platform/googleDrive';
import { grantFileAccess } from '../../src/platform/picker';
import { SyncController } from '../../src/services';
import { JoinPanel } from '../../src/views/JoinPanel';
import { renderWith, testServices } from '../services';

vi.mock('../../src/platform/picker', () => ({ pickerAvailable: () => true, grantFileAccess: vi.fn() }));

const TODAY = '2026-11-12';
const daf: TrackInput = { title: 'Daf Yomi', color: '#27408b', schedule: { kind: 'fixedCycle', cycle: 'dafYomi' }, link: { provider: 'builtin' }, reminders: [], archived: false };

/** Signed in and allowed to use group files, without Google. */
class ConnectedSync extends SyncController {
  override accountEmail = 'eli@example.org';
  override get connected(): boolean {
    return true;
  }
  override hasGroupAccess(): boolean {
    return true;
  }
  override async token(): Promise<string> {
    return 'token';
  }
}

/** Not signed in yet; the person finishes Google's window. */
class SignedOutSync extends ConnectedSync {
  protected signedIn = false;
  override get connected(): boolean {
    return this.signedIn;
  }
  override async connect(): Promise<void> {
    this.signedIn = true;
  }
}

/** Not signed in yet; the person closes Google's window. */
class ClosedSignInSync extends SignedOutSync {
  override async connect(): Promise<void> {}
}

/** Someone else's file is invisible to the app until the person picks it in Google's window. */
class UnpickedFiles extends MemoryGroupFiles {
  picked = true;
  override async download(id: string) {
    if (!this.picked) throw new DriveHttpError(404);
    return super.download(id);
  }
  override async version(id: string) {
    if (!this.picked) throw new DriveHttpError(404);
    return super.version(id);
  }
}

async function person(name: string, files: MemoryGroupFiles) {
  const store = new MemoryStore();
  const repo = new Repository(store, `dev_${name}`);
  await repo.load();
  await repo.setSetting('displayName', name);
  const groups = new GroupManager(repo, store, files, new WebCryptoSigner(store), () => TODAY, new WebCryptoSealer(store));
  return { repo, store, groups };
}

const settle = () => act(async () => new Promise((resolve) => setTimeout(resolve, 50)));

/** Dana's group or poll, and Eli with its link open. */
async function invited({ poll = false, Sync = ConnectedSync, eliHasTheTrack = false }: { poll?: boolean; Sync?: typeof ConnectedSync; eliHasTheTrack?: boolean } = {}) {
  const files = new UnpickedFiles();
  const dana = await person('Dana', files);
  const id = poll
    ? await dana.groups.createMeeting({ name: 'Study evening', displayName: 'Dana', startsAt: '2026-11-20T19:30', timeZone: 'Asia/Jerusalem', durationMinutes: 90, approval: true, options: ['2026-11-20T19:30', '2026-11-21T20:00'] })
    : await dana.groups.createGroup({ name: 'Morning', displayName: 'Dana', trackId: (await dana.repo.saveTrack(daf)).id, access: { kind: 'link' } });
  const { driveFileId: fileId, ownerKey } = dana.repo.memberships()[id]!;
  files.picked = false;
  const eli = await person('Eli', files);
  if (eliHasTheTrack) await eli.repo.saveTrack(daf);
  const sync = new Sync(eli.repo, eli.store, null);
  sync.groups = eli.groups;
  const onJoined = vi.fn();
  renderWith(await testServices({ repo: eli.repo, sync }), <JoinPanel fileId={fileId} ownerKey={ownerKey} onDone={() => {}} onJoined={onJoined} />);
  const press = async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Join' }));
    await settle();
  };
  return { files, eli, id, onJoined, press };
}

describe('JoinPanel', () => {
  beforeEach(() => void vi.mocked(grantFileAccess).mockReset());
  afterEach(cleanup);

  /** The person confirms the file in Google's window. */
  const picks = (files: UnpickedFiles) =>
    vi.mocked(grantFileAccess).mockImplementation(async () => {
      files.picked = true;
      return true;
    });

  it('joins with one press, through Google\'s window', async () => {
    const { files, eli, id, onJoined, press } = await invited();
    picks(files);

    await press();

    expect(grantFileAccess).toHaveBeenCalledOnce();
    expect(onJoined).toHaveBeenCalledExactlyOnceWith(id);
    expect(eli.repo.memberships()[id]).toBeTruthy();
  });

  it('signs in from the same press when the person is not connected yet', async () => {
    const { files, id, onJoined, press } = await invited({ Sync: SignedOutSync });
    picks(files);

    await press();

    expect(onJoined).toHaveBeenCalledExactlyOnceWith(id);
  });

  it('says the person has not joined when the sign-in was not completed, and never opens the file window', async () => {
    const { onJoined, press } = await invited({ Sync: ClosedSignInSync });

    await press();

    expect(screen.getByRole('alert').textContent).toContain('The Google sign-in was not completed');
    expect(grantFileAccess).not.toHaveBeenCalled();
    expect(onJoined).not.toHaveBeenCalled();
  });

  it('says what to do when Google\'s window was empty or closed, names the account, and joins on the next press', async () => {
    const { files, id, onJoined, press } = await invited();
    vi.mocked(grantFileAccess).mockResolvedValue(false);

    await press();

    const alert = screen.getByRole('alert').textContent;
    expect(alert).toContain('You have not joined yet');
    expect(alert).toContain('If Google\'s window was empty');
    expect(alert).toContain('eli@example.org');
    expect(alert).toContain('press “Join” again');
    const ask = screen.getByRole('link', { name: 'Ask the organizer on WhatsApp' }).getAttribute('href') ?? '';
    expect(decodeURIComponent(ask)).toContain('add my Google account: eli@example.org');
    expect(onJoined).not.toHaveBeenCalled();

    picks(files);
    await press();
    expect(onJoined).toHaveBeenCalledExactlyOnceWith(id);
  });

  it('asks which track to use only when the person already has the group\'s study', async () => {
    const { files, eli, id, onJoined, press } = await invited({ eliHasTheTrack: true });
    picks(files);

    await press();
    expect(onJoined).not.toHaveBeenCalled();
    const mine = eli.repo.tracks()[0]!;
    fireEvent.change(screen.getByRole('combobox', { name: 'Track your progress with' }), { target: { value: mine.id } });
    await press();

    expect(onJoined).toHaveBeenCalledExactlyOnceWith(id);
    expect(eli.repo.memberships()[id]!.trackId).toBe(mine.id);
  });

  it('does not show a poll\'s first time as if it were set', async () => {
    const { files, press } = await invited({ poll: true });
    picks(files);

    await press();

    expect(screen.getByRole('heading', { name: 'Join "Study evening"' })).toBeTruthy();
    expect(screen.getByText('The time has not been chosen yet')).toBeTruthy();
    expect(screen.queryByText(/19:30|7:30/)).toBeNull();
  });
});
