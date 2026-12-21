export interface RemoteFile {
  id: string;
  /** File name without the `.json` extension. */
  name: string;
  /** Opaque token that changes whenever the file content changes. */
  version: string;
}

/** The slice of Google Drive the sync engine needs. */
export interface DrivePort {
  list(): Promise<RemoteFile[]>;
  download(id: string): Promise<unknown>;
  create(name: string, content: unknown): Promise<RemoteFile>;
  update(id: string, content: unknown): Promise<RemoteFile>;
  remove(id: string): Promise<void>;
}

/** Durable key-value storage for the local replica (IndexedDB in the browser). */
export interface LocalStorePort {
  get<T>(key: string): Promise<T | undefined>;
  set(key: string, value: unknown): Promise<void>;
  delete(key: string): Promise<void>;
  keys(): Promise<string[]>;
  /**
   * Replaces a value from the one that is stored now, as one step no other writer can come between:
   * two instances of the app share one store, and a blind `set` from a stale copy would erase what the
   * other saved. `change` must be synchronous; if it throws, nothing is written and the error is passed on.
   */
  update(key: string, change: (current: unknown) => unknown): Promise<void>;
}
