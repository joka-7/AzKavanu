/** Encrypting a private key with the person's passphrase: PBKDF2-SHA-256 and AES-256-GCM, all platform Web Crypto. */
import { fromBase64Url, toBase64Url } from './base64url';

export class WrongPassphraseError extends Error {
  constructor() {
    super('The passphrase does not open this key');
    this.name = 'WrongPassphraseError';
  }
}

/** The shortest passphrase accepted: whoever got hold of the encrypted key could try guesses without limit. */
export const MIN_PASSPHRASE_LENGTH = 12;
/** OWASP's figure for PBKDF2 with SHA-256; stored with each key, so it can be raised later. */
const PBKDF2_ITERATIONS = 600_000;

/** A key derived from a passphrase, with what is needed to derive it again. */
export interface WrappingKey {
  readonly salt: string;
  readonly iterations: number;
  readonly key: CryptoKey;
}

/** A secret encrypted with a `WrappingKey`; all but `iterations` are base64url. */
export interface WrappedSecret {
  salt: string;
  iv: string;
  ct: string;
  iterations: number;
}

/** The wrapping key for `passphrase`; without `from` it gets a new salt. */
export async function deriveWrappingKey(passphrase: string, from?: { salt: string; iterations: number }): Promise<WrappingKey> {
  const { salt, iterations } = from ?? { salt: toBase64Url(crypto.getRandomValues(new Uint8Array(16))), iterations: PBKDF2_ITERATIONS };
  // Normalised, so the same words typed on another keyboard give the same key.
  const material = await crypto.subtle.importKey('raw', new TextEncoder().encode(passphrase.trim().normalize('NFKC')), 'PBKDF2', false, ['deriveKey']);
  const key = await crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: fromBase64Url(salt), iterations }, material, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  return { salt, iterations, key };
}

export function requireLongPassphrase(passphrase: string): void {
  if (passphrase.trim().length < MIN_PASSPHRASE_LENGTH) throw new Error(`A passphrase has at least ${MIN_PASSPHRASE_LENGTH} characters`);
}

/** `context` binds the result to its place: it opens only with the same one. */
export async function wrapSecret(wrapping: WrappingKey, context: string, secret: BufferSource): Promise<WrappedSecret> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: new TextEncoder().encode(context) }, wrapping.key, secret);
  return { salt: wrapping.salt, iv: toBase64Url(iv), ct: toBase64Url(new Uint8Array(ct)), iterations: wrapping.iterations };
}

/** @throws WrongPassphraseError when `wrapping` came from another passphrase, or the secret was changed or moved. */
export async function unwrapSecret(wrapping: WrappingKey, context: string, secret: WrappedSecret): Promise<ArrayBuffer> {
  try {
    return await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromBase64Url(secret.iv), additionalData: new TextEncoder().encode(context) }, wrapping.key, fromBase64Url(secret.ct));
  } catch {
    throw new WrongPassphraseError();
  }
}
