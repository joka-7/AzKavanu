/** Signing of shared group records: the GroupSigner port, its Web Crypto implementation and canonical JSON. */
import { fromBase64Url, toBase64Url } from './base64url';
import type { LockedSignKeyRecord, SigningKeyBackup, SignKeyRecord } from './keyBackup';
import { deriveWrappingKey, requireLongPassphrase, unwrapSecret, wrapSecret, WrongPassphraseError, type WrappedSecret, type WrappingKey } from './passphrase';
import type { LocalStorePort } from './ports';

/** Whether backed-up signing keys are encrypted with a passphrase, and whether this device was given it. */
export type KeyLock = 'none' | 'open' | 'locked';

/** The signing key needed is encrypted with a passphrase this device was not given. */
export class KeysLockedError extends Error {
  constructor() {
    super('Your group keys are locked with a passphrase');
    this.name = 'KeysLockedError';
  }
}

/** Signs and checks the records of a shared group file; one key per member id. */
export interface GroupSigner {
  /** The public key for `keyId` (base64url, 65 bytes), creating the key pair on first use. */
  publicKey(keyId: string): Promise<string>;
  /** Like `publicKey` but never creates a key: `undefined` when neither this device nor the backup has one. Known also for a key that is locked here. */
  existingPublicKey(keyId: string): Promise<string | undefined>;
  /** Where the key's private half is: only here, backed up but not in Drive yet, or in Drive for every device. `unsupported` when keys are not backed up at all. */
  backupState(keyId: string): 'unsupported' | 'none' | 'pending' | 'saved';
  /** The id of the backed-up key whose public half is `publicKey`, whichever device made it. */
  keyIdOf(publicKey: string): string | undefined;
  /** @throws KeysLockedError */
  sign(keyId: string, message: string): Promise<string>;
  /** `false` for any key, signature or message that does not match, including malformed ones. */
  verify(publicKey: string, message: string, signature: string): Promise<boolean>;
  keyLock(): Promise<KeyLock>;
  /**
   * Encrypt every backed-up key with `passphrase`, which replaces an earlier one. Keys this device cannot open are
   * removed from the backup, so call it on a locked device only when the earlier passphrase is lost.
   */
  protectKeys(passphrase: string): Promise<void>;
  /** Give this device the passphrase set on another. @throws WrongPassphraseError */
  unlockKeys(passphrase: string): Promise<void>;
  /** Encrypt keys that another device backed up readable before it knew of the passphrase. */
  lockReadableKeys(): Promise<void>;
}

const KEY_PREFIX = 'signkey:';
/** This device's key from the passphrase; the passphrase itself is never stored. */
const WRAPPING_KEY = 'signlock';
const LOCK_CONTEXT = 'kavanu-key-lock-v1';
const ALGORITHM = { name: 'ECDSA', namedCurve: 'P-256' } as const;
const SIGN_PARAMS = { name: 'ECDSA', hash: 'SHA-256' } as const;

interface StoredKey {
  publicKey: string;
  privateKey: CryptoKey;
}

/**
 * ECDSA P-256 over the platform's standard Web Crypto, with no crypto of our own. The key that signs
 * is non-extractable in the local store (IndexedDB stores a CryptoKey as is). With a `backup`, a new
 * key is also saved there as bytes, which is how the person's other devices get it; without one it
 * never exists as bytes at all.
 */
export class WebCryptoSigner implements GroupSigner {
  constructor(
    private readonly store: LocalStorePort,
    private readonly backup?: SigningKeyBackup,
  ) {}

  async existingPublicKey(keyId: string): Promise<string | undefined> {
    return (await this.stored(keyId))?.publicKey ?? this.backup?.signingKeys()[keyId]?.pub;
  }

  backupState(keyId: string): 'unsupported' | 'none' | 'pending' | 'saved' {
    if (!this.backup) return 'unsupported';
    if (!this.backup.signingKeys()[keyId]) return 'none';
    return this.backup.uploaded() ? 'saved' : 'pending';
  }

  keyIdOf(publicKey: string): string | undefined {
    return this.backup?.signingKeyIdOf(publicKey);
  }

  /** The key on this device, brought in from the backup the first time it is needed here. */
  private async stored(keyId: string): Promise<StoredKey | undefined> {
    const local = await this.store.get<StoredKey>(KEY_PREFIX + keyId);
    if (local) return local;
    const saved = this.backup?.signingKeys()[keyId];
    const pkcs8 = saved && (await openWith(await this.wrappingKeys(), saved));
    if (!pkcs8) return undefined;
    const privateKey = await crypto.subtle.importKey('pkcs8', pkcs8, ALGORITHM, false, ['sign']);
    const key = { publicKey: saved.pub, privateKey } satisfies StoredKey;
    await this.store.set(KEY_PREFIX + keyId, key);
    return key;
  }

  async publicKey(keyId: string): Promise<string> {
    const existing = await this.existingPublicKey(keyId);
    if (existing) return existing;
    if ((await this.keyLock()) === 'locked') throw new KeysLockedError();
    const pair = await crypto.subtle.generateKey(ALGORITHM, this.backup !== undefined, ['sign', 'verify']);
    const publicKey = toBase64Url(new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey)));
    if (this.backup) {
      const pkcs8 = await crypto.subtle.exportKey('pkcs8', pair.privateKey);
      const [wrapping] = await this.wrappingKeys();
      if (wrapping) await this.backup.replaceSigningKeys({ [keyId]: { pub: publicKey, ...(await wrapSecret(wrapping, publicKey, pkcs8)) } }, this.backup.readLock() ?? (await lockOf(wrapping)));
      else await this.backup.saveSigningKey(keyId, { pub: publicKey, pkcs8: toBase64Url(new Uint8Array(pkcs8)) });
      await this.stored(keyId);
      return publicKey;
    }
    await this.store.set(KEY_PREFIX + keyId, { publicKey, privateKey: pair.privateKey } satisfies StoredKey);
    return publicKey;
  }

  async sign(keyId: string, message: string): Promise<string> {
    const stored = await this.stored(keyId);
    if (!stored) throw this.backup?.signingKeys()[keyId] ? new KeysLockedError() : new Error('No signing key on this device');
    const signature = await crypto.subtle.sign(SIGN_PARAMS, stored.privateKey, new TextEncoder().encode(message));
    return toBase64Url(new Uint8Array(signature));
  }

  private async wrappingKeys(): Promise<WrappingKey[]> {
    const wrapping = await this.store.get<WrappingKey>(WRAPPING_KEY);
    return wrapping ? [wrapping] : [];
  }

  async keyLock(): Promise<KeyLock> {
    const lock = this.backup?.readLock();
    if (!lock) return 'none';
    const [wrapping] = await this.wrappingKeys();
    // Two devices that set a passphrase at the same moment leave keys under both.
    const strays = Object.values(this.backup?.signingKeys() ?? {}).some((key) => 'salt' in key && key.salt !== lock.salt);
    return wrapping?.salt === lock.salt && !strays ? 'open' : 'locked';
  }

  async protectKeys(passphrase: string): Promise<void> {
    requireLongPassphrase(passphrase);
    await this.rewrap(await deriveWrappingKey(passphrase), await this.wrappingKeys(), { dropUnopened: true });
  }

  async unlockKeys(passphrase: string): Promise<void> {
    const lock = this.backup?.readLock();
    if (!lock) throw new Error('No passphrase was set for these keys');
    const wrapping = await deriveWrappingKey(passphrase, lock);
    await unwrapSecret(wrapping, LOCK_CONTEXT, lock);
    const strays = new Map(Object.values(this.backup?.signingKeys() ?? {}).flatMap((key) => ('salt' in key && key.salt !== lock.salt ? [[key.salt, key] as const] : [])));
    if (strays.size === 0) return this.store.set(WRAPPING_KEY, wrapping);
    const derived = await Promise.all([...strays.values()].map((key) => deriveWrappingKey(passphrase, key)));
    await this.rewrap(wrapping, [wrapping, ...(await this.wrappingKeys()), ...derived], { dropUnopened: false });
  }

  async lockReadableKeys(): Promise<void> {
    const [wrapping] = await this.wrappingKeys();
    const readable = Object.values(this.backup?.signingKeys() ?? {}).some((key) => 'pkcs8' in key);
    if (wrapping && readable && (await this.keyLock()) === 'open') await this.rewrap(wrapping, [wrapping], { dropUnopened: false });
  }

  /** Encrypt with `wrapping` every backed-up key that is readable or that `opening` opens, and keep `wrapping` on this device. */
  private async rewrap(wrapping: WrappingKey, opening: readonly WrappingKey[], { dropUnopened }: { dropUnopened: boolean }): Promise<void> {
    if (!this.backup) throw new Error('This device keeps no key backup');
    const keys: Record<string, LockedSignKeyRecord | null> = {};
    for (const [keyId, saved] of Object.entries(this.backup.signingKeys())) {
      const pkcs8 = await openWith(opening, saved);
      if (pkcs8) keys[keyId] = { pub: saved.pub, ...(await wrapSecret(wrapping, saved.pub, pkcs8)) };
      else if (dropUnopened) keys[keyId] = null;
    }
    await this.backup.replaceSigningKeys(keys, await lockOf(wrapping));
    await this.store.set(WRAPPING_KEY, wrapping);
  }

  async verify(publicKey: string, message: string, signature: string): Promise<boolean> {
    try {
      const key = await crypto.subtle.importKey('raw', fromBase64Url(publicKey), ALGORITHM, false, ['verify']);
      return await crypto.subtle.verify(SIGN_PARAMS, key, fromBase64Url(signature), new TextEncoder().encode(message));
    } catch {
      return false;
    }
  }
}

/** A value that opens only with `wrapping`, to tell a right passphrase from a wrong one. */
const lockOf = (wrapping: WrappingKey): Promise<WrappedSecret> => wrapSecret(wrapping, LOCK_CONTEXT, new Uint8Array(16));

/** The private key as bytes, or `undefined` when it is encrypted and none of `keys` opens it. */
async function openWith(keys: readonly WrappingKey[], saved: SignKeyRecord | LockedSignKeyRecord): Promise<BufferSource | undefined> {
  if ('pkcs8' in saved) return fromBase64Url(saved.pkcs8);
  for (const key of keys.filter((k) => k.salt === saved.salt)) {
    try {
      return await unwrapSecret(key, saved.pub, saved);
    } catch (err) {
      if (!(err instanceof WrongPassphraseError)) throw err;
    }
  }
  return undefined;
}

/** JSON with object keys sorted at every depth and `undefined` dropped, so the same value always signs the same. */
export function canonicalJson(value: unknown): string {
  return JSON.stringify(value, (_key, v: unknown) =>
    v !== null && typeof v === 'object' && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
      : v,
  );
}
