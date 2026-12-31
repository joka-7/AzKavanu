import type { ComponentProps } from 'react';
import { useLocale } from '../context';
import { hebrewDateText, useShowHebrewDates } from '../hebrewDate';

/** A date field, which the browser shows in the Gregorian calendar only, with the Hebrew date under it when the person wants both. */
export function DateInput({ value, ...rest }: Omit<ComponentProps<'input'>, 'type' | 'value'> & { value: string }) {
  const { locale } = useLocale();
  const shown = useShowHebrewDates();
  return (
    <>
      <input type="date" value={value} {...rest} />
      {shown && /^\d{4}-\d{2}-\d{2}$/.test(value) && <small className="muted hebrew-date">{hebrewDateText(value, locale)}</small>}
    </>
  );
}
