/** Sealing of a member's data to the organizer: ECDH P-256 per write, HKDF-SHA-256, AES-256-GCM, all platform Web Crypto. */
import { fromBase64Url, toBase64Url } from './base64url';
import type { SealingKeyBackup } from './keyBackup';
import { deriveWrappingKey, requireLongPassphrase, unwrapSecret, wrapSecret } from './passphrase';
import type { LocalStorePort } from './ports';

/** What is stored in a member's section instead of their plain data. All fields are base64url. */
export interface SealedBlob {
  /** Ephemeral public key of this one write (65 bytes). */
  epk: string;
  /** AES-GCM nonce (12 bytes). */
  iv: string;
  /** Ciphertext with its authentication tag. */
  ct: string;
}

/** Seals data for a recipient's public key and opens what was sealed to a key held on this device. */
export interface GroupSealer {
  /** This device's public sealing key for `keyId`, creating the key pair on first use. */
  publicKey(keyId: string): Promise<string>;
  /** Like `publicKey` but never creates a key. */
  existingPublicKey(keyId: string): Promise<string | undefined>;
  /** Whether the key with this public half is backed up, encrypted with the person's passphrase. */
  hasBackup(publicKey: string): boolean;
  /**
   * Make a new key for `keyId`, saved in the backup encrypted with `passphrase`. It is only prepared:
   * the current key stays in use until `adoptPrepared`, so a group file that could not be updated loses nothing.
   */
  prepareBackedUp(keyId: string, passphrase: string): Promise<string>;
  /** Start using the prepared key if its public half is `publicKey`. */
  adoptPrepared(keyId: string, publicKey: string): Promise<void>;
  /** Bring the backed-up key to this device. @throws WrongPassphraseError */
  unlock(keyId: string, publicKey: string, passphrase: string): Promise<void>;
  /** Remove this device's key for `keyId` and its backup, so nothing sealed to it can be opened here any more. */
  forget(keyId: string): Promise<void>;
  /** `context` binds the blob to its place (group and member); opening with another context fails. */
  seal(recipientPublicKey: string, context: string, plaintext: string): Promise<SealedBlob>;
  /** @throws SealOpenError for a missing key, a wrong context, a changed blob or any malformed input. */
  open(keyId: string, context: string, blob: SealedBlob): Promise<string>;
}

export class SealOpenError extends Error {
  constructor() {
    super('This sealed data cannot be opened with the key on this device');
    this.name = 'SealOpenError';
  }
}

const KEY_PREFIX = 'sealkey:';
const PREPARED_PREFIX = 'sealkey-next:';
const CURVE = { name: 'ECDH', namedCurve: 'P-256' } as const;
const INFO_PREFIX = 'kavanu-seal-v1|';

interface StoredKey {
  publicKey: string;
  privateKey: CryptoKey;
}

async function contentKey(privateKey: CryptoKey, peerPublic: CryptoKey, context: string): Promise<CryptoKey> {
  const shared = await crypto.subtle.deriveBits({ name: 'ECDH', public: peerPublic }, privateKey, 256);
  const material = await crypto.subtle.importKey('raw', shared, 'HKDF', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(32), info: new TextEncoder().encode(INFO_PREFIX + context) },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

const importPublic = (key: string): Promise<CryptoKey> => crypto.subtle.importKey('raw', fromBase64Url(key), CURVE, false, []);

export class WebCryptoSealer implements GroupSealer {
  constructor(
    private readonly store: LocalStorePort,
    private readonly backup?: SealingKeyBackup,
  ) {}

  async existingPublicKey(keyId: string): Promise<string | undefined> {
    return (await this.store.get<StoredKey>(KEY_PREFIX + keyId))?.publicKey;
  }

  async publicKey(keyId: string): Promise<string> {
    const existing = await this.existingPublicKey(keyId);
    if (existing) return existing;
    const pair = await crypto.subtle.generateKey(CURVE, false, ['deriveBits']);
    const publicKey = toBase64Url(new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey)));
    await this.store.set(KEY_PREFIX + keyId, { publicKey, privateKey: pair.privateKey } satisfies StoredKey);
    return publicKey;
  }

  hasBackup(publicKey: string): boolean {
    return this.backup?.readSealingKey(publicKey) !== undefined;
  }

  async prepareBackedUp(keyId: string, passphrase: string): Promise<string> {
    if (!this.backup) throw new Error('This device keeps no key backup');
    requireLongPassphrase(passphrase);
    const pair = await crypto.subtle.generateKey(CURVE, true, ['deriveBits']);
    const publicKey = toBase64Url(new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey)));
    const pkcs8 = await crypto.subtle.exportKey('pkcs8', pair.privateKey);
    const wrapped = await wrapSecret(await deriveWrappingKey(passphrase), publicKey, pkcs8);
    const abandoned = await this.store.get<StoredKey>(PREPARED_PREFIX + keyId);
    await this.backup.saveSealingKey({ pub: publicKey, ...wrapped });
    const privateKey = await crypto.subtle.importKey('pkcs8', pkcs8, CURVE, false, ['deriveBits']);
    await this.store.set(PREPARED_PREFIX + keyId, { publicKey, privateKey } satisfies StoredKey);
    if (abandoned) await this.backup.removeSealingKey(abandoned.publicKey);
    return publicKey;
  }

  async adoptPrepared(keyId: string, publicKey: string): Promise<void> {
    const prepared = await this.store.get<StoredKey>(PREPARED_PREFIX + keyId);
    if (prepared?.publicKey !== publicKey) return;
    const old = await this.existingPublicKey(keyId);
    await this.store.set(KEY_PREFIX + keyId, prepared);
    await this.store.delete(PREPARED_PREFIX + keyId);
    if (old !== undefined && old !== publicKey) await this.backup?.removeSealingKey(old);
  }

  async unlock(keyId: string, publicKey: string, passphrase: string): Promise<void> {
    const saved = this.backup?.readSealingKey(publicKey);
    if (!saved) throw new Error('There is no backup of this key');
    const pkcs8 = await unwrapSecret(await deriveWrappingKey(passphrase, saved), publicKey, saved);
    const privateKey = await crypto.subtle.importKey('pkcs8', pkcs8, CURVE, false, ['deriveBits']);
    await this.store.set(KEY_PREFIX + keyId, { publicKey, privateKey } satisfies StoredKey);
  }

  async forget(keyId: string): Promise<void> {
    for (const prefix of [KEY_PREFIX, PREPARED_PREFIX]) {
      const stored = await this.store.get<StoredKey>(prefix + keyId);
      if (!stored) continue;
      await this.store.delete(prefix + keyId);
      await this.backup?.removeSealingKey(stored.publicKey);
    }
  }

  async seal(recipientPublicKey: string, context: string, plaintext: string): Promise<SealedBlob> {
    const recipient = await importPublic(recipientPublicKey);
    const ephemeral = await crypto.subtle.generateKey(CURVE, true, ['deriveBits']);
    const key = await contentKey(ephemeral.privateKey, recipient, context);
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(plaintext));
    return {
      epk: toBase64Url(new Uint8Array(await crypto.subtle.exportKey('raw', ephemeral.publicKey))),
      iv: toBase64Url(iv),
      ct: toBase64Url(new Uint8Array(ct)),
    };
  }

  async open(keyId: string, context: string, blob: SealedBlob): Promise<string> {
    try {
      const stored = await this.store.get<StoredKey>(KEY_PREFIX + keyId);
      if (!stored) throw new SealOpenError();
      const key = await contentKey(stored.privateKey, await importPublic(blob.epk), context);
      const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromBase64Url(blob.iv) }, key, fromBase64Url(blob.ct));
      return new TextDecoder().decode(plain);
    } catch {
      throw new SealOpenError();
    }
  }
}
