import {
  GroupManager,
  Repository,
  SyncEngine,
  WebCryptoSigner,
  defaultsForLanguage,
  planReminders,
  toISODate,
  type LocalStorePort,
  type SyncReport,
} from '@kavanu/core';
import { AuthRequiredError, GoogleAuth, type AccessTokenSource } from './platform/googleAuth';
import { GoogleDrive } from './platform/googleDrive';
import { GoogleGroupFiles } from './platform/googleGroupFiles';
import { openLocalStore } from './platform/idbStore';
import { NativeGoogleAuth } from './platform/nativeGoogleAuth';
import { createNotifier, isNative, type Notifier } from './platform/notifications';

export type SyncStatus =
  | { state: 'unconfigured' }
  | { state: 'disconnected' }
  /** `reason` is what the sign-in said, for the person to read in Settings. */
  | { state: 'needsReconnect'; reason?: string }
  | { state: 'syncing' }
  | { state: 'synced'; at: number; report: SyncReport }
  | { state: 'offline' }
  | { state: 'accountMismatch' }
  /** `error` is shown through describeError, in the reader's language. */
  | { state: 'error'; error: unknown };

const CONNECTED_FLAG = 'kavanu.driveConnected';
const ACCOUNT_KEY = 'meta:account';
const DEBOUNCE_MS = 3000;
const INTERVAL_MS = 5 * 60_000;
/** On Android a renewal right after coming back to the app can fail before the screen is ready; one retry after this. */
const AUTH_RETRY_MS = 4000;
/** Android has not finished bringing the app forward when the page first becomes visible. */
const NATIVE_RESUME_DELAY_MS = 1500;

/** Owns Drive connection state and decides when to run the sync engine. */
export class SyncController {
  private status: SyncStatus;
  private listeners = new Set<() => void>();
  private readonly auth: AccessTokenSource | null;
  private drive: GoogleDrive | null = null;
  private engine: SyncEngine | null = null;
  /** Present only when Google sign-in is configured. */
  groups: GroupManager | null = null;
  groupFiles: GoogleGroupFiles | null = null;
  /** Drive permission id of the connected account, once known. */
  accountId: string | null = null;
  private debounce: number | undefined;
  private running = false;
  private lastRevisionSynced = -1;

  constructor(
    private readonly repo: Repository,
    private readonly store: LocalStorePort,
    auth: AccessTokenSource | null,
  ) {
    this.auth = auth;
    if (!auth) {
      this.status = { state: 'unconfigured' };
      return;
    }
    const token = () => auth.getAccessToken(false);
    this.drive = new GoogleDrive(token);
    this.engine = new SyncEngine(repo, this.drive, store);
    this.groupFiles = new GoogleGroupFiles(token);
    this.groups = new GroupManager(repo, store, this.groupFiles, new WebCryptoSigner(store), () => toISODate(new Date()));
    // A connected app renews its sign-in at startup, so say "syncing", not "needs reconnect", until that fails.
    this.status = { state: localStorage.getItem(CONNECTED_FLAG) ? 'syncing' : 'disconnected' };

    repo.subscribe(() => this.schedule());
    window.addEventListener('online', () => void this.syncNow());
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') window.setTimeout(() => void this.syncNow(), isNative ? NATIVE_RESUME_DELAY_MS : 0);
    });
    window.setInterval(() => void this.syncNow(), INTERVAL_MS);
  }

  subscribe = (l: () => void) => {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  };
  getStatus = (): SyncStatus => this.status;

  get connected(): boolean {
    return !!localStorage.getItem(CONNECTED_FLAG);
  }

  /** Call from a click handler: may open Google's consent popup. */
  async connect(): Promise<void> {
    if (!this.auth) return;
    try {
      await this.auth.getAccessToken(true);
      localStorage.setItem(CONNECTED_FLAG, '1');
      await this.syncNow();
    } catch (err) {
      // A closed or dismissed Google window is not a failure: stay ready for another tap.
      if (err instanceof AuthRequiredError) this.set({ state: 'needsReconnect' });
      else this.set({ state: 'error', error: err });
    }
  }

  async disconnect(): Promise<void> {
    localStorage.removeItem(CONNECTED_FLAG);
    try {
      await this.auth?.signOut();
    } catch (err) {
      // Sync is already off; a device that keeps its Google sign-in cached must not block
      // disconnecting or deleting local data.
      console.warn('Google sign-out failed', err);
    } finally {
      this.set({ state: 'disconnected' });
    }
  }

  /** Silent attempt at startup; falls back to asking the user to reconnect. */
  async resume(): Promise<void> {
    if (this.connected) await this.syncNow();
  }

  async syncNow(): Promise<void> {
    if (!this.engine || !this.drive || !this.connected || this.running) return;
    if (this.status.state === 'accountMismatch') return;
    if (!navigator.onLine) return this.set({ state: 'offline' });
    this.running = true;
    this.set({ state: 'syncing' });
    try {
      await this.attempt(isNative);
    } finally {
      this.running = false;
    }
  }

  private async attempt(retryOnAuth: boolean): Promise<void> {
    if (!this.engine || !this.drive) return;
    try {
      const account = await this.drive.accountId();
      const bound = await this.store.get<string>(ACCOUNT_KEY);
      if (bound && bound !== account) return this.set({ state: 'accountMismatch' });
      if (!bound) await this.store.set(ACCOUNT_KEY, account);
      this.accountId = account;

      const revision = this.repo.getRevision();
      const report = await this.engine.sync();
      if (this.auth?.hasGroupAccess()) await this.groups?.sync();
      this.lastRevisionSynced = report.pulled.length ? this.repo.getRevision() : revision;
      this.set({ state: 'synced', at: Date.now(), report });
      if (this.repo.getRevision() !== this.lastRevisionSynced) this.schedule();
    } catch (err) {
      if (err instanceof AuthRequiredError) {
        if (retryOnAuth) {
          await new Promise((resolve) => window.setTimeout(resolve, AUTH_RETRY_MS));
          return this.attempt(false);
        }
        this.auth?.invalidate();
        this.set({ state: 'needsReconnect', ...(err.message ? { reason: err.message } : {}) });
      } else {
        this.set({ state: 'error', error: err });
      }
    }
  }

  hasGroupAccess(): boolean {
    return this.auth?.hasGroupAccess() ?? false;
  }

  /**
   * Call from a click handler: asks Google for the group-files permission, then syncs
   * the groups. Resolves to whether the user granted it.
   */
  async requestGroupAccess(): Promise<boolean> {
    if (!this.auth) return false;
    const granted = await this.auth.requestGroupAccess();
    // A background sync may be running; let it finish, then sync again with the groups.
    if (granted && this.status.state === 'syncing') this.schedule();
    else if (granted) await this.syncNow();
    return granted;
  }

  /** The group-file adapter, for actions offered only when Drive is configured. */
  requireGroupFiles(): GoogleGroupFiles {
    if (!this.groupFiles) throw new Error('Google Drive is not configured');
    return this.groupFiles;
  }

  /** A current access token, for Google UI components such as the Picker. */
  token(): Promise<string> {
    if (!this.auth) throw new Error('Google Drive is not configured');
    return this.auth.getAccessToken(false);
  }

  private schedule(): void {
    if (!this.connected) return;
    clearTimeout(this.debounce);
    this.debounce = window.setTimeout(() => void this.syncNow(), DEBOUNCE_MS);
  }

  private set(status: SyncStatus): void {
    this.status = status;
    for (const l of this.listeners) l();
  }
}

export interface Services {
  repo: Repository;
  sync: SyncController;
  notifier: Notifier;
  /** False when the device store could not open: everything lives in memory and is lost on reload. */
  persistent: boolean;
  replanReminders(): void;
}

const PLATFORM = isNative ? 'android' : 'web';

function deviceId(): string {
  const key = 'kavanu.deviceId';
  let id = localStorage.getItem(key);
  if (!id) {
    id = `${PLATFORM}_${crypto.randomUUID().slice(0, 8)}`;
    localStorage.setItem(key, id);
  }
  return id;
}

/**
 * Asks the browser not to clear the app's data when the device runs short of space. Only once
 * there is something to keep: Firefox asks the person, and remembers the answer.
 */
function requestPersistentStorage(): void {
  void navigator.storage
    ?.persisted?.()
    .then((already) => (already ? true : navigator.storage.persist()))
    .catch(() => false); // Best effort: without it the data is still stored, just evictable.
}

/**
 * Google blocks its browser sign-in inside an embedded web view, so the Android
 * app asks Android itself for the token. Both use the same Web client ID.
 */
function createAuth(clientId: string | undefined): AccessTokenSource | null {
  if (!clientId) return null;
  return isNative ? new NativeGoogleAuth(clientId) : new GoogleAuth(clientId);
}

export async function createServices(): Promise<Services> {
  const { store, persistent } = await openLocalStore();
  const id = deviceId();
  const repo = new Repository(store, id);
  await repo.load();
  if (persistent && repo.tracks().length > 0) requestPersistentStorage();

  // Only the platform: earlier versions also stored the browser's user agent, which nothing read.
  const device = repo.manifestValue(`device:${id}`);
  if (!device || (typeof device === 'object' && 'label' in device)) {
    await repo.setManifestValue(`device:${id}`, { platform: PLATFORM });
  }

  // The weekly parasha differs between Israel and elsewhere; start from the device language.
  if (repo.setting<boolean | null>('israel', null) === null) {
    await repo.setSetting('israel', defaultsForLanguage(navigator.language).israel);
  }

  const notifier = createNotifier();
  let replanTimer: number | undefined;
  const replanReminders = () => {
    // Coalesce bursts of changes into one pass over the OS scheduler.
    clearTimeout(replanTimer);
    replanTimer = window.setTimeout(() => {
      void notifier.reconcile(
        planReminders(repo.tracks(), repo.context, new Date(), {
          windowDays: notifier.windowDays,
          locale: repo.setting('locale', 'en'),
        }),
      );
    }, 250);
  };
  repo.subscribe(replanReminders);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') replanReminders();
  });
  window.setInterval(replanReminders, 60 * 60_000);
  replanReminders();

  const sync = new SyncController(repo, store, createAuth(import.meta.env.VITE_GOOGLE_CLIENT_ID || undefined));
  await sync.groups?.load();
  void sync.resume();

  return { repo, sync, notifier, persistent, replanReminders };
}
