import { describe, expect, it } from 'vitest';
import { MemoryStore, SealOpenError, WebCryptoSealer } from '../src';

const CONTEXT = 'g_1|m_1';

function setup() {
  return { sealer: new WebCryptoSealer(new MemoryStore()), other: new WebCryptoSealer(new MemoryStore()) };
}

describe('WebCryptoSealer.publicKey', () => {
  it('creates a key on first use, then returns the same one, and has none before', async () => {
    const store = new MemoryStore();
    const first = new WebCryptoSealer(store);
    expect(await first.existingPublicKey('k')).toBeUndefined();
    const key = await first.publicKey('k');
    expect(key).toMatch(/^[A-Za-z0-9_-]{87}$/);
    expect(await new WebCryptoSealer(store).publicKey('k')).toBe(key);
    expect(await first.publicKey('other')).not.toBe(key);
  });
});

describe('WebCryptoSealer.seal and open', () => {
  it('opens what was sealed to its key, and hides the text in the blob', async () => {
    const { sealer, other } = setup();
    const key = await sealer.publicKey('k');
    const blob = await other.seal(key, CONTEXT, 'Dana, 2026-01-01');
    expect(JSON.stringify(blob)).not.toContain('Dana');
    expect(await sealer.open('k', CONTEXT, blob)).toBe('Dana, 2026-01-01');
  });

  it('gives a different blob each time for the same text', async () => {
    const { sealer, other } = setup();
    const key = await sealer.publicKey('k');
    const a = await other.seal(key, CONTEXT, 'same');
    const b = await other.seal(key, CONTEXT, 'same');
    expect(a.ct).not.toBe(b.ct);
    expect(a.epk).not.toBe(b.epk);
  });

  it.each([
    { name: 'another recipient key', open: async (s: WebCryptoSealer, o: WebCryptoSealer) => { await o.publicKey('k'); return o.open('k', CONTEXT, await s.seal(await s.publicKey('k'), CONTEXT, 'x')); } },
    { name: 'a different context (a section copied to another member)', open: async (s: WebCryptoSealer) => s.open('k', 'g_1|m_2', await s.seal(await s.publicKey('k'), CONTEXT, 'x')) },
    { name: 'a changed ciphertext', open: async (s: WebCryptoSealer) => { const b = await s.seal(await s.publicKey('k'), CONTEXT, 'x'); return s.open('k', CONTEXT, { ...b, ct: b.ct.slice(0, -2) + (b.ct.endsWith('AA') ? 'BB' : 'AA') }); } },
    { name: 'a swapped ephemeral key', open: async (s: WebCryptoSealer, o: WebCryptoSealer) => { const b = await s.seal(await s.publicKey('k'), CONTEXT, 'x'); const c = await o.seal(await s.publicKey('k'), CONTEXT, 'y'); return s.open('k', CONTEXT, { ...b, epk: c.epk }); } },
    { name: 'a key this device does not have', open: async (s: WebCryptoSealer) => s.open('missing', CONTEXT, await s.seal(await s.publicKey('k'), CONTEXT, 'x')) },
    { name: 'a malformed blob', open: async (s: WebCryptoSealer) => s.open('k', CONTEXT, { epk: 'x', iv: 'y', ct: 'z' }) },
  ])('refuses $name with SealOpenError', async ({ open }) => {
    const { sealer, other } = setup();
    await sealer.publicKey('k');
    await expect(open(sealer, other)).rejects.toBeInstanceOf(SealOpenError);
  });

  it('refuses to seal to a malformed recipient key', async () => {
    const { sealer } = setup();
    await expect(sealer.seal('nope', CONTEXT, 'x')).rejects.toThrow();
  });
});
