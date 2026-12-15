import { MemoryStore, Repository } from '@kavanu/core';
import { describe, expect, it } from 'vitest';
import { deviceLocale, pinDeviceLocale, setDeviceLocale } from '../src/deviceLanguage';

async function replica(deviceId: string) {
  const repo = new Repository(new MemoryStore(), deviceId);
  await repo.load();
  return repo;
}

describe('device language', () => {
  it('follows the account language until the device has its own, then keeps what it showed', async () => {
    const repo = await replica('web_a');
    await repo.setSetting('locale', 'he');
    expect(deviceLocale(repo)).toBe('he');

    await pinDeviceLocale(repo);
    await repo.setSetting('locale', 'en');

    expect(deviceLocale(repo)).toBe('he');
  });

  it('is not changed by a choice another device made and synced', async () => {
    const mine = await replica('web_a');
    const other = await replica('android_b');
    await setDeviceLocale(mine, 'he');
    await setDeviceLocale(other, 'en');

    await mine.importAll(other.exportAll());
    await other.importAll(mine.exportAll());

    expect(deviceLocale(mine)).toBe('he');
    expect(deviceLocale(other)).toBe('en');
  });
});
