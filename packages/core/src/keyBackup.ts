/** The person's group keys, kept in their private synced documents so each of their devices can use them. */
import type { PrivateKeyRecord } from './model';
import type { Repository } from './repository';

export type SignKeyRecord = Omit<Extract<PrivateKeyRecord, { kind: 'sign' }>, 'hlc' | 'kind'>;
export type SealKeyRecord = Omit<Extract<PrivateKeyRecord, { kind: 'seal' }>, 'hlc' | 'kind'>;

/** Where a signer keeps a second copy of its keys, and finds the ones made on another device. */
export interface SigningKeyBackup {
  readSigningKey(keyId: string): SignKeyRecord | undefined;
  /** The id of the key whose public half is `pub`. */
  signingKeyIdOf(pub: string): string | undefined;
  saveSigningKey(keyId: string, record: SignKeyRecord): Promise<void>;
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

  readSigningKey(keyId: string): SignKeyRecord | undefined {
    const rec = this.repo.keyRecords()[`sign:${keyId}`];
    return rec?.kind === 'sign' ? rec : undefined;
  }

  signingKeyIdOf(pub: string): string | undefined {
    return Object.entries(this.repo.keyRecords()).find(([, rec]) => rec.kind === 'sign' && rec.pub === pub)?.[0].slice('sign:'.length);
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
