/** Signing of shared group records: the GroupSigner port, its Web Crypto implementation and canonical JSON. */
import type { SigningKeyBackup } from './keyBackup';
import type { LocalStorePort } from './ports';

/** Signs and checks the records of a shared group file; one key per member id. */
export interface GroupSigner {
  /** The public key for `keyId` (base64url, 65 bytes), creating the key pair on first use. */
  publicKey(keyId: string): Promise<string>;
  /** Like `publicKey` but never creates a key: `undefined` when neither this device nor the backup has one. */
  existingPublicKey(keyId: string): Promise<string | undefined>;
  /** Where the key's private half is: only here, backed up but not in Drive yet, or in Drive for every device. `unsupported` when keys are not backed up at all. */
  backupState(keyId: string): 'unsupported' | 'none' | 'pending' | 'saved';
  /** The id of the backed-up key whose public half is `publicKey`, whichever device made it. */
  keyIdOf(publicKey: string): string | undefined;
  sign(keyId: string, message: string): Promise<string>;
  /** `false` for any key, signature or message that does not match, including malformed ones. */
  verify(publicKey: string, message: string, signature: string): Promise<boolean>;
}

const KEY_PREFIX = 'signkey:';
const ALGORITHM = { name: 'ECDSA', namedCurve: 'P-256' } as const;
const SIGN_PARAMS = { name: 'ECDSA', hash: 'SHA-256' } as const;

interface StoredKey {
  publicKey: string;
  privateKey: CryptoKey;
}

export function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function fromBase64Url(text: string): Uint8Array<ArrayBuffer> {
  const base64 = text.replace(/-/g, '+').replace(/_/g, '/');
  const binary = atob(base64 + '='.repeat((4 - (base64.length % 4)) % 4));
  return Uint8Array.from(binary, (c) => c.charCodeAt(0));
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
    return (await this.stored(keyId))?.publicKey;
  }

  backupState(keyId: string): 'unsupported' | 'none' | 'pending' | 'saved' {
    if (!this.backup) return 'unsupported';
    if (!this.backup.readSigningKey(keyId)) return 'none';
    return this.backup.uploaded() ? 'saved' : 'pending';
  }

  keyIdOf(publicKey: string): string | undefined {
    return this.backup?.signingKeyIdOf(publicKey);
  }

  /** The key on this device, brought in from the backup the first time it is needed here. */
  private async stored(keyId: string): Promise<StoredKey | undefined> {
    const local = await this.store.get<StoredKey>(KEY_PREFIX + keyId);
    if (local) return local;
    const saved = this.backup?.readSigningKey(keyId);
    if (!saved) return undefined;
    const privateKey = await crypto.subtle.importKey('pkcs8', fromBase64Url(saved.pkcs8), ALGORITHM, false, ['sign']);
    const key = { publicKey: saved.pub, privateKey } satisfies StoredKey;
    await this.store.set(KEY_PREFIX + keyId, key);
    return key;
  }

  async publicKey(keyId: string): Promise<string> {
    const existing = await this.existingPublicKey(keyId);
    if (existing) return existing;
    const pair = await crypto.subtle.generateKey(ALGORITHM, this.backup !== undefined, ['sign', 'verify']);
    const publicKey = toBase64Url(new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey)));
    if (this.backup) {
      await this.backup.saveSigningKey(keyId, { pub: publicKey, pkcs8: toBase64Url(new Uint8Array(await crypto.subtle.exportKey('pkcs8', pair.privateKey))) });
      await this.stored(keyId);
      return publicKey;
    }
    await this.store.set(KEY_PREFIX + keyId, { publicKey, privateKey: pair.privateKey } satisfies StoredKey);
    return publicKey;
  }

  async sign(keyId: string, message: string): Promise<string> {
    const stored = await this.stored(keyId);
    if (!stored) throw new Error('No signing key on this device');
    const signature = await crypto.subtle.sign(SIGN_PARAMS, stored.privateKey, new TextEncoder().encode(message));
    return toBase64Url(new Uint8Array(signature));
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

/** JSON with object keys sorted at every depth and `undefined` dropped, so the same value always signs the same. */
export function canonicalJson(value: unknown): string {
  return JSON.stringify(value, (_key, v: unknown) =>
    v !== null && typeof v === 'object' && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
      : v,
  );
}
