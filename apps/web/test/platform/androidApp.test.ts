// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { newerVersion } from '../../src/platform/androidApp';

const source = (installed: string, latest: unknown) => ({ installed: async () => installed, latestRelease: async () => latest });

describe('newerVersion', () => {
  it.each([
    ['1.0.9', 'android-1.0.10', '1.0.10'],
    ['1.0.10', 'android-1.0.10', null],
    ['1.0.11', 'android-1.0.10', null],
    ['1.0', 'android-1.0.1', '1.0.1'],
  ])('with %s installed and %s published: %s', async (installed, tag_name, expected) => {
    expect(await newerVersion(source(installed, { tag_name }))).toBe(expected);
  });

  it('refuses an answer that is not one of our releases', async () => {
    await expect(newerVersion(source('1.0.1', { tag_name: 'v9' }))).rejects.toThrow();
  });
});
