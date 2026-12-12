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
