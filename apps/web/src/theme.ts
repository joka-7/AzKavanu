import { prefs } from './platform/prefs';

/** `device` follows the phone's or computer's own setting. Like the language, the choice belongs to one device. */
export type Theme = 'device' | 'light' | 'dark';
export const THEMES: readonly Theme[] = ['device', 'light', 'dark'];

const KEY = 'azk.theme';
const DARK = /prefers-color-scheme:\s*dark/;
/** The stylesheet's dark rules and the condition each was written with. */
const darkRules = new Map<CSSMediaRule, string>();

export function chosenTheme(): Theme {
  const saved = prefs.get(KEY);
  return saved === 'light' || saved === 'dark' ? saved : 'device';
}

/** What a dark rule's condition becomes: always on, never on, or as written. */
export function darkCondition(theme: Theme, written: string): string {
  return theme === 'dark' ? 'all' : theme === 'light' ? 'not all' : written;
}

/**
 * The dark colours are written once, under `prefers-color-scheme: dark`. A chosen theme turns those
 * rules on or off, and tells the browser which colours its own controls take.
 */
export function applyTheme(theme: Theme = chosenTheme()): void {
  for (const sheet of document.styleSheets) {
    for (const rule of sheet.cssRules) {
      if (rule instanceof CSSMediaRule && DARK.test(rule.media.mediaText)) darkRules.set(rule, rule.media.mediaText);
    }
  }
  for (const [rule, written] of darkRules) rule.media.mediaText = darkCondition(theme, written);
  document.documentElement.style.colorScheme = theme === 'device' ? '' : theme;
}

export function setTheme(theme: Theme): void {
  if (theme === 'device') prefs.remove(KEY);
  else prefs.set(KEY, theme);
  applyTheme(theme);
}
