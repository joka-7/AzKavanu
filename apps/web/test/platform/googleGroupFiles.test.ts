import { describe, expect, it } from 'vitest';
import { GoogleGroupFiles } from '../../src/platform/googleGroupFiles';

describe('GoogleGroupFiles', () => {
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
