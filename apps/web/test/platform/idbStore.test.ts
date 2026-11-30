import { MemoryStore } from '@kavanu/core';
import { describe, expect, it } from 'vitest';
import { openLocalStore } from '../../src/platform/idbStore';

describe('openLocalStore', () => {
  it.each([
    ['the device store opens', async () => new MemoryStore(), true],
    ['the device store cannot open', async () => Promise.reject(new Error('blocked')), false],
  ])('when %s, says whether data will outlive this session', async (_name, open, persistent) => {
    const { store, persistent: actual } = await openLocalStore(open);
    expect(actual).toBe(persistent);
    await store.set('k', 1);
    expect(await store.get('k')).toBe(1);
  });
});
