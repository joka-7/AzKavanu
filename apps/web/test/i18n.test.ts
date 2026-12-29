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

  it('uses the French singular for 0 and 1', () => {
    expect([strings.fr.streak(1), strings.fr.alarmMin(1), strings.fr.weekDays(0), strings.fr.weekDays(1)]).toEqual([
      'Série de 1 jour',
      '1 minute avant',
      '0 jour',
      '1 jour',
    ]);
    expect([strings.fr.streak(3), strings.fr.alarmMin(15), strings.fr.weekDays(2)]).toEqual(['Série de 3 jours', '15 minutes avant', '2 jours']);
  });

  it('uses the Hebrew singular on the progress screen', () => {
    expect([strings.he.streak(1), strings.he.streak(3), strings.he.summaryDone(1)]).toEqual([
      'רצף של יום אחד',
      'רצף של 3 ימים',
      'יחידה אחת הושלמה ב־30 הימים האחרונים',
    ]);
  });
});
