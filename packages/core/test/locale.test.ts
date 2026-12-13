import { describe, expect, it } from 'vitest';
import { defaultsForLanguage, resolveLocale } from '../src';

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

describe('resolveLocale', () => {
  it.each([
    ['a stored choice beats the device language', 'he', false, 'en-US', 'he'],
    ['a stored choice beats the earlier-language rule', 'fr', true, 'en-US', 'fr'],
    ['an unknown stored value is ignored', 'xx', false, 'fr-FR', 'fr'],
    ['a French device that used the app and never chose keeps Hebrew', null, true, 'fr-FR', 'he'],
    ['an English device that used the app and never chose keeps English', null, true, 'en-US', 'en'],
    ['a device opened for the first time follows its language: English', null, false, 'en-GB', 'en'],
    ['a device opened for the first time follows its language: French', null, false, 'fr-FR', 'fr'],
    ['a device opened for the first time follows its language: other is Hebrew', null, false, 'ru', 'he'],
  ])('%s', (_name, stored, usedBefore, language, expected) => {
    expect(resolveLocale(stored, usedBefore, language)).toBe(expected);
  });
});
