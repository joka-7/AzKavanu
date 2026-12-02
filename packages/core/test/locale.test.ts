import { describe, expect, it } from 'vitest';
import { defaultsForLanguage } from '../src';

describe('defaultsForLanguage', () => {
  it.each([
    { language: 'he', locale: 'he', israel: true },
    { language: 'he-IL', locale: 'he', israel: true },
    { language: 'en', locale: 'en', israel: false },
    { language: 'en-US', locale: 'en', israel: false },
    { language: 'EN-gb', locale: 'en', israel: false },
    { language: 'fr', locale: 'fr', israel: false },
    { language: 'fr-FR', locale: 'fr', israel: false },
    { language: 'FR-ca', locale: 'fr', israel: false },
    { language: 'ru', locale: 'he', israel: true },
    { language: '', locale: 'he', israel: true },
  ])('$language gives $locale and Israel=$israel', ({ language, locale, israel }) => {
    expect(defaultsForLanguage(language)).toEqual({ locale, israel });
  });
});
