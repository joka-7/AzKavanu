/** A screen of the app; the tab bar shows them grouped by section. */
export const TABS = ['calendar', 'tracks', 'progress', 'groups', 'meetings', 'settings'] as const;
export type Tab = (typeof TABS)[number];

export interface TabLink {
  readonly tab: Tab;
  /** The day the calendar is on, when the link names one. */
  readonly date?: string;
}

const isRealDate = (date: string): boolean => {
  const time = Date.parse(`${date}T00:00:00Z`);
  return !Number.isNaN(time) && new Date(time).toISOString().startsWith(date);
};

/** `#tracks`, `#settings`, `#calendar/2026-01-05`; null for any other hash. */
export function parseTabHash(hash: string): TabLink | null {
  const m = /^#([a-z]+)(?:\/(\d{4}-\d{2}-\d{2}))?$/.exec(hash);
  const tab = TABS.find((x) => x === m?.[1]);
  if (!tab) return null;
  const date = m?.[2];
  if (date === undefined) return { tab };
  return tab === 'calendar' && isRealDate(date) ? { tab, date } : null;
}

/** The hash that names a screen; the calendar on today is the bare address. */
export function tabHash(tab: Tab, date?: string): string {
  if (tab !== 'calendar') return `#${tab}`;
  return date === undefined ? '' : `#calendar/${date}`;
}
