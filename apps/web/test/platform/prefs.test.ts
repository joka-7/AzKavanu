// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';
import { createServices } from '../../src/services';
import { prefs } from '../../src/platform/prefs';

/** happy-dom's own storage, taken before any test replaces it. */
const realStorage = window.localStorage;

/** As in a browser set to block site data: touching storage throws. */
function blockStorage() {
  Object.defineProperty(window, 'localStorage', {
    configurable: true,
    get() {
      throw new DOMException('The operation is insecure.', 'SecurityError');
    },
  });
}

function workingStorage() {
  Object.defineProperty(window, 'localStorage', { configurable: true, value: realStorage });
}

describe('prefs', () => {
  afterEach(() => {
    // Restore happy-dom's own storage, and drop what a blocked run held in memory.
    delete (window as { localStorage?: Storage }).localStorage;
    prefs.remove('kavanu.deviceId');
  });

  it.each([
    ['is stored', workingStorage, true],
    ['is blocked, so it is only held in memory', blockStorage, false],
  ])('stored() says whether a value will survive the visit: storage %s', (_name, arrange, expected) => {
    arrange();
    prefs.set('k', 'v');
    expect(prefs.stored('k')).toBe(expected);
    expect(prefs.stored('never-set')).toBe(false);
  });

  it('keeps a value for this visit when the browser blocks storage', () => {
    blockStorage();
    prefs.set('k', 'v');
    expect(prefs.get('k')).toBe('v');
    prefs.remove('k');
    expect(prefs.get('k')).toBeNull();
  });

  it('reads back a value whose write failed, as when storage is full but still readable', () => {
    const full = {
      getItem: (k: string) => realStorage.getItem(k),
      removeItem: (k: string) => realStorage.removeItem(k),
      setItem: () => {
        throw new DOMException('full', 'QuotaExceededError');
      },
    };
    Object.defineProperty(window, 'localStorage', { configurable: true, get: () => full });
    prefs.set('full', 'v');
    expect(prefs.get('full')).toBe('v');
  });

  it('lets the whole app start when the browser blocks storage, on this device only', async () => {
    blockStorage();
    const services = await createServices();
    expect(services.persistent).toBe(false);
    expect(services.repo.deviceId).toMatch(/^web_/);
  });

  it.each([
    ['records this device in the manifest when its id is stored', workingStorage, { platform: 'web' }],
    ['leaves no device record when the id cannot be kept, as it would add a new one every visit', blockStorage, undefined],
  ])('createServices %s', async (_name, arrange, expected) => {
    arrange();
    const { repo } = await createServices();
    expect(repo.manifestValue(`device:${repo.deviceId}`)).toEqual(expected);
  });
});
