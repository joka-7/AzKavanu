import { describe, expect, it } from 'vitest';
import { MemoryStore, WebCryptoSigner, canonicalJson } from '../src';

describe('canonicalJson', () => {
  it.each([
    { name: 'sorts keys at every depth', a: { b: 1, a: { d: [1, { z: 1, y: 2 }], c: 2 } }, b: { a: { c: 2, d: [1, { y: 2, z: 1 }] }, b: 1 } },
    { name: 'drops undefined properties', a: { a: 1, b: undefined }, b: { a: 1 } },
  ])('$name', ({ a, b }) => {
    expect(canonicalJson(a)).toBe(canonicalJson(b));
  });

  it('tells different values apart', () => {
    expect(canonicalJson({ a: ['x', 'y'] })).not.toBe(canonicalJson({ a: ['y', 'x'] }));
  });
});

describe('WebCryptoSigner', () => {
  it('signs and verifies, and rejects a changed message, signature or key', async () => {
    const signer = new WebCryptoSigner(new MemoryStore());
    const pub = await signer.publicKey('m1');
    const other = await new WebCryptoSigner(new MemoryStore()).publicKey('m1');
    const sig = await signer.sign('m1', 'hello');

    expect(pub).toMatch(/^[A-Za-z0-9_-]{87}$/);
    expect(sig).toMatch(/^[A-Za-z0-9_-]{86}$/);
    expect(await signer.verify(pub, 'hello', sig)).toBe(true);
    expect(await signer.verify(pub, 'hello!', sig)).toBe(false);
    expect(await signer.verify(other, 'hello', sig)).toBe(false);
    expect(await signer.verify(pub, 'hello', sig.slice(0, -2) + (sig.endsWith('AA') ? 'BB' : 'AA'))).toBe(false);
  });

  it('answers false rather than throwing for malformed input', async () => {
    const signer = new WebCryptoSigner(new MemoryStore());
    expect(await signer.verify('not a key', 'hello', 'not a signature')).toBe(false);
  });

  it('keeps the same key across instances that share a store, and has none before first use', async () => {
    const store = new MemoryStore();
    const first = new WebCryptoSigner(store);
    expect(await first.existingPublicKey('m1')).toBeUndefined();
    const pub = await first.publicKey('m1');
    const reopened = new WebCryptoSigner(store);
    expect(await reopened.existingPublicKey('m1')).toBe(pub);
    expect(await reopened.verify(pub, 'x', await reopened.sign('m1', 'x'))).toBe(true);
    expect(await reopened.existingPublicKey('m2')).toBeUndefined();
  });

  it('refuses to sign with a key that does not exist', async () => {
    await expect(new WebCryptoSigner(new MemoryStore()).sign('nobody', 'x')).rejects.toThrow(/No signing key/);
  });
});
