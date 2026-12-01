import { describe, expect, it } from 'vitest';
import { AuthRequiredError } from '../../src/platform/googleAuth';
import { DriveHttpError, DriveResponseError, GoogleDrive, driveFetch, type DriveFetchDeps } from '../../src/platform/googleDrive';

function driveError(status: number, reason?: string): Response {
  const body = reason ? JSON.stringify({ error: { errors: [{ reason }] } }) : '';
  return new Response(body, { status });
}

/** A fetch that answers from a script, and records each wait between attempts. */
function scripted(responses: Response[]) {
  const waits: number[] = [];
  let calls = 0;
  const deps: DriveFetchDeps = {
    fetch: async () => {
      const next = responses[calls++];
      if (!next) throw new Error('no more responses');
      return next;
    },
    sleep: async (ms) => {
      waits.push(ms);
    },
    timeoutMs: 1000,
    bodyTimeoutMs: 1000,
  };
  return { deps, waits, calls: () => calls };
}

const token = async () => 'tok';

/** A response whose body arrives after `bodyMs` (never, when null), and fails if the request is abandoned first. */
function slowBody(bodyMs: number | null): DriveFetchDeps['fetch'] {
  return async (_input, init) => {
    const signal = init?.signal;
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        const timer =
          bodyMs === null
            ? undefined
            : setTimeout(() => {
                controller.enqueue(new TextEncoder().encode('{"big":true}'));
                controller.close();
              }, bodyMs);
        signal?.addEventListener('abort', () => {
          clearTimeout(timer);
          controller.error(signal.reason);
        });
      },
    });
    return new Response(stream);
  };
}

describe('driveFetch timeouts', () => {
  it('lets a body that is slower than the first answer finish within its own, longer limit', async () => {
    const deps: DriveFetchDeps = { fetch: slowBody(60), sleep: async () => {}, timeoutMs: 20, bodyTimeoutMs: 500 };
    const res = await driveFetch(token, 'https://x', {}, deps);
    expect(await res.json()).toEqual({ big: true });
  });

  it('gives up on a body that never arrives, as a timeout', async () => {
    const deps: DriveFetchDeps = { fetch: slowBody(null), sleep: async () => {}, timeoutMs: 20, bodyTimeoutMs: 80 };
    const res = await driveFetch(token, 'https://x', {}, deps);
    const err = await res.json().catch((e: unknown) => e);
    expect(err).toMatchObject({ name: 'TimeoutError' });
  });
});

describe('driveFetch', () => {
  it.each([
    ['a 503', [driveError(503), new Response('{}')], 2],
    ['a 429', [driveError(429), new Response('{}')], 2],
    ['a rate-limit 403', [driveError(403, 'userRateLimitExceeded'), new Response('{}')], 2],
    ['a success', [new Response('{}')], 1],
  ])('retries %s and returns the success that follows', async (_name, responses, expectedCalls) => {
    const s = scripted(responses);
    const res = await driveFetch(token, 'https://x', {}, s.deps);
    expect(res.ok).toBe(true);
    expect(s.calls()).toBe(expectedCalls);
  });

  it('gives up after its last retry and reports the status', async () => {
    const s = scripted([driveError(500), driveError(500), driveError(500), driveError(500)]);
    const err = await driveFetch(token, 'https://x', {}, s.deps).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(DriveHttpError);
    expect((err as DriveHttpError).status).toBe(500);
    expect(s.waits).toHaveLength(3);
    expect(s.waits).toEqual([...s.waits].sort((a, b) => a - b));
  });

  it.each([
    ['a plain 403', 403, undefined, true],
    ['a 404', 404, undefined, true],
    ['a 400', 400, undefined, false],
  ])('does not retry %s, and says whether access is denied', async (_name, status, reason, denied) => {
    const s = scripted([driveError(status, reason)]);
    const err = await driveFetch(token, 'https://x', {}, s.deps).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(DriveHttpError);
    expect((err as DriveHttpError).accessDenied).toBe(denied);
    expect(s.calls()).toBe(1);
  });

  it('does not resend a POST after a server error, which may have been carried out', async () => {
    const s = scripted([driveError(503), new Response('{}')]);
    const err = await driveFetch(token, 'https://x', { method: 'POST' }, s.deps).catch((e: unknown) => e);
    expect((err as DriveHttpError).status).toBe(503);
    expect(s.calls()).toBe(1);
  });

  it('resends a POST that Drive refused for its rate limit', async () => {
    const s = scripted([driveError(429), new Response('{}')]);
    expect((await driveFetch(token, 'https://x', { method: 'POST' }, s.deps)).ok).toBe(true);
  });

  it('does not report a full Drive as missing access', async () => {
    const s = scripted([driveError(403, 'storageQuotaExceeded')]);
    const err = (await driveFetch(token, 'https://x', {}, s.deps).catch((e: unknown) => e)) as DriveHttpError;
    expect(err.quotaExceeded).toBe(true);
    expect(err.accessDenied).toBe(false);
  });

  it('turns a 401 into a request to sign in again', async () => {
    const s = scripted([driveError(401)]);
    await expect(driveFetch(token, 'https://x', {}, s.deps)).rejects.toBeInstanceOf(AuthRequiredError);
  });
});

/** A Drive that answers each request, in order, with the given JSON bodies. */
function driveAnswering(...bodies: unknown[]) {
  const queue = [...bodies];
  return new GoogleDrive(async () => 'tok', {
    fetch: async () => new Response(JSON.stringify(queue.shift())),
    sleep: async () => {},
    timeoutMs: 1000,
    bodyTimeoutMs: 1000,
  });
}

const file = { id: 'f1', name: 'tracks.json', version: '7' };

describe('GoogleDrive', () => {
  it('list follows every page and keeps only the app\'s .json files', async () => {
    const drive = driveAnswering(
      { files: [file, { id: 'f2', name: 'notes.txt', version: '1' }], nextPageToken: 'next' },
      { files: [{ id: 'f3', name: 'goals.json', version: '2' }] },
    );
    expect(await drive.list()).toEqual([
      { id: 'f1', name: 'tracks', version: '7' },
      { id: 'f3', name: 'goals', version: '2' },
    ]);
  });

  it('account returns the permission id, and the email only when Drive gave one', async () => {
    expect(await driveAnswering({ user: { permissionId: 'p1', emailAddress: 'a@example.org' } }).account()).toEqual({ id: 'p1', email: 'a@example.org' });
    expect(await driveAnswering({ user: { permissionId: 'p1' } }).account()).toEqual({ id: 'p1', email: undefined });
  });

  it.each([
    ['list without files', (d: GoogleDrive) => d.list(), { nothing: true }],
    ['list with a file lacking a version', (d: GoogleDrive) => d.list(), { files: [{ id: 'f1', name: 'a.json' }] }],
    ['create answered with a non-object', (d: GoogleDrive) => d.create('a', {}), 'ok'],
    ['update without an id', (d: GoogleDrive) => d.update('f1', {}), { name: 'a.json', version: '1' }],
    ['account without a permission id', (d: GoogleDrive) => d.account(), { user: {} }],
  ])('rejects a malformed answer as a Drive response error: %s', async (_name, run, body) => {
    const err = await run(driveAnswering(body)).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(DriveResponseError);
  });
});
