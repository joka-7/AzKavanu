import { z, type DrivePort, type RemoteFile } from '@kavanu/core';
import { readBoundedJson } from './boundedJson';
import { AuthRequiredError } from './googleAuth';

export const API = 'https://www.googleapis.com/drive/v3';
export const UPLOAD = 'https://www.googleapis.com/upload/drive/v3';

/** Drive's reasons for a 403 that means "slow down", not "no access". */
const RATE_LIMIT_REASONS = new Set(['rateLimitExceeded', 'userRateLimitExceeded']);

export class DriveHttpError extends Error {
  constructor(
    readonly status: number,
    /** Drive's own reason code from the error body, when it gave one. */
    readonly reason?: string,
  ) {
    super(`Drive request failed (${status}${reason ? `: ${reason}` : ''})`);
  }

  get rateLimited(): boolean {
    return this.status === 429 || (this.status === 403 && this.reason !== undefined && RATE_LIMIT_REASONS.has(this.reason));
  }

  /** The owner's Drive storage is full. */
  get quotaExceeded(): boolean {
    return this.status === 403 && this.reason === 'storageQuotaExceeded';
  }

  /** The file is gone, or this account may not open it. */
  get accessDenied(): boolean {
    return this.status === 404 || (this.status === 403 && !this.rateLimited && !this.quotaExceeded);
  }

  /**
   * A rate limit means Drive refused the request unread, so any request may be sent again. A server
   * error may come after the change was made, so only requests that are safe to repeat are: a
   * repeated POST could create a second file or send an invitation email twice.
   */
  retryable(method: string): boolean {
    return this.rateLimited || (this.status >= 500 && method.toUpperCase() !== 'POST');
  }
}

/** Drive answered with something this app does not understand, so it cannot tell what happened. */
export class DriveResponseError extends Error {
  constructor(cause: unknown) {
    super('Drive answered in an unexpected form', { cause });
  }
}

/** Reads a Drive answer through its schema; a wrong shape is a DriveResponseError, not a damaged-data error. */
export function readDrive<S extends z.ZodType>(schema: S, body: unknown): z.infer<S> {
  const parsed = schema.safeParse(body);
  if (!parsed.success) throw new DriveResponseError(parsed.error);
  return parsed.data;
}

export interface DriveFetchDeps {
  readonly fetch: typeof fetch;
  readonly sleep: (ms: number) => Promise<void>;
  /** A request that has not started to answer by then is abandoned, so a sync cannot hang forever. */
  readonly timeoutMs: number;
  /** Once it has answered, reading the body may take this long: a big document on a slow network needs more. */
  readonly bodyTimeoutMs: number;
}

export const defaultDeps: DriveFetchDeps = {
  fetch: (input, init) => fetch(input, init),
  sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  timeoutMs: 30_000,
  bodyTimeoutMs: 120_000,
};

/** Waits before each retry of a rate-limited or failed request; growing, so a busy Drive gets room. */
const RETRY_DELAYS_MS = [1_000, 4_000, 16_000] as const;

const errorBodySchema = z.object({ error: z.object({ errors: z.array(z.object({ reason: z.string() })) }) });

async function errorReason(res: Response): Promise<string | undefined> {
  try {
    return errorBodySchema.parse(await res.json()).error.errors[0]?.reason;
  } catch {
    return undefined; // An error without a JSON body has no reason to give.
  }
}

export async function driveFetch(
  getToken: () => Promise<string>,
  url: string,
  init: RequestInit = {},
  deps: DriveFetchDeps = defaultDeps,
): Promise<Response> {
  for (let attempt = 0; ; attempt++) {
    const token = await getToken();
    // Headers, not an object spread: a caller may pass a Headers instance or pairs, which a spread would lose.
    const headers = new Headers(init.headers);
    headers.set('Authorization', `Bearer ${token}`);
    const abandon = new AbortController();
    const giveUpAfter = (ms: number) => setTimeout(() => abandon.abort(new DOMException('The request timed out', 'TimeoutError')), ms);
    const answerTimer = giveUpAfter(deps.timeoutMs);
    let res: Response;
    try {
      res = await deps.fetch(url, { ...init, headers, signal: abandon.signal });
    } finally {
      clearTimeout(answerTimer);
    }
    // Aborting a request that has finished does nothing, so this timer needs no cancelling.
    giveUpAfter(deps.bodyTimeoutMs);
    if (res.status === 401) throw new AuthRequiredError('Google session expired');
    if (res.ok) return res;
    const err = new DriveHttpError(res.status, await errorReason(res));
    const delay = RETRY_DELAYS_MS[attempt];
    if (!err.retryable(init.method ?? 'GET') || delay === undefined) throw err;
    await deps.sleep(delay);
  }
}

export function multipartBody(meta: object, content: unknown): FormData {
  const form = new FormData();
  form.append('metadata', new Blob([JSON.stringify(meta)], { type: 'application/json' }));
  form.append('file', new Blob([JSON.stringify(content)], { type: 'application/json' }));
  return form;
}
const FIELDS = 'id,name,version';

const driveFileSchema = z.object({ id: z.string(), name: z.string(), version: z.string() });
type DriveFile = z.infer<typeof driveFileSchema>;
const fileListSchema = z.object({ files: z.array(driveFileSchema), nextPageToken: z.string().optional() });
const accountSchema = z.object({ user: z.object({ permissionId: z.string(), emailAddress: z.string().optional() }) });

function toRemote(f: DriveFile): RemoteFile {
  return { id: f.id, name: f.name.replace(/\.json$/, ''), version: f.version };
}

/** Drive REST adapter confined to the hidden per-app `appDataFolder`. */
export class GoogleDrive implements DrivePort {
  constructor(
    private readonly getToken: () => Promise<string>,
    private readonly deps: DriveFetchDeps = defaultDeps,
  ) {}

  private call(url: string, init: RequestInit = {}): Promise<Response> {
    return driveFetch(this.getToken, url, init, this.deps);
  }

  async list(): Promise<RemoteFile[]> {
    const out: RemoteFile[] = [];
    let pageToken: string | undefined;
    do {
      const q = new URLSearchParams({ spaces: 'appDataFolder', pageSize: '1000', fields: `nextPageToken,files(${FIELDS})` });
      if (pageToken) q.set('pageToken', pageToken);
      const body = readDrive(fileListSchema, await (await this.call(`${API}/files?${q}`)).json());
      out.push(...body.files.filter((f) => f.name.endsWith('.json')).map(toRemote));
      pageToken = body.nextPageToken;
    } while (pageToken);
    return out;
  }

  async download(id: string): Promise<unknown> {
    return readBoundedJson(await this.call(`${API}/files/${encodeURIComponent(id)}?alt=media`));
  }

  async create(name: string, content: unknown): Promise<RemoteFile> {
    const form = multipartBody({ name: `${name}.json`, parents: ['appDataFolder'], mimeType: 'application/json' }, content);
    const res = await this.call(`${UPLOAD}/files?uploadType=multipart&fields=${FIELDS}`, { method: 'POST', body: form });
    return toRemote(readDrive(driveFileSchema, await res.json()));
  }

  async update(id: string, content: unknown): Promise<RemoteFile> {
    const res = await this.call(`${UPLOAD}/files/${encodeURIComponent(id)}?uploadType=media&fields=${FIELDS}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(content),
    });
    return toRemote(readDrive(driveFileSchema, await res.json()));
  }

  async remove(id: string): Promise<void> {
    await this.call(`${API}/files/${encodeURIComponent(id)}`, { method: 'DELETE' });
  }

  /** The signed-in Google account: a stable id, used to keep two people's data apart, and its email. */
  async account(): Promise<{ id: string; email: string | undefined }> {
    const { user } = readDrive(accountSchema, await (await this.call(`${API}/about?fields=user(permissionId,emailAddress)`)).json());
    return { id: user.permissionId, email: user.emailAddress };
  }
}
