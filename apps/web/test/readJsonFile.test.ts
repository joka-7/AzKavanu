import { describe, expect, it } from 'vitest';
import { ImportFileTooLargeError, MAX_IMPORT_BYTES, readJsonFile } from '../src/readJsonFile';

describe('readJsonFile', () => {
  it('parses a small JSON file', async () => {
    expect(await readJsonFile(new File(['{"a":1}'], 'a.json'))).toEqual({ a: 1 });
  });

  it('refuses a file over the limit without reading it', async () => {
    const big = new File(['x'], 'big.json');
    Object.defineProperty(big, 'size', { value: MAX_IMPORT_BYTES + 1 });
    await expect(readJsonFile(big)).rejects.toBeInstanceOf(ImportFileTooLargeError);
  });

  it('rejects text that is not JSON', async () => {
    await expect(readJsonFile(new File(['nope'], 'a.json'))).rejects.toBeInstanceOf(SyntaxError);
  });
});
