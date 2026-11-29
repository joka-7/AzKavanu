/** First-run defaults from the device language: Hebrew and the Israel parasha calendar, unless the device is set to English. */
export function defaultsForLanguage(language: string): { locale: 'he' | 'en'; israel: boolean } {
  const english = language.toLowerCase().startsWith('en');
  return { locale: english ? 'en' : 'he', israel: !english };
}
