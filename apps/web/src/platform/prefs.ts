/**
 * Small per-device values (the device id, whether Drive is connected) in `localStorage`. A browser
 * set to block site data throws on any access; the values then live in memory for this visit, so
 * the app still runs on this device only instead of failing to start.
 */
const memory = new Map<string, string>();

export const prefs = {
  get(key: string): string | null {
    try {
      return localStorage.getItem(key);
    } catch {
      return memory.get(key) ?? null;
    }
  },
  set(key: string, value: string): void {
    try {
      localStorage.setItem(key, value);
    } catch {
      memory.set(key, value);
    }
  },
  remove(key: string): void {
    try {
      localStorage.removeItem(key);
    } catch {
      memory.delete(key);
    }
  },
};
