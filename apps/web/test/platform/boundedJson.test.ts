import { describe, expect, it } from 'vitest';
import { DownloadTooLargeError, MAX_DOWNLOAD_BYTES, readBoundedJson } from '../../src/platform/boundedJson';

describe('readBoundedJson', () => {
  it.each([
    { name: 'a small body', res: new Response('{"a":1}'), expected: { a: 1 } },
    { name: 'an empty array', res: new Response('[]'), expected: [] },
  ])('parses $name', async ({ res, expected }) => {
    expect(await readBoundedJson(res)).toEqual(expected);
  });

  it('refuses a body that declares more than the limit', async () => {
    const res = new Response('{}', { headers: { 'content-length': String(MAX_DOWNLOAD_BYTES + 1) } });
    await expect(readBoundedJson(res)).rejects.toBeInstanceOf(DownloadTooLargeError);
  });

  it('stops reading a body that grows past the limit without declaring it', async () => {
    const res = new Response(`"${'x'.repeat(MAX_DOWNLOAD_BYTES + 10)}"`);
    await expect(readBoundedJson(res)).rejects.toBeInstanceOf(DownloadTooLargeError);
  });

  it('rejects text that is not JSON', async () => {
    await expect(readBoundedJson(new Response('nope'))).rejects.toBeInstanceOf(SyntaxError);
  });
});
