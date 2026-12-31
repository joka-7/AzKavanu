import { gematriya } from '@hebcal/core';
import { SHARED_REVIEW_ORDER, getCurriculum, recurrenceOf, type Recurrence, type Schedule } from '@kavanu/core';
import { textName, volumeName } from './materialSearch';
import { intlFor, type cycleNames, type strings } from './i18n';

type T = (typeof strings)['en'];

export function weekdayNames(locale: string): string[] {
  const fmt = new Intl.DateTimeFormat(intlFor(locale), { weekday: 'short' });
  // 1 November 2026 is a Sunday.
  return Array.from({ length: 7 }, (_, i) => fmt.format(new Date(2026, 10, 1 + i)));
}

/** "Every day", the weekdays, the dates of the month, or how many times a week or month. */
export function describeRecurrence(rec: Recurrence, t: T, locale: string): string {
  const days = weekdayNames(locale);
  return rec.type === 'daily'
    ? t.whenDaily
      : rec.type === 'weekly'
        ? [...rec.daysOfWeek].sort((a, b) => a - b).map((d) => days[d]).join(', ')
        : rec.type === 'monthly'
          ? rec.calendar === 'hebrew'
            ? t.hebrewMonthDays(
                [...rec.daysOfMonth]
                  .sort((a, b) => a - b)
                  .map((d) => (locale === 'he' ? gematriya(d) : String(d)))
                  .join(', '),
              )
            : t.monthDays([...rec.daysOfMonth].sort((a, b) => a - b).join(', '))
          : rec.per === 'week'
            ? t.xPerWeek(rec.times)
            : t.xPerMonth(rec.times);
}

/** One-line human summary of what a schedule studies and when; `steps` is the length of the track's own list, if it has one. */
export function describeSchedule(s: Schedule, t: T, cycles: (typeof cycleNames)['en'], locale: string, steps = 0): string {
  if (s.kind === 'talmudReviews') return t.reviewsSummary(s.order.date === SHARED_REVIEW_ORDER.date && s.order.tractate === SHARED_REVIEW_ORDER.tractate ? null : volumeName(s.order.tractate, locale));
  const rec = recurrenceOf(s);
  const when = describeRecurrence(rec, t, locale);

  let what = '';
  if (s.kind === 'fixedCycle') {
    what = cycles[s.cycle];
  } else if (s.kind === 'sequential') {
    const c = getCurriculum(s.curriculum);
    if (c) {
      const section = c.sections.find((x) => s.startUnit >= x.start && s.startUnit < x.start + x.count);
      const name = textName(s.curriculum, locale, t);
      what = `${name}${section ? ` (${locale === 'he' ? section.nameHe : section.name})` : ''} × ${s.unitsPerSession}`;
    } else {
      what = steps > 0 ? t.steps(steps) : `${s.unitsPerSession} × ${s.unitLabel || '#'}`;
    }
    if (s.advance === 'completion' || rec.type === 'flexible') what += `\u00a0· ${t.ownPace}`;
  }
  return what ? `${what}\u00a0· ${when}` : when;
}
