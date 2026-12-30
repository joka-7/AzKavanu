import { HDate } from '@hebcal/core';
import { toLocalDate, type ISODate } from '@kavanu/core';
import { useLocale, useRepo } from './context';
import type { Locale } from './i18n';

/** A Hebrew date in the reader's language. hebcal has no French, and its English ordinals ("2nd of Kislev") do not belong in a French sentence. */
export function hebrewDateText(date: ISODate, locale: Locale, { year = true }: { year?: boolean } = {}): string {
  const hd = new HDate(toLocalDate(date));
  switch (locale) {
    case 'he': {
      const text = hd.renderGematriya(true);
      return year ? text : text.split(' ').slice(0, -1).join(' ');
    }
    case 'en':
      return hd.render('en', year);
    case 'fr':
      return `${hd.getDate()} ${hd.getMonthName()}${year ? ` ${hd.getFullYear()}` : ''}`;
  }
}

/** The day a moment falls on in a time zone. */
export const dayInZone = (at: number, timeZone: string): ISODate => new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit', timeZone }).format(new Date(at));

/** Whether Gregorian dates are followed by the Hebrew one: the person's choice in the settings, on by default in Hebrew. */
export function useShowHebrewDates(): boolean {
  const repo = useRepo();
  const { locale } = useLocale();
  return repo.setting('hebrewDates', locale === 'he');
}

/** Adds the Hebrew date in brackets to a Gregorian date already written out, when the person wants both. */
export function useWithHebrewDate(): (text: string, date: ISODate, options?: { year?: boolean }) => string {
  const { locale } = useLocale();
  const shown = useShowHebrewDates();
  return (text, date, options) => (shown ? `${text} (${hebrewDateText(date, locale, options)})` : text);
}
