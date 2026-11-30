import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthRequiredError, GROUP_SCOPE, GoogleAuth, SYNC_SCOPE } from '../../src/platform/googleAuth';

/** A tab's sessionStorage, already holding a valid token from an earlier sign-in. */
function storageWithToken(): Storage {
  const data = new Map<string, string>([
    ['kavanu:google-token', JSON.stringify({ token: 'tok', expiresAt: Date.now() + 3_600_000, granted: [SYNC_SCOPE, GROUP_SCOPE] })],
  ]);
  return {
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, v),
    removeItem: (k) => void data.delete(k),
    clear: () => data.clear(),
    key: () => null,
    get length() {
      return data.size;
    },
  };
}

describe('GoogleAuth', () => {
  // The class reads the browser's window and sessionStorage, which Node does not have.
  beforeEach(() => {
    vi.stubGlobal('window', globalThis);
    vi.stubGlobal('sessionStorage', storageWithToken());
  });
  afterEach(() => vi.unstubAllGlobals());

  it('signOut revokes the token at Google and makes the other open tabs drop theirs', async () => {
    const revoked: string[] = [];
    const revoke = async (token: string) => void revoked.push(token);
    const thisTab = new GoogleAuth('client', revoke);
    const otherTab = new GoogleAuth('client', revoke);
    expect(await otherTab.getAccessToken(false)).toBe('tok');

    await thisTab.signOut();
    await new Promise((resolve) => setTimeout(resolve, 50)); // let the channel message arrive

    expect(revoked).toEqual(['tok']);
    await expect(otherTab.getAccessToken(false)).rejects.toBeInstanceOf(AuthRequiredError);
    expect(otherTab.hasGroupAccess()).toBe(false);
    thisTab.close();
    otherTab.close();
  });
});
