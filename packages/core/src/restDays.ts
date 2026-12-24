import { HDate, HebrewCalendar, flags } from '@hebcal/core';
import { addDays, dayOfWeek, toLocalDate, type ISODate } from './dates';

/** From this time on, the day before Shabbat or a holiday is quiet too: early enough for winter in most places, since the app does not know where the person is. */
export const EVE_QUIET_FROM = '15:00';

/** Whether a date is Shabbat or a holiday on which work is forbidden (Yom Kippur included), as kept in Israel or elsewhere. */
export function isRestDay(date: ISODate, israel: boolean): boolean {
  if (dayOfWeek(date) === 6) return true;
  const events = HebrewCalendar.getHolidaysOnDate(new HDate(toLocalDate(date)), israel) ?? [];
  return events.some((ev) => (ev.getFlags() & flags.CHAG) !== 0);
}

/** Whether a moment (`HH:MM` on a date) falls on Shabbat or a holiday, or on their eve from `EVE_QUIET_FROM`. The whole day is quiet, the evening it ends in included. */
export function isRestTime(date: ISODate, time: string, israel: boolean): boolean {
  return isRestDay(date, israel) || (time >= EVE_QUIET_FROM && isRestDay(addDays(date, 1), israel));
}
