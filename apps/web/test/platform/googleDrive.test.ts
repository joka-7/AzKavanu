import { describe, expect, it } from 'vitest';
import { AuthRequiredError } from '../../src/platform/googleAuth';
import { DriveHttpError, driveFetch, type DriveFetchDeps } from '../../src/platform/googleDrive';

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
  };
  return { deps, waits, calls: () => calls };
}

const token = async () => 'tok';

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
