/**
 * Small per-device values (the device id, whether Drive is connected) in `localStorage`. A browser
 * set to block site data throws on any access, and a full one throws on writes only; the values
 * then live in memory for this visit, so the app still runs on this device instead of failing.
 */
const memory = new Map<string, string>();

export const prefs = {
  get(key: string): string | null {
    // Memory first: it holds what a failed write could not store.
    const held = memory.get(key);
    if (held !== undefined) return held;
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  set(key: string, value: string): void {
    try {
      localStorage.setItem(key, value);
      memory.delete(key);
    } catch {
      memory.set(key, value);
    }
  },
  /** Whether the value is in storage and so will be there next visit; false while it lives only in memory. */
  stored(key: string): boolean {
    if (memory.has(key)) return false;
    try {
      return localStorage.getItem(key) !== null;
    } catch {
      return false;
    }
  },
  remove(key: string): void {
    memory.delete(key);
    try {
      localStorage.removeItem(key);
    } catch {
      // Nothing stored there to remove.
    }
  },
};
