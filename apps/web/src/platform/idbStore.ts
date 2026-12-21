import { MemoryStore, type LocalStorePort } from '@kavanu/core';

const STORE = 'kv';
const DATABASE = 'kavanu';

function req<T>(r: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

/** Minimal key-value store over IndexedDB. */
export class IdbStore implements LocalStorePort {
  private constructor(private readonly db: IDBDatabase) {}

  static async open(name = DATABASE): Promise<IdbStore> {
    const open = indexedDB.open(name, 1);
    open.onupgradeneeded = () => open.result.createObjectStore(STORE);
    return new IdbStore(await req(open));
  }

  private tx(mode: IDBTransactionMode): IDBObjectStore {
    return this.db.transaction(STORE, mode).objectStore(STORE);
  }

  get<T>(key: string): Promise<T | undefined> {
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the port lets the caller name T, and the store holds what that caller wrote; callers that need more than that must validate
    return req(this.tx('readonly').get(key)) as Promise<T | undefined>;
  }
  async set(key: string, value: unknown): Promise<void> {
    await req(this.tx('readwrite').put(value, key));
  }
  /** One readwrite transaction: the read and the write cannot be separated by another tab's write. */
  update(key: string, change: (current: unknown) => unknown): Promise<void> {
    return new Promise((resolve, reject) => {
      const tx = this.db.transaction(STORE, 'readwrite');
      const store = tx.objectStore(STORE);
      const read = store.get(key);
      read.onsuccess = () => {
        try {
          store.put(change(read.result), key);
        } catch (err) {
          tx.abort();
          reject(err);
        }
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error ?? new Error('The store change was aborted'));
    });
  }
  async delete(key: string): Promise<void> {
    await req(this.tx('readwrite').delete(key));
  }
  async keys(): Promise<string[]> {
    return (await req(this.tx('readonly').getAllKeys())).map(String);
  }
}

/**
 * The device store, or, when it cannot open (some private windows block IndexedDB), a store in
 * memory. `persistent: false` means everything is lost on reload, and the person must be told.
 */
export async function openLocalStore(open: () => Promise<LocalStorePort> = () => IdbStore.open()): Promise<{ store: LocalStorePort; persistent: boolean }> {
  try {
    return { store: await open(), persistent: true };
  } catch {
    return { store: new MemoryStore(), persistent: false };
  }
}

/** Everything the device store holds, for the person to keep when the app cannot start. */
export async function dumpLocalStore(): Promise<Record<string, unknown>> {
  const store = await IdbStore.open();
  const out: Record<string, unknown> = {};
  for (const key of await store.keys()) out[key] = await store.get(key);
  return out;
}

/** Remove the device store entirely; the app starts empty on the next load. */
export function deleteLocalStore(): Promise<void> {
  return new Promise((resolve, reject) => {
    const r = indexedDB.deleteDatabase(DATABASE);
    r.onsuccess = () => resolve();
    r.onerror = () => reject(r.error);
    r.onblocked = () => reject(new Error('Close the app in your other tabs, then try again'));
  });
}
