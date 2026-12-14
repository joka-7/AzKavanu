/** Sealing of a member's data to the organizer: ECDH P-256 per write, HKDF-SHA-256, AES-256-GCM, all platform Web Crypto. */
import type { LocalStorePort } from './ports';
import { fromBase64Url, toBase64Url } from './signing';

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
  /** Remove this device's key for `keyId`, so nothing sealed to it can be opened here any more. */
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
  constructor(private readonly store: LocalStorePort) {}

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

  async forget(keyId: string): Promise<void> {
    await this.store.delete(KEY_PREFIX + keyId);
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
