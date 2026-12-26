/** The person's group keys, kept in their private synced documents so each of their devices can use them. */
import type { PrivateKeyRecord } from './model';
import type { WrappedSecret } from './passphrase';
import type { Repository, UnstampedKey } from './repository';

export type SignKeyRecord = Omit<Extract<PrivateKeyRecord, { kind: 'sign' }>, 'hlc' | 'kind'>;
/** A signing key encrypted with the key the person's passphrase gives. */
export type LockedSignKeyRecord = WrappedSecret & { pub: string };
export type SealKeyRecord = Omit<Extract<PrivateKeyRecord, { kind: 'seal' }>, 'hlc' | 'kind'>;

/** Where a signer keeps a second copy of its keys, and finds the ones made on another device. */
export interface SigningKeyBackup {
  /** Every backed-up signing key by key id: readable, or encrypted with the person's passphrase. */
  signingKeys(): Record<string, SignKeyRecord | LockedSignKeyRecord>;
  /** The id of the key whose public half is `pub`. */
  signingKeyIdOf(pub: string): string | undefined;
  saveSigningKey(keyId: string, record: SignKeyRecord): Promise<void>;
  /** What tells whether a passphrase is the right one; `undefined` when none was ever set. */
  readLock(): WrappedSecret | undefined;
  /** Put `keys` in place of the ones stored, with the lock they are encrypted under, all or nothing. `null` removes a key. */
  replaceSigningKeys(keys: Record<string, LockedSignKeyRecord | null>, lock?: WrappedSecret): Promise<void>;
  /** Whether everything saved so far has reached Drive, where another device can find it. */
  uploaded(): boolean;
}

/** Where a sealer keeps its keys, encrypted with the person's passphrase, by public key. */
export interface SealingKeyBackup {
  readSealingKey(pub: string): SealKeyRecord | undefined;
  saveSealingKey(record: SealKeyRecord): Promise<void>;
  removeSealingKey(pub: string): Promise<void>;
}

export class RepositoryKeyBackup implements SigningKeyBackup, SealingKeyBackup {
  constructor(private readonly repo: Repository) {}

  signingKeys(): Record<string, SignKeyRecord | LockedSignKeyRecord> {
    return Object.fromEntries(
      Object.entries(this.repo.keyRecords()).flatMap(([id, rec]) => (rec.kind === 'sign' || rec.kind === 'lockedSign' ? [[id.slice('sign:'.length), rec]] : [])),
    );
  }

  signingKeyIdOf(pub: string): string | undefined {
    return Object.entries(this.signingKeys()).find(([, rec]) => rec.pub === pub)?.[0];
  }

  readLock(): WrappedSecret | undefined {
    const rec = this.repo.keyRecords().lock;
    return rec?.kind === 'lock' ? rec : undefined;
  }

  replaceSigningKeys(keys: Record<string, LockedSignKeyRecord | null>, lock?: WrappedSecret): Promise<void> {
    const records: Record<string, UnstampedKey> = Object.fromEntries(
      Object.entries(keys).map(([keyId, key]) => [`sign:${keyId}`, key ? { kind: 'lockedSign' as const, ...key } : { kind: 'removed' as const }]),
    );
    return this.repo.saveKeyRecords({ ...records, ...(lock ? { lock: { kind: 'lock', ...lock } } : {}) });
  }

  saveSigningKey(keyId: string, record: SignKeyRecord): Promise<void> {
    return this.repo.saveKeyRecord(`sign:${keyId}`, { kind: 'sign', ...record });
  }

  uploaded(): boolean {
    return !this.repo.isDirty('keys');
  }

  readSealingKey(pub: string): SealKeyRecord | undefined {
    const rec = this.repo.keyRecords()[`seal:${pub}`];
    return rec?.kind === 'seal' ? rec : undefined;
  }

  saveSealingKey(record: SealKeyRecord): Promise<void> {
    return this.repo.saveKeyRecord(`seal:${record.pub}`, { kind: 'seal', ...record });
  }

  async removeSealingKey(pub: string): Promise<void> {
    if (this.readSealingKey(pub)) await this.repo.saveKeyRecord(`seal:${pub}`, { kind: 'removed' });
  }
}
