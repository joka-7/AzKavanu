import { describe, expect, it } from 'vitest';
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
    });

    await files.remove('file1');

    expect(requests).toEqual([
      { url: 'https://www.googleapis.com/drive/v3/files/file1', method: 'PATCH', body: JSON.stringify({ trashed: true }) },
    ]);
  });
});
