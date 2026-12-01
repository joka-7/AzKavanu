import { describe, expect, it } from 'vitest';
import { cycleNames, strings } from '../src/i18n';

describe('strings', () => {
  const locales = Object.keys(strings) as (keyof typeof strings)[];

  it.each(locales)('%s has every string English has, and no others', (locale) => {
    expect(Object.keys(strings[locale]).sort()).toEqual(Object.keys(strings.en).sort());
  });

  it.each(locales)('%s has a name for every established cycle', (locale) => {
    expect(Object.keys(cycleNames[locale]).sort()).toEqual(Object.keys(cycleNames.en).sort());
    expect(Object.values(cycleNames[locale]).every((name) => name.length > 0)).toBe(true);
  });

  it('has French wording for the screens, not English left in place', () => {
    expect(strings.fr.navCalendar).toBe('Calendrier');
    expect(strings.fr.skipToContent).not.toBe(strings.en.skipToContent);
  });
});
