import { z } from 'zod';
import { hasFutureStamp, mergeDocs, type RecordDoc } from './crdt';
import { SchemaTooNewError, docKind, parseDoc } from './model';
import type { DrivePort, LocalStorePort, RemoteFile } from './ports';
import type { Repository } from './repository';

const STATE_KEY = 'meta:sync';

const syncStateSchema = z.record(z.string(), z.object({ fileId: z.string(), version: z.string() }));
type DocSyncState = z.infer<typeof syncStateSchema>[string];

export interface SyncReport {
  pulled: string[];
  pushed: string[];
  /** Documents left untouched because they could not be read safely. */
  errors: { name: string; message: string; needsClientUpdate: boolean; clockAhead: boolean }[];
}

/** A copy of a document was saved by a device whose clock is ahead, so its records would win over every later edit. */
export class ClockAheadError extends Error {
  constructor(name: string) {
    super(`A copy of ${name} has a timestamp in the future`);
  }
}

/**
 * Reconciles the local replica with Drive.
 *
 * Drive offers no conditional writes, so an upload may silently overwrite a
 * concurrent upload from another device. That is safe here: every replica
 * keeps full state, so the overwritten device notices on its next cycle that
 * the remote copy lacks its records and pushes the union again.
 */
export class SyncEngine {
  private inFlight: Promise<SyncReport> | null = null;

  constructor(
    private readonly repo: Repository,
    private readonly drive: DrivePort,
    private readonly store: LocalStorePort,
    private readonly now: () => number = Date.now,
  ) {}

  sync(): Promise<SyncReport> {
    this.inFlight ??= this.run().finally(() => {
      this.inFlight = null;
    });
    return this.inFlight;
  }

  /**
   * Dates what a device with a wrong clock saved as of now, here and on Drive, so that syncing goes on.
   * For the person to ask for, on a device whose clock is right.
   */
  async fixDates(): Promise<void> {
    await this.inFlight?.catch(() => undefined);
    await this.repo.refresh();
    const remotes = (await this.drive.list()).filter((f) => docKind(f.name) && !this.repo.unreadable(f.name));
    const byName = new Map<string, RecordDoc | undefined>(this.repo.docNames().map((name) => [name, undefined]));
    for (const file of remotes) {
      const doc = parseDoc(file.name, await this.drive.download(file.id));
      const other = byName.get(file.name);
      byName.set(file.name, other ? mergeDocs(other, doc).merged : doc);
    }
    for (const [name, remote] of byName) {
      if (!hasFutureStamp(this.repo.getDoc(name), this.now()) && !(remote && hasFutureStamp(remote, this.now()))) continue;
      await this.repo.applyRestamped(name, remote);
      const [primary, ...duplicates] = remotes.filter((f) => f.name === name).sort((a, b) => (a.id < b.id ? -1 : 1));
      if (primary) await this.drive.update(primary.id, this.repo.getDoc(name));
      for (const file of duplicates) await this.drive.remove(file.id);
    }
  }

  /** Deletes everything the app keeps in the hidden Drive folder. This device's copy stays, and is uploaded again if the person reconnects. */
  async deleteRemote(): Promise<void> {
    await this.inFlight?.catch(() => undefined);
    for (const file of await this.drive.list()) await this.drive.remove(file.id);
    await this.store.delete(STATE_KEY);
  }

  private async run(): Promise<SyncReport> {
    const report: SyncReport = { pulled: [], pushed: [], errors: [] };
    // Another instance of the app on this device may have saved since this one last looked.
    await this.repo.refresh();
    // Damaged state only costs a re-listing of Drive, so it is dropped instead of trusted.
    const saved = syncStateSchema.safeParse(await this.store.get(STATE_KEY));
    const state: Record<string, DocSyncState> = saved.success ? saved.data : {};

    const remoteByName = new Map<string, RemoteFile[]>();
    for (const f of await this.drive.list()) {
      if (!docKind(f.name)) continue;
      const list = remoteByName.get(f.name) ?? [];
      list.push(f);
      remoteByName.set(f.name, list);
    }
    // Two devices creating the same document at once leaves duplicates; pick a deterministic primary.
    for (const list of remoteByName.values()) list.sort((a, b) => (a.id < b.id ? -1 : 1));

    const names = new Set([...this.repo.docNames(), ...this.repo.unreadableDocs().map(([name]) => name), ...remoteByName.keys()]);
    for (const name of names) {
      try {
        await this.syncDoc(name, remoteByName.get(name) ?? [], state, report);
      } catch (err) {
        report.errors.push({
          name,
          message: err instanceof Error ? err.message : String(err),
          needsClientUpdate: err instanceof SchemaTooNewError,
          clockAhead: err instanceof ClockAheadError,
        });
      }
    }

    await this.store.set(STATE_KEY, state);
    return report;
  }

  private async syncDoc(
    name: string,
    remotes: RemoteFile[],
    state: Record<string, DocSyncState>,
    report: SyncReport,
  ): Promise<void> {
    // A local document that could not be read is not this device's to replace, and its Drive copy is not to be replaced by an empty one.
    const unreadable = this.repo.unreadable(name);
    if (unreadable) throw unreadable;
    // Saved here while this device's own clock was ahead: uploading it would stop every other device.
    if (hasFutureStamp(this.repo.getDoc(name), this.now())) throw new ClockAheadError(name);
    const primary = remotes[0];
    const known = state[name];
    const unchanged =
      remotes.length === 1 && known !== undefined && primary !== undefined && known.fileId === primary.id && known.version === primary.version;

    let mustPush = primary === undefined;

    if (primary && !unchanged) {
      let local = this.repo.getDoc(name);
      let localChanged = false;
      for (const file of remotes) {
        // A document that fails validation aborts here, before anything is overwritten.
        const remote = parseDoc(name, await this.drive.download(file.id));
        if (hasFutureStamp(remote, this.now())) throw new ClockAheadError(name);
        const result = mergeDocs(local, remote);
        local = result.merged;
        localChanged ||= result.localChanged;
        if (file === primary) mustPush ||= result.remoteStale;
      }
      if (remotes.length > 1) mustPush = true;
      // Re-merge with the live replica in case the user edited during the downloads.
      const final = mergeDocs(this.repo.getDoc(name), local);
      if (localChanged || final.localChanged) {
        await this.repo.applyMerged(name, final.merged);
        report.pulled.push(name);
      }
      state[name] = { fileId: primary.id, version: primary.version };
    }

    if (mustPush || this.repo.isDirty(name)) {
      // Clear first: an edit made while the upload is in flight re-marks the document.
      await this.repo.setDirty(name, false);
      try {
        const content = this.repo.getDoc(name);
        const saved = primary ? await this.drive.update(primary.id, content) : await this.drive.create(name, content);
        state[name] = { fileId: saved.id, version: saved.version };
        report.pushed.push(name);
      } catch (err) {
        await this.repo.setDirty(name, true);
        throw err;
      }
      for (const dup of remotes.slice(1)) await this.drive.remove(dup.id);
    }
  }
}
