import { describe, expect, it } from 'vitest';
import { DriveResponseError } from '../../src/platform/googleDrive';
import { GoogleGroupFiles } from '../../src/platform/googleGroupFiles';

function recording(body: unknown) {
  const urls: string[] = [];
  const files = new GoogleGroupFiles(async () => 'tok', {
    fetch: async (input) => {
      urls.push(String(input));
      return new Response(JSON.stringify(body));
    },
    sleep: async () => {},
    timeoutMs: 1000,
      bodyTimeoutMs: 1000,
  });
  return { files, urls };
}

describe('GoogleGroupFiles', () => {
  it('peopleWithAccess lists the named accounts other than the owner', async () => {
    const { files, urls } = recording({
      permissions: [
        { id: 'p0', type: 'user', role: 'owner', emailAddress: 'owner@example.org' },
        { id: 'p1', type: 'user', role: 'writer', emailAddress: 'eli@example.org', displayName: 'Eli' },
        { id: 'anyoneWithLink', type: 'anyone', role: 'reader' },
        { id: 'p2', type: 'user', role: 'reader', emailAddress: 'noa@example.org' },
      ],
    });

    const people = await files.peopleWithAccess('file1');

    expect(people).toEqual([
      { permissionId: 'p1', email: 'eli@example.org', role: 'writer' },
      { permissionId: 'p2', email: 'noa@example.org', role: 'reader' },
    ]);
    expect(urls[0]).toContain('/files/file1/permissions?');
  });

  it('remove moves the file to the Drive trash instead of deleting it for good', async () => {
    const requests: { url: string; method: string; body: unknown }[] = [];
    const files = new GoogleGroupFiles(async () => 'tok', {
      fetch: async (input, init) => {
        requests.push({ url: String(input), method: init?.method ?? 'GET', body: init?.body });
        return new Response('{}');
      },
      sleep: async () => {},
      timeoutMs: 1000,
      bodyTimeoutMs: 1000,
    });

    await files.remove('file1');

    expect(requests).toEqual([
      { url: 'https://www.googleapis.com/drive/v3/files/file1', method: 'PATCH', body: JSON.stringify({ trashed: true }) },
    ]);
  });

  it('version reports the version of a live file and refuses a trashed one', async () => {
    expect(await recording({ version: '4' }).files.version('f')).toBe('4');
    const err = await recording({ version: '4', trashed: true }).files.version('f').catch((e: unknown) => e);
    expect(err).toMatchObject({ status: 404 });
  });

  it('create reuses the Kavanu folder Drive already has, and returns the new file', async () => {
    const answers = [{ files: [{ id: 'folder1' }] }, { id: 'f1', version: '1' }];
    const files = new GoogleGroupFiles(async () => 'tok', {
      fetch: async () => new Response(JSON.stringify(answers.shift())),
      sleep: async () => {},
      timeoutMs: 1000,
      bodyTimeoutMs: 1000,
    });
    expect(await files.create('g', {})).toEqual({ id: 'f1', version: '1' });
  });

  it.each([
    ['create without a version', (f: GoogleGroupFiles) => f.create('g', {}), [{ files: [{ id: 'folder' }] }, { id: 'f1' }]],
    ['folder lookup without files', (f: GoogleGroupFiles) => f.create('g', {}), [{}]],
    ['new folder without an id', (f: GoogleGroupFiles) => f.create('g', {}), [{ files: [] }, {}]],
    ['version without a version', (f: GoogleGroupFiles) => f.version('f'), [{ trashed: false }]],
    ['update answered with a string', (f: GoogleGroupFiles) => f.update('f', {}), ['ok']],
    ['permissions that are not a list', (f: GoogleGroupFiles) => f.peopleWithAccess('f'), [{ permissions: 'x' }]],
  ])('rejects a malformed answer as a Drive response error: %s', async (_name, run, answers) => {
    const queue = [...answers];
    const files = new GoogleGroupFiles(async () => 'tok', {
      fetch: async () => new Response(JSON.stringify(queue.shift())),
      sleep: async () => {},
      timeoutMs: 1000,
      bodyTimeoutMs: 1000,
    });
    const err = await run(files).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(DriveResponseError);
  });
});
