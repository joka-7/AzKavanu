/**
 * Google Identity Services token model. A browser-only app cannot hold a
 * refresh token, so access tokens last about an hour. The token lives in memory and in
 * `sessionStorage`, so a reload keeps sync going; it is never put in `localStorage` (which
 * outlives the tab) or in logs. A tab with no token asks the other open tabs of this app for
 * theirs over a same-origin BroadcastChannel, so a link that opens the app in a new tab (coming back
 * from another study app) does not ask to sign in again.
 */
/** The hidden per-app folder: everything sync needs. */
export const SYNC_SCOPE = 'https://www.googleapis.com/auth/drive.appdata';
/** Only files this app created or the user picked: the shared group files. */
export const GROUP_SCOPE = 'https://www.googleapis.com/auth/drive.file';

interface TokenResponse {
  access_token?: string;
  expires_in?: number;
  /** Space-separated scopes the token carries, including ones granted earlier. */
  scope?: string;
  error?: string;
}
interface TokenClient {
  requestAccessToken(opts?: { prompt?: string; scope?: string }): void;
}
declare global {
  interface Window {
    google?: {
      accounts: {
        oauth2: {
          initTokenClient(cfg: {
            client_id: string;
            scope: string;
            callback: (r: TokenResponse) => void;
            error_callback?: (e: { type: string }) => void;
            login_hint?: string;
          }): TokenClient;
          revoke(token: string, done?: () => void): void;
        };
      };
    };
  }
}

/** Where Drive access tokens come from: Google's browser popup, or Android itself. */
export interface AccessTokenSource {
  /** `interactive` may show Google UI, so pass true only from a user gesture. */
  getAccessToken(interactive: boolean): Promise<string>;
  /** A new token even if the current one is still valid; call only from a user gesture. */
  renew(): Promise<string>;
  /** The token is gone or about to expire, and only a user gesture can renew it. */
  needsRenewal(): boolean;
  /** The signed-in account's email, so a renewal can skip Google's account chooser. */
  setAccountHint(email: string): void;
  /** Load what a renewal needs ahead of time, so the gesture is not lost waiting for it. */
  preload(): void;
  /** Forget the cached token, after Drive rejected it. */
  invalidate(): void;
  signOut(): Promise<void>;
  /** Whether the user has let the app reach group files (`GROUP_SCOPE`). */
  hasGroupAccess(): boolean;
  /** Asks Google for `GROUP_SCOPE`; call only from a user gesture. Resolves to whether it was granted. */
  requestGroupAccess(): Promise<boolean>;
}

export class AuthRequiredError extends Error {
  constructor(message = 'Google sign-in required') {
    super(message);
  }
}

let gisLoading: Promise<void> | null = null;
function loadGis(): Promise<void> {
  gisLoading ??= new Promise<void>((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client';
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => {
      gisLoading = null;
      reject(new Error('Could not load Google sign-in'));
    };
    document.head.appendChild(s);
  });
  return gisLoading;
}

const SESSION_KEY = 'kavanu:google-token';
/** Which permissions were granted (never the token), so a restart knows groups are allowed before it has a token. */
const SCOPES_KEY = 'kavanu:google-scopes';
/** Renew this far ahead of expiry, at the next tap, so sync does not stop for the hour boundary. */
const RENEW_AHEAD_MS = 5 * 60_000;

function readScopes(): string[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(SCOPES_KEY) ?? '[]');
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}
function writeScopes(scopes: readonly string[]): void {
  try {
    if (scopes.length) localStorage.setItem(SCOPES_KEY, JSON.stringify(scopes));
    else localStorage.removeItem(SCOPES_KEY);
  } catch {
    // Without storage the next start asks Google again; nothing is lost.
  }
}
/** A token this close to expiry is treated as expired, so a request in flight does not outlive it. */
const EXPIRY_MARGIN_MS = 60_000;

interface StoredToken {
  token: string;
  expiresAt: number;
  granted: string[];
}

function isStoredToken(v: unknown): v is StoredToken {
  if (typeof v !== 'object' || v === null) return false;
  const r = v as Record<string, unknown>;
  return (
    typeof r.token === 'string' &&
    typeof r.expiresAt === 'number' &&
    Array.isArray(r.granted) &&
    r.granted.every((g) => typeof g === 'string')
  );
}

/** Storage can be missing or throw (private windows, blocked site data); the token then stays in memory only. */
function readStored(): StoredToken | null {
  try {
    const raw = sessionStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    return isStoredToken(parsed) ? parsed : null;
  } catch {
    return null;
  }
}
function writeStored(value: StoredToken | null): void {
  try {
    if (value) sessionStorage.setItem(SESSION_KEY, JSON.stringify(value));
    else sessionStorage.removeItem(SESSION_KEY);
  } catch {
    // Memory still holds the token; a reload will ask to reconnect.
  }
}

const CHANNEL_NAME = 'kavanu:google-token';
/** How long a new tab waits for another open tab to hand over its token. */
const HANDOVER_WAIT_MS = 400;

/** `signedOut`: this tab disconnected Drive, so every other tab must forget the token too. */
type ChannelMessage = { type: 'request' } | { type: 'token'; value: StoredToken } | { type: 'signedOut' };

function isChannelMessage(v: unknown): v is ChannelMessage {
  if (typeof v !== 'object' || v === null) return false;
  const r = v as Record<string, unknown>;
  return r.type === 'request' || r.type === 'signedOut' || (r.type === 'token' && isStoredToken(r.value));
}

/** Revokes a token at Google. It works after a reload too, when the sign-in script was never loaded. */
async function revokeAtGoogle(token: string): Promise<void> {
  await loadGis();
  await new Promise<void>((done) => window.google?.accounts.oauth2.revoke(token, done));
}

export class GoogleAuth implements AccessTokenSource {
  private token: string | null = null;
  private expiresAt = 0;
  private granted = new Set<string>(readScopes());
  private channel: BroadcastChannel | null = null;
  private accountHint: string | undefined;
  /** Settles once a token from another tab has been adopted, or none came. */
  private handover: Promise<void> = Promise.resolve();

  constructor(
    private readonly clientId: string,
    private readonly revoke: (token: string) => Promise<void> = revokeAtGoogle,
  ) {
    const stored = readStored();
    if (stored && Date.now() < stored.expiresAt - EXPIRY_MARGIN_MS) {
      this.token = stored.token;
      this.expiresAt = stored.expiresAt;
      this.granted = new Set(stored.granted);
    } else if (stored) {
      writeStored(null);
    }
    this.openChannel();
  }

  private hasValidToken(): boolean {
    return this.token !== null && Date.now() < this.expiresAt - EXPIRY_MARGIN_MS;
  }

  /** Answers other tabs' requests, and, with no token of its own, asks them for one. */
  private openChannel(): void {
    if (typeof BroadcastChannel === 'undefined') return;
    const channel = new BroadcastChannel(CHANNEL_NAME);
    this.channel = channel;
    let adopt: (() => void) | null = null;
    channel.onmessage = (e: MessageEvent<unknown>) => {
      if (!isChannelMessage(e.data)) return;
      if (e.data.type === 'signedOut') {
        this.forget();
        return;
      }
      if (e.data.type === 'request') {
        if (this.token && this.hasValidToken()) {
          channel.postMessage({ type: 'token', value: { token: this.token, expiresAt: this.expiresAt, granted: [...this.granted] } } satisfies ChannelMessage);
        }
        return;
      }
      const offered = e.data.value;
      if (this.hasValidToken() || Date.now() >= offered.expiresAt - EXPIRY_MARGIN_MS) return;
      this.token = offered.token;
      this.expiresAt = offered.expiresAt;
      this.granted = new Set(offered.granted);
      writeStored(offered);
      adopt?.();
    };
    if (this.hasValidToken()) return;
    this.handover = new Promise<void>((resolve) => {
      adopt = resolve;
      window.setTimeout(resolve, HANDOVER_WAIT_MS);
      channel.postMessage({ type: 'request' } satisfies ChannelMessage);
    });
  }

  invalidate(): void {
    this.token = null;
    writeStored(null);
  }

  private forget(): void {
    this.token = null;
    this.granted = new Set();
    writeStored(null);
  }

  /** Stop answering other tabs. */
  close(): void {
    this.channel?.close();
    this.channel = null;
  }

  /**
   * `interactive` must only be true in response to a user gesture. Google's browser flow always
   * opens a popup, even to renew a token the person already approved, and a popup opened from a
   * background sync can appear at a random moment or ride on an unrelated tap. So without a valid
   * token a background call fails with AuthRequiredError and the app asks for a reconnect instead.
   */
  async getAccessToken(interactive: boolean): Promise<string> {
    await this.handover;
    if (this.token && this.hasValidToken()) return this.token;
    if (!interactive) throw new AuthRequiredError('Google sign-in expired');
    return this.request(`${SYNC_SCOPE} ${GROUP_SCOPE}`);
  }

  hasGroupAccess(): boolean {
    return this.granted.has(GROUP_SCOPE);
  }

  renew(): Promise<string> {
    return this.request(`${SYNC_SCOPE} ${GROUP_SCOPE}`);
  }

  needsRenewal(): boolean {
    return this.token === null || Date.now() >= this.expiresAt - RENEW_AHEAD_MS;
  }

  setAccountHint(email: string): void {
    this.accountHint = email;
  }

  preload(): void {
    void loadGis().catch(() => {}); // A failed load is retried, and reported, by the renewal that needs it.
  }

  async requestGroupAccess(): Promise<boolean> {
    await this.request(`${SYNC_SCOPE} ${GROUP_SCOPE}`);
    return this.hasGroupAccess();
  }

  private async request(scope: string): Promise<string> {
    await loadGis();
    const oauth2 = window.google?.accounts.oauth2;
    if (!oauth2) throw new Error('Could not load Google sign-in');
    return new Promise<string>((resolve, reject) => {
      const client = oauth2.initTokenClient({
        client_id: this.clientId,
        scope,
        // With the account named, Google skips its chooser and the window closes by itself.
        ...(this.accountHint ? { login_hint: this.accountHint } : {}),
        callback: (r) => {
          if (r.error || !r.access_token) return reject(new AuthRequiredError(r.error));
          const granted = new Set((r.scope ?? '').split(' '));
          // Google's consent screen lets the user untick a permission; never swap a working
          // token for one that can no longer reach the app folder.
          if (!granted.has(SYNC_SCOPE)) return reject(new AuthRequiredError('Google did not grant access to the app folder'));
          this.token = r.access_token;
          this.expiresAt = Date.now() + (r.expires_in ?? 3600) * 1000;
          this.granted = granted;
          writeScopes([...granted]);
          writeStored({ token: r.access_token, expiresAt: this.expiresAt, granted: [...granted] });
          resolve(r.access_token);
        },
        error_callback: (e) => reject(new AuthRequiredError(e.type)),
      });
      // An empty prompt shows Google UI only when consent or account choice is actually needed.
      client.requestAccessToken({ prompt: '' });
    });
  }

  async signOut(): Promise<void> {
    const token = this.token;
    this.forget();
    writeScopes([]);
    this.channel?.postMessage({ type: 'signedOut' } satisfies ChannelMessage);
    if (token) await this.revoke(token);
  }
}
