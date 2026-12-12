import { describe, expect, it } from 'vitest';
import { defaultsForLanguage } from '../src';

describe('defaultsForLanguage', () => {
  it.each([
    { language: 'he', locale: 'he', israel: true },
    { language: 'he-IL', locale: 'he', israel: true },
    { language: 'en', locale: 'en', israel: true },
    { language: 'en-US', locale: 'en', israel: true },
    { language: 'EN-gb', locale: 'en', israel: true },
    { language: 'fr', locale: 'fr', israel: true },
    { language: 'fr-FR', locale: 'fr', israel: true },
    { language: 'FR-ca', locale: 'fr', israel: true },
    { language: 'ru', locale: 'he', israel: true },
    { language: '', locale: 'he', israel: true },
  ])('$language gives $locale and Israel=$israel', ({ language, locale, israel }) => {
    expect(defaultsForLanguage(language)).toEqual({ locale, israel });
  });
});
