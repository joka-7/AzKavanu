// @vitest-environment happy-dom
import { GroupManager, MemoryDrive, MemoryGroupFiles, MemoryStore, Repository, WebCryptoSigner } from '@kavanu/core';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { AuthRequiredError, type AccessTokenSource } from '../src/platform/googleAuth';
import { GoogleGroupFiles } from '../src/platform/googleGroupFiles';
import { SyncController } from '../src/services';

/** A sign-in that records each interactive request and answers from a script. */
class FakeAuth implements AccessTokenSource {
  interactive = 0;
  soon = false;
  hint: string | null = null;
  constructor(private readonly answers: ('grant' | 'dismiss')[]) {}
  private token: string | null = null;
  async getAccessToken(interactive: boolean): Promise<string> {
    if (this.token) return this.token;
    if (!interactive) throw new AuthRequiredError('expired');
    return this.renew();
  }
  async renew(): Promise<string> {
    this.interactive++;
    if (this.answers.shift() === 'grant') {
      this.soon = false;
      this.token = 'tok';
      return 'tok';
    }
    throw new AuthRequiredError('popup_closed');
  }
  needsRenewal(): boolean {
    return this.soon;
  }
  setAccountHint(email: string): void {
    this.hint = email;
  }
  preload(): void {}
  invalidate(): void {}
  async signOut(): Promise<void> {}
  hasGroupAccess(): boolean {
    return true;
  }
  async requestGroupAccess(): Promise<boolean> {
    return true;
  }
}

async function controller(auth: FakeAuth) {
  const store = new MemoryStore();
  const repo = new Repository(store, 'test');
  await repo.load();
  // Drive in memory: these tests are about when the app asks Google, not about Drive itself.
  // Like the real adapter, it needs a current token for every request.
  const drive = Object.assign(new MemoryDrive(), {
    account: async () => {
      await auth.getAccessToken(false);
      return { id: 'me', email: 'me@example.org' };
    },
  });
  const groups = new GroupManager(repo, store, new MemoryGroupFiles(), new WebCryptoSigner(store), () => '2026-11-12');
  return new SyncController(repo, store, { auth, drive, groups, groupFiles: new GoogleGroupFiles(async () => 'unused') });
}

const tap = () => document.body.dispatchEvent(new MouseEvent('click', { bubbles: true }));
const settle = () => new Promise((resolve) => setTimeout(resolve, 20));

describe('SyncController.renewOnGesture', () => {
  beforeEach(() => localStorage.setItem('kavanu.driveConnected', '1'));
  afterEach(() => localStorage.clear());

  it('renews an expired sign-in on the next tap, so the reconnect banner does not stay', async () => {
    const auth = new FakeAuth(['grant']);
    const sync = await controller(auth);
    await sync.syncNow(); // the background renewal fails: needs reconnect
    expect(sync.getStatus().state).toBe('needsReconnect');

    tap();
    await settle();
    expect(auth.interactive).toBe(1);
    expect(sync.getStatus().state).toBe('synced');
    expect(auth.hint).toBe('me@example.org'); // the next renewal skips Google's account chooser
  });

  it('renews ahead of expiry, before sync stops', async () => {
    const auth = new FakeAuth(['grant']);
    auth.soon = true;
    await controller(auth);
    tap();
    await settle();
    expect(auth.interactive).toBe(1);
  });

  it('does nothing on a tap while the sign-in is fresh', async () => {
    const auth = new FakeAuth(['grant']);
    await controller(auth);
    tap();
    await settle();
    expect(auth.interactive).toBe(0);
  });

  it("stops opening Google's window on every tap once the person closed it, until they reconnect themselves", async () => {
    const auth = new FakeAuth(['dismiss', 'grant']);
    const sync = await controller(auth);
    await sync.syncNow();
    tap();
    await settle();
    tap();
    await settle();
    expect(auth.interactive).toBe(1);

    await sync.connect(); // the Reconnect button
    expect(auth.interactive).toBe(2);
  });

  it('opens one window when the tap lands on the Reconnect button itself', async () => {
    const auth = new FakeAuth(['grant']);
    const sync = await controller(auth);
    await sync.syncNow();
    const button = document.createElement('button');
    button.addEventListener('click', () => void sync.connect());
    document.body.append(button);
    button.click();
    await settle();
    expect(auth.interactive).toBe(1);
  });

  it('stays disconnected when Disconnect is the tap that started a renewal', async () => {
    let grant: () => void = () => {};
    const auth = new FakeAuth([]);
    auth.renew = () =>
      new Promise<string>((resolve) => {
        grant = () => resolve('tok');
      });
    const sync = await controller(auth);
    await sync.syncNow();
    tap(); // the Disconnect button's tap reaches the renewal listener first
    await sync.disconnect();
    grant();
    await settle();
    expect(sync.connected).toBe(false);
    expect(sync.getStatus().state).toBe('disconnected');
  });
});
