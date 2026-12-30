import {
  GroupManager,
  Repository,
  RepositoryKeyBackup,
  SyncEngine,
  WebCryptoSealer,
  WebCryptoSigner,
  defaultsForLanguage,
  planReminders,
  toISODate,
  type DrivePort,
  type LocalStorePort,
  type SyncReport,
} from '@kavanu/core';
import { meetingNotifications } from './meetingReminders';
import { pinDeviceLocale, deviceLocale } from './deviceLanguage';
import { AuthRequiredError, GoogleAuth, type AccessTokenSource } from './platform/googleAuth';
import { GoogleDrive } from './platform/googleDrive';
import { GoogleGroupFiles } from './platform/googleGroupFiles';
import { openLocalStore } from './platform/idbStore';
import { prefs } from './platform/prefs';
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
/** The connected account's email, kept on this device only, so a renewal can skip Google's account chooser. */
const ACCOUNT_EMAIL_KEY = 'meta:accountEmail';
const DEBOUNCE_MS = 3000;
const INTERVAL_MS = 5 * 60_000;
/** On Android a renewal right after coming back to the app can fail before the screen is ready; one retry after this. */
const AUTH_RETRY_MS = 4000;
/** Android has not finished bringing the app forward when the page first becomes visible. */
const NATIVE_RESUME_DELAY_MS = 1500;

/** The Drive account the app syncs with, and the adapters that reach it. */
export interface Remote {
  readonly auth: AccessTokenSource;
  readonly drive: DrivePort & { account(): Promise<{ id: string; email: string | undefined }> };
  readonly groupFiles: GoogleGroupFiles;
  readonly groups: GroupManager;
}

/** Builds the Google adapters; the one place that knows which concrete classes back the app. */
export function googleRemote(repo: Repository, store: LocalStorePort, auth: AccessTokenSource): Remote {
  const token = () => auth.getAccessToken(false);
  const groupFiles = new GoogleGroupFiles(token);
  const keys = new RepositoryKeyBackup(repo);
  return {
    auth,
    drive: new GoogleDrive(token),
    groupFiles,
    groups: new GroupManager(repo, store, groupFiles, new WebCryptoSigner(store, keys), () => toISODate(new Date()), new WebCryptoSealer(store, keys)),
  };
}

/** The reason Google's sign-in gives when the browser stops its window from opening. */
export const POPUP_BLOCKED = 'popup_failed_to_open';

/** Owns Drive connection state and decides when to run the sync engine. */
export class SyncController {
  private status: SyncStatus;
  private listeners = new Set<() => void>();
  private readonly auth: AccessTokenSource | null;
  private readonly drive: Remote['drive'] | null = null;
  private engine: SyncEngine | null = null;
  /** Present only when Google sign-in is configured. */
  groups: GroupManager | null = null;
  groupFiles: GoogleGroupFiles | null = null;
  /** Drive permission id of the connected account, once known. */
  accountId: string | null = null;
  private debounce: number | undefined;
  /** The sync under way, so an action that needs its result can wait for it. */
  private running: Promise<void> | null = null;
  private renewing = false;
  /** A renewal in progress, shared so a tap and the Reconnect button never open two Google windows. */
  private renewal: Promise<void> | null = null;
  /** The person closed Google's window: stop opening it on every tap until they reconnect themselves. */
  private gestureRenewalDeclined = false;
  /** Counts disconnects, so a renewal that was waiting on Google when one happened does not reconnect. */
  private disconnects = 0;
  private lastRevisionSynced = -1;

  /** `remote` is null when no Google client is configured: the app then works on this device only. */
  constructor(
    private readonly repo: Repository,
    private readonly store: LocalStorePort,
    remote: Remote | null,
  ) {
    this.auth = remote?.auth ?? null;
    if (!remote) {
      this.status = { state: 'unconfigured' };
      return;
    }
    const auth = remote.auth;
    this.drive = remote.drive;
    this.engine = new SyncEngine(repo, this.drive, store);
    this.groupFiles = remote.groupFiles;
    this.groups = remote.groups;
    // A connected app renews its sign-in at startup, so say "syncing", not "needs reconnect", until that fails.
    this.status = { state: prefs.get(CONNECTED_FLAG) ? 'syncing' : 'disconnected' };

    repo.subscribe(() => this.schedule());
    window.addEventListener('online', () => void this.syncNow());
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') window.setTimeout(() => void this.syncNow(), isNative ? NATIVE_RESUME_DELAY_MS : 0);
    });
    window.setInterval(() => void this.syncNow(), INTERVAL_MS);
    if (!isNative) {
      // A browser renews only from a tap: the first tap after the hour runs out renews quietly.
      // Not on a link: it opens another site, and Google's window beside it looks like a fault.
      document.addEventListener('click', (e) => !(e.target instanceof Element && e.target.closest('a[href]')) && this.renewOnGesture(), { capture: true });
      if (this.connected) auth.preload();
      void store.get(ACCOUNT_EMAIL_KEY).then((email) => typeof email === 'string' && email && auth.setAccountHint(email));
    }
  }

  subscribe = (l: () => void) => {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  };
  getStatus = (): SyncStatus => this.status;

  get connected(): boolean {
    return !!prefs.get(CONNECTED_FLAG);
  }

  /**
   * Loads Google's sign-in before the tap that needs it. A browser lets a window open only from the
   * tap itself, so if the script is still loading when the tap lands, the window is blocked.
   */
  prepareSignIn(): void {
    if (!isNative) this.auth?.preload();
  }

  /** Call from a click handler: may open Google's consent popup. */
  async connect(): Promise<void> {
    this.gestureRenewalDeclined = false;
    await this.renew(false);
  }

  /**
   * Called on every tap in a browser. When the sign-in has run out, or is about to, renews it from
   * this tap, so the reconnect banner rarely shows; with the account known, Google's window closes
   * by itself. Not again after the person closed that window, until they reconnect.
   */
  renewOnGesture(): void {
    if (!this.auth || !this.connected || this.gestureRenewalDeclined || this.status.state === 'accountMismatch') return;
    if (this.status.state !== 'needsReconnect' && !this.auth.needsRenewal()) return;
    void this.renew(true);
  }

  /**
   * Settles when the renewal a tap started has finished (it never rejects; a refusal shows as
   * `needsReconnect`). An action tapped while sign-in has run out calls this first: the tap that
   * triggered the action is the one that opens Google's window, so the action must wait for it.
   */
  renewed(): Promise<void> {
    return this.renewal ?? Promise.resolve();
  }

  private renew(fromGesture: boolean): Promise<void> {
    this.renewal ??= this.runRenewal(fromGesture).finally(() => {
      this.renewal = null;
    });
    return this.renewal;
  }

  /** True while a renewal is under way, so the page can say why Google's window flashes open. */
  isRenewing = (): boolean => this.renewing;

  private setRenewing(on: boolean): void {
    this.renewing = on;
    for (const l of this.listeners) l();
  }

  private async runRenewal(fromGesture: boolean): Promise<void> {
    if (!this.auth) return;
    const disconnects = this.disconnects;
    this.setRenewing(true);
    try {
      await this.auth.renew();
      // The tap that started this renewal may have been on Disconnect: then drop the new token too.
      if (this.disconnects !== disconnects) return await this.auth.signOut();
      prefs.set(CONNECTED_FLAG, '1');
      await this.syncNow();
    } catch (err) {
      // A closed or dismissed Google window is not a failure: stay ready for a tap on Reconnect.
      if (err instanceof AuthRequiredError) {
        if (fromGesture) this.gestureRenewalDeclined = true;
        if (this.status.state !== 'synced') this.set({ state: 'needsReconnect', ...(err.message ? { reason: err.message } : {}) });
      } else this.set({ state: 'error', error: err });
    } finally {
      this.setRenewing(false);
    }
  }

  async disconnect(): Promise<void> {
    this.disconnects++;
    prefs.remove(CONNECTED_FLAG);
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

  /** Deletes the app's hidden folder contents from Drive and stops syncing. On failure the connection stays, so it can be tried again. */
  async deleteDriveData(): Promise<void> {
    if (!this.engine) return;
    await this.renewed();
    clearTimeout(this.debounce);
    // Off first: a sync starting in the middle would upload again what was just deleted.
    prefs.remove(CONNECTED_FLAG);
    try {
      await this.engine.deleteRemote();
    } catch (err) {
      prefs.set(CONNECTED_FLAG, '1');
      throw err;
    }
    await this.disconnect();
  }

  /** Dates what a device with a wrong clock saved as of now, then syncs. Only on the person's word that this device's clock is right. */
  async fixDates(): Promise<void> {
    if (!this.engine) return;
    await this.renewed();
    await this.engine.fixDates();
    await this.syncNow();
  }

  /** Silent attempt at startup; falls back to asking the user to reconnect. */
  async resume(): Promise<void> {
    if (this.connected) await this.syncNow();
  }

  async syncNow(): Promise<void> {
    if (!this.engine || !this.drive || !this.connected || this.running) return;
    if (this.status.state === 'accountMismatch') return;
    if (!navigator.onLine) return this.set({ state: 'offline' });
    this.set({ state: 'syncing' });
    this.running = this.attempt(isNative).finally(() => {
      this.running = null;
    });
    await this.running;
  }

  /**
   * Settles once a sync that began after this call has ended, so what the person's other devices saved
   * is here. A sync already under way may have read Drive too early, so it is waited for and followed by
   * another. Like `syncNow` it never rejects: a failed sync shows in the status and the caller goes on.
   */
  async caughtUp(): Promise<void> {
    await this.renewed();
    await this.running;
    await this.syncNow();
  }

  private async attempt(retryOnAuth: boolean): Promise<void> {
    if (!this.engine || !this.drive) return;
    try {
      const { id: account, email } = await this.drive.account();
      if (email && this.auth) {
        this.auth.setAccountHint(email);
        await this.store.set(ACCOUNT_EMAIL_KEY, email);
      }
      // A saved value that is not an account id is no binding: this sign-in binds the device again.
      const saved = await this.store.get(ACCOUNT_KEY);
      const bound = typeof saved === 'string' ? saved : undefined;
      if (bound && bound !== account) return this.set({ state: 'accountMismatch' });
      if (!bound) await this.store.set(ACCOUNT_KEY, account);
      this.accountId = account;

      const revision = this.repo.getRevision();
      const report = await this.engine.sync();
      if (this.auth?.hasGroupAccess()) await this.groups?.sync();
      // After the first sync, not before: a device new to this account follows the language chosen elsewhere once, then keeps its own.
      await pinDeviceLocale(this.repo);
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
    // This tap may be the one that started a renewal, which already asks for both permissions.
    if (this.renewal) {
      await this.renewal;
      return this.auth.hasGroupAccess();
    }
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
  replanReminders: () => void;
}

const PLATFORM = isNative ? 'android' : 'web';

/**
 * Before French existed, a device not set to English opened in Hebrew, and nothing was stored. People
 * who already use the app and never chose a language keep what they saw, instead of being switched.
 */
export async function keepEarlierLanguage(repo: Repository, language: string): Promise<void> {
  const chose = repo.setting<string | null>('locale', null) !== null;
  const usedBefore = repo.setting<boolean | null>('israel', null) !== null;
  if (chose || !usedBefore) return;
  await repo.seedSetting('locale', language.toLowerCase().startsWith('en') ? 'en' : 'he');
}

const DEVICE_ID_KEY = 'kavanu.deviceId';

const DEVICE_ID_STORE_KEY = 'meta:deviceId';

/**
 * The id is kept with the data as well as in the browser's small storage, because the language choice is
 * saved under it: if the small storage alone is cleared, the id comes back from the data instead of a new
 * one hiding every setting made on this device.
 */
export async function resolveDeviceId(store: LocalStorePort): Promise<string> {
  const stored = await store.get<unknown>(DEVICE_ID_STORE_KEY);
  const id = (typeof stored === 'string' && stored) || prefs.get(DEVICE_ID_KEY) || `${PLATFORM}_${crypto.randomUUID().slice(0, 8)}`;
  prefs.set(DEVICE_ID_KEY, id);
  if (stored !== id) await store.set(DEVICE_ID_STORE_KEY, id);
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

/**
 * The installed app and a browser tab can run side by side on one device, sharing one store. Each saves
 * without clobbering the other, but only learns of the other's saves when told: by a message when the
 * other saves, and again whenever this one comes back into view.
 */
function keepInstancesInStep(repo: Repository): void {
  const refresh = () => void repo.refresh().catch((err: unknown) => console.warn('Could not refresh from the device store', err));
  if (typeof BroadcastChannel !== 'undefined') {
    const channel = new BroadcastChannel('kavanu-data');
    repo.onPersisted(() => channel.postMessage('saved'));
    channel.onmessage = refresh;
  }
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') refresh();
  });
}

export async function createServices(): Promise<Services> {
  const { store, persistent } = await openLocalStore();
  const id = await resolveDeviceId(store);
  const repo = new Repository(store, id);
  await repo.load();
  if (persistent && repo.tracks().length > 0) requestPersistentStorage();
  keepInstancesInStep(repo);

  // Only the platform: earlier versions also stored the browser's user agent, which nothing read.
  // Not when the id could not be stored: it is new every visit, so each would add a ghost device to the Drive manifest.
  const device = repo.manifestValue(`device:${id}`);
  if (prefs.stored(DEVICE_ID_KEY) && (!device || (typeof device === 'object' && 'label' in device))) {
    await repo.setManifestValue(`device:${id}`, { platform: PLATFORM });
  }

  // The weekly parasha differs between Israel and elsewhere; start from the device language.
  await keepEarlierLanguage(repo, navigator.language);
  if (repo.setting<boolean | null>('israel', null) === null) {
    const defaults = defaultsForLanguage(navigator.language);
    // Seeded, not set: this device may be new to a Drive account whose language was chosen elsewhere, and that choice must win when it syncs.
    await repo.seedSetting('israel', defaults.israel);
    // Stored from the first run on, so a later change to the defaults never changes a person's language.
    await repo.seedSetting('locale', defaults.locale);
  }
  const auth = createAuth(import.meta.env.VITE_GOOGLE_CLIENT_ID || undefined);
  const sync = new SyncController(repo, store, auth ? googleRemote(repo, store, auth) : null);
  await sync.groups?.load();
  // After the groups are loaded: a plan without them would cancel the meeting reminders already set on Android.
  const notifier = createNotifier();
  let replanTimer: number | undefined;
  const replanReminders = () => {
    // Coalesce bursts of changes into one pass over the OS scheduler.
    clearTimeout(replanTimer);
    replanTimer = window.setTimeout(() => {
      const now = new Date();
      void notifier.reconcile(
        [
          ...planReminders(repo.tracks(), repo.context, now, {
            windowDays: notifier.windowDays,
            locale: deviceLocale(repo),
            quietOnRestDays: repo.setting('quietOnRestDays', false),
          }),
          ...meetingNotifications(repo, sync.groups?.groups() ?? [], now, notifier.windowDays),
        ].sort((x, y) => x.fireAt - y.fireAt),
      );
    }, 250);
  };
  repo.subscribe(replanReminders);
  sync.groups?.subscribe(replanReminders);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') replanReminders();
  });
  window.setInterval(replanReminders, 60 * 60_000);
  replanReminders();

  void sync.resume();

  return { repo, sync, notifier, persistent, replanReminders };
}
