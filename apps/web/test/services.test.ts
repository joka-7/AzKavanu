// @vitest-environment happy-dom
import { GroupManager, MemoryDrive, MemoryGroupFiles, MemoryStore, Repository, WebCryptoSigner } from '@kavanu/core';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { AuthRequiredError, type AccessTokenSource } from '../src/platform/googleAuth';
import { GoogleGroupFiles } from '../src/platform/googleGroupFiles';
import { SyncController, keepEarlierLanguage, resolveDeviceId } from '../src/services';

/** A sign-in that records each interactive request and answers from a script. */
class FakeAuth implements AccessTokenSource {
  interactive = 0;
  preloads = 0;
  soon = false;
  /** How long Google's window stays open before it answers. */
  windowMs = 0;
  hint: string | null = null;
  private blocked = false;
  constructor(private readonly answers: ('grant' | 'dismiss' | 'blocked')[]) {}
  private token: string | null = null;
  async getAccessToken(interactive: boolean): Promise<string> {
    if (this.token) return this.token;
    if (!interactive) throw new AuthRequiredError('expired');
    return this.renew();
  }
  async renew(): Promise<string> {
    this.interactive++;
    if (this.windowMs) await new Promise((resolve) => setTimeout(resolve, this.windowMs));
    const answer = this.answers.shift();
    this.blocked = answer === 'blocked';
    if (answer === 'grant') {
      this.soon = false;
      this.token = 'tok';
      return 'tok';
    }
    throw new AuthRequiredError(this.blocked ? 'popup_failed_to_open' : 'popup_closed');
  }
  needsRenewal(): boolean {
    return this.soon;
  }
  setAccountHint(email: string): void {
    this.hint = email;
  }
  preload(): void {
    this.preloads++;
  }
  invalidate(): void {}
  async signOut(): Promise<void> {}
  hasGroupAccess(): boolean {
    return true;
  }
  async requestGroupAccess(): Promise<boolean> {
    await this.renew();
    return true;
  }
}

async function controller(auth: FakeAuth, seed: (store: MemoryStore) => Promise<void> = async () => {}) {
  const store = new MemoryStore();
  await seed(store);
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

describe('SyncController.syncNow', () => {
  beforeEach(() => localStorage.setItem('kavanu.driveConnected', '1'));
  afterEach(() => localStorage.clear());

  it.each([
    ['a number', 42],
    ['an object', { id: 'me' }],
  ])('treats a saved account that is %s as none, instead of reporting another account', async (_name, saved) => {
    const auth = new FakeAuth(['grant']);
    await auth.renew();
    const sync = await controller(auth, (store) => store.set('meta:account', saved));

    await sync.syncNow();

    expect(sync.getStatus().state).toBe('synced');
  });
});

describe('SyncController.syncNow language', () => {
  beforeEach(() => localStorage.setItem('kavanu.driveConnected', '1'));
  afterEach(() => localStorage.clear());

  it('pins this device\u2019s language only after the first sync, so a new device follows the account once', async () => {
    const auth = new FakeAuth(['grant']);
    await auth.renew();
    const store = new MemoryStore();
    const repo = new Repository(store, 'test');
    await repo.load();
    const drive = Object.assign(new MemoryDrive(), { account: async () => ({ id: 'me', email: 'me@example.org' }) });
    const groups = new GroupManager(repo, store, new MemoryGroupFiles(), new WebCryptoSigner(store), () => '2026-11-12');
    const sync = new SyncController(repo, store, { auth, drive, groups, groupFiles: new GoogleGroupFiles(async () => 'unused') });
    expect(repo.setting('locale:test', null)).toBeNull();

    await sync.syncNow();

    expect(repo.setting('locale:test', null)).not.toBeNull();
  });
});

describe('SyncController.syncNow does not keep itself going', () => {
  beforeEach(() => localStorage.setItem('kavanu.driveConnected', '1'));
  afterEach(() => localStorage.clear());

  it('settles after the first sync and the one that uploads this device\u2019s language, instead of syncing on and on', async () => {
    const auth = new FakeAuth(['grant']);
    await auth.renew();
    const store = new MemoryStore();
    const repo = new Repository(store, 'test');
    await repo.load();
    const drive = Object.assign(new MemoryDrive(), { account: async () => ({ id: 'me', email: 'me@example.org' }) });
    const groups = new GroupManager(repo, store, new MemoryGroupFiles(), new WebCryptoSigner(store), () => '2026-11-12');
    const sync = new SyncController(repo, store, { auth, drive, groups, groupFiles: new GoogleGroupFiles(async () => 'unused') });
    let syncing = 0;
    sync.subscribe(() => {
      if (sync.getStatus().state === 'syncing') syncing++;
    });

    await sync.syncNow();
    await new Promise((resolve) => setTimeout(resolve, 3500));
    const afterFollowUp = syncing;
    await new Promise((resolve) => setTimeout(resolve, 3500));

    // The first sync saves this device's language, and the follow-up uploads it; nothing after that has a reason to sync.
    expect(afterFollowUp).toBe(2);
    expect(syncing).toBe(2);
  }, 15_000);
});

describe('SyncController.isRenewing', () => {
  beforeEach(() => localStorage.setItem('kavanu.driveConnected', '1'));
  afterEach(() => localStorage.clear());

  it.each([
    { name: 'granted', answers: ['grant'] as ('grant' | 'dismiss')[] },
    { name: 'closed without choosing', answers: ['dismiss'] as ('grant' | 'dismiss')[] },
  ])('is true while Google\'s window is open after a tap, and false again once it is $name', async ({ answers }) => {
    const auth = new FakeAuth(answers);
    auth.windowMs = 40;
    const sync = await controller(auth);
    await sync.syncNow();
    const seen: boolean[] = [];
    sync.subscribe(() => seen.push(sync.isRenewing()));
    expect(sync.isRenewing()).toBe(false);

    tap();
    await settle();
    expect(sync.isRenewing()).toBe(true);

    await new Promise((resolve) => setTimeout(resolve, 80));
    expect(sync.isRenewing()).toBe(false);
    expect(seen).toContain(true);
    expect(seen.at(-1)).toBe(false);
  });
});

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

  it('waits for a tap that is not on a link, so Google\'s window does not open beside another site', async () => {
    const auth = new FakeAuth(['grant']);
    const sync = await controller(auth);
    await sync.syncNow();
    const link = document.body.appendChild(document.createElement('a'));
    link.href = 'https://example.org';
    link.append(document.createElement('span'));

    link.firstElementChild?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await settle();
    expect(auth.interactive).toBe(0);

    tap();
    await settle();
    expect(auth.interactive).toBe(1);
    link.remove();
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

  it.each([
    ['grants', 'grant', 'tok'],
    ['dismisses', 'dismiss', null],
  ] as const)('renewed() makes an action tapped with the renewal wait until the person %s it', async (_name, answer, tokenAfter) => {
    const auth = new FakeAuth([answer]);
    auth.windowMs = 10;
    const sync = await controller(auth);
    await sync.syncNow();
    let tokenWhenRun: string | null | undefined;
    const button = document.createElement('button');
    button.addEventListener('click', () => {
      void sync
        .renewed()
        .then(() => auth.getAccessToken(false))
        .then((token) => (tokenWhenRun = token))
        .catch(() => (tokenWhenRun = null));
    });
    document.body.append(button);

    button.click();
    expect(tokenWhenRun).toBeUndefined(); // still waiting on Google's window
    await settle();

    expect(tokenWhenRun).toBe(tokenAfter);
    expect(auth.interactive).toBe(1);
  });

  it('renewed() does not wait when no renewal is running', async () => {
    const sync = await controller(new FakeAuth([]));
    await expect(sync.renewed()).resolves.toBeUndefined();
  });

  it.each([
    ['none is running', false],
    ['one that already read Drive is running', true],
  ])('caughtUp() brings what another device just saved when %s', async (_name, running) => {
    localStorage.setItem('kavanu.driveConnected', '1');
    const drive = Object.assign(new MemoryDrive(), { account: async () => ({ id: 'me', email: 'me@example.org' }) });
    const device = async (id: string) => {
      const store = new MemoryStore();
      const repo = new Repository(store, id);
      await repo.load();
      const auth = new FakeAuth(['grant']);
      await auth.renew();
      const groups = new GroupManager(repo, store, new MemoryGroupFiles(), new WebCryptoSigner(store), () => '2026-11-12');
      return { repo, sync: new SyncController(repo, store, { auth, drive, groups, groupFiles: new GoogleGroupFiles(async () => 'unused') }) };
    };
    const phone = await device('phone');
    const laptop = await device('laptop');
    await phone.repo.setSetting('displayName', 'Eli');
    let release = () => {};
    if (running) {
      const list = drive.list.bind(drive);
      let listed = () => {};
      const read = new Promise<void>((resolve) => (listed = resolve));
      drive.list = async () => {
        drive.list = list;
        const early = await list();
        listed();
        await new Promise<void>((resolve) => (release = resolve));
        return early;
      };
      void laptop.sync.syncNow();
      await read;
    }
    await phone.sync.syncNow();

    const done = laptop.sync.caughtUp();
    release();
    await done;

    expect(laptop.repo.setting('displayName', '')).toBe('Eli');
  });

  it('opens one window when the tap lands on the button that asks for group access', async () => {
    const auth = new FakeAuth(['grant', 'grant']);
    auth.windowMs = 10;
    const sync = await controller(auth);
    await sync.syncNow();
    let granted: boolean | undefined;
    const button = document.createElement('button');
    button.addEventListener('click', () => void sync.requestGroupAccess().then((g) => (granted = g)));
    document.body.append(button);

    button.click();
    await settle();

    expect(auth.interactive).toBe(1);
    expect(granted).toBe(true);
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

describe('keepEarlierLanguage', () => {
  async function replica(settings: Record<string, unknown>) {
    const repo = new Repository(new MemoryStore(), 'test');
    await repo.load();
    for (const [key, value] of Object.entries(settings)) await repo.setSetting(key, value);
    return repo;
  }

  it.each([
    ['a French device that has used the app and never chose a language', { israel: true }, 'fr-FR', 'he'],
    ['an English device that has used the app and never chose a language', { israel: false }, 'en-US', 'en'],
    ['a device whose person chose French', { israel: true, locale: 'fr' }, 'he-IL', 'fr'],
    ['a device opened for the first time', {}, 'fr-FR', 'none'],
  ])('for %s', async (_name, settings, language, expected) => {
    const repo = await replica(settings);

    await keepEarlierLanguage(repo, language);

    expect(repo.setting('locale', 'none')).toBe(expected);
  });
});

describe('resolveDeviceId', () => {
  afterEach(() => localStorage.clear());

  it('makes an id once, and keeps it in both the browser\u2019s small storage and with the data', async () => {
    const store = new MemoryStore();

    const first = await resolveDeviceId(store);

    expect(first).toMatch(/^web_[0-9a-f]{8}$/);
    expect(localStorage.getItem('kavanu.deviceId')).toBe(first);
    expect(await store.get('meta:deviceId')).toBe(first);
    expect(await resolveDeviceId(store)).toBe(first);
  });

  it('gets the id back from the data when the small storage was cleared, so the language choice is still found', async () => {
    const store = new MemoryStore();
    const first = await resolveDeviceId(store);
    localStorage.clear();

    expect(await resolveDeviceId(store)).toBe(first);
    expect(localStorage.getItem('kavanu.deviceId')).toBe(first);
  });

  it('puts an id from before this change with the data too', async () => {
    const store = new MemoryStore();
    localStorage.setItem('kavanu.deviceId', 'web_old12345');

    expect(await resolveDeviceId(store)).toBe('web_old12345');
    expect(await store.get('meta:deviceId')).toBe('web_old12345');
  });

  it('ignores a stored value that is not an id', async () => {
    const store = new MemoryStore();
    await store.set('meta:deviceId', 42);

    expect(await resolveDeviceId(store)).toMatch(/^web_/);
  });
});

describe('SyncController.prepareSignIn', () => {
  afterEach(() => localStorage.clear());

  it('loads Google sign-in ahead of the tap, so the window opens in the tap itself and the browser lets it through', async () => {
    const auth = new FakeAuth([]);
    const sync = await controller(auth);

    sync.prepareSignIn();

    expect(auth.preloads).toBe(1);
  });
});

describe('SyncController.connect', () => {
  afterEach(() => localStorage.clear());

  it('says the browser blocked Google\'s window, instead of failing without a word', async () => {
    const auth = new FakeAuth(['blocked']);
    const sync = await controller(auth);

    await sync.connect();

    expect(sync.getStatus()).toEqual({ state: 'needsReconnect', reason: 'popup_failed_to_open' });
  });
});

describe('SyncController.deleteDriveData', () => {
  beforeEach(() => localStorage.setItem('kavanu.driveConnected', '1'));
  afterEach(() => localStorage.clear());

  async function connected(drive: MemoryDrive) {
    const auth = new FakeAuth(['grant']);
    await auth.renew();
    const store = new MemoryStore();
    const repo = new Repository(store, 'test');
    await repo.load();
    await repo.setSetting('locale', 'he');
    const groups = new GroupManager(repo, store, new MemoryGroupFiles(), new WebCryptoSigner(store), () => '2026-11-12');
    const sync = new SyncController(repo, store, { auth, drive: Object.assign(drive, { account: async () => ({ id: 'me', email: undefined }) }), groups, groupFiles: new GoogleGroupFiles(async () => 'unused') });
    await sync.syncNow();
    return { sync, repo };
  }

  it('empties Drive, stops syncing and keeps the data here', async () => {
    const drive = new MemoryDrive();
    const { sync, repo } = await connected(drive);
    expect(drive.files.size).toBeGreaterThan(0);

    await sync.deleteDriveData();
    await sync.syncNow();

    expect(drive.files.size).toBe(0);
    expect(sync.getStatus().state).toBe('disconnected');
    expect(repo.setting('locale', 'en')).toBe('he');
  });

  it('stays connected when Drive refuses, so it can be tried again', async () => {
    const drive = new MemoryDrive();
    const { sync } = await connected(drive);
    drive.remove = async () => Promise.reject(new Error('busy'));

    await expect(sync.deleteDriveData()).rejects.toThrow('busy');

    expect(sync.connected).toBe(true);
  });
});
