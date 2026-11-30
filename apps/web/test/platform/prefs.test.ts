// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';
import { createServices } from '../../src/services';
import { prefs } from '../../src/platform/prefs';

/** As in a browser set to block site data: touching storage throws. */
function blockStorage() {
  Object.defineProperty(window, 'localStorage', {
    configurable: true,
    get() {
      throw new DOMException('The operation is insecure.', 'SecurityError');
    },
  });
}

describe('prefs', () => {
  afterEach(() => {
    // Restore happy-dom's own storage.
    delete (window as { localStorage?: Storage }).localStorage;
  });

  it('keeps a value for this visit when the browser blocks storage', () => {
    blockStorage();
    prefs.set('k', 'v');
    expect(prefs.get('k')).toBe('v');
    prefs.remove('k');
    expect(prefs.get('k')).toBeNull();
  });

  it('lets the whole app start when the browser blocks storage, on this device only', async () => {
    blockStorage();
    const services = await createServices();
    expect(services.persistent).toBe(false);
    expect(services.repo.deviceId).toMatch(/^web_/);
  });
});
