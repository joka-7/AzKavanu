/**
 * First-run defaults from the device language: English or French as such, any other language Hebrew.
 * The Torah-reading calendar is Israel's for everyone; outside Israel is a choice made in Settings.
 */
export function defaultsForLanguage(language: string): { locale: 'he' | 'en' | 'fr'; israel: boolean } {
  const lower = language.toLowerCase();
  if (lower.startsWith('en')) return { locale: 'en', israel: true };
  if (lower.startsWith('fr')) return { locale: 'fr', israel: true };
  return { locale: 'he', israel: true };
}

/**
 * The interface language to show. A stored choice always wins. Before French existed, a device not set
 * to English opened in Hebrew and stored nothing, so people who already use the app (`usedBefore`) and
 * never chose keep what they saw. Nobody else has anything stored: the device language decides, and
 * nothing is written, because a written default would count as a choice and override the real one on sync.
 */
export function resolveLocale(stored: string | null, usedBefore: boolean, language: string): 'he' | 'en' | 'fr' {
  if (stored === 'he' || stored === 'en' || stored === 'fr') return stored;
  if (usedBefore) return language.toLowerCase().startsWith('en') ? 'en' : 'he';
  return defaultsForLanguage(language).locale;
}
