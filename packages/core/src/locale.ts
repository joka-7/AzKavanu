/**
 * First-run defaults from the device language: English or French as such, outside Israel's parasha
 * calendar; any other language gets Hebrew and the Israel calendar.
 */
export function defaultsForLanguage(language: string): { locale: 'he' | 'en' | 'fr'; israel: boolean } {
  const lower = language.toLowerCase();
  if (lower.startsWith('en')) return { locale: 'en', israel: false };
  if (lower.startsWith('fr')) return { locale: 'fr', israel: false };
  return { locale: 'he', israel: true };
}
