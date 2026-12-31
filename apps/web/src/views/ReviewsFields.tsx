import { SHARED_REVIEW_ORDER, addDays, dayOfWeek, reviewVolumes, sectionFinish, sessionOn, sundayFrom, toLocalDate, type ISODate, type Schedule, type Session } from '@kavanu/core';
import { useLocale } from '../context';
import { useWithHebrewDate } from '../hebrewDate';
import { intlFor } from '../i18n';
import { volumeName } from '../materialSearch';
import { DateInput } from './DateInput';

/** Where a study of the Talmud with reviews starts: with everyone, or on a day and in a tractate of one's own. */
export interface ReviewsValue {
  reviewsFrom: 'shared' | 'own';
  reviewsTractate: string;
  startDate: string;
  /** The day a track that is already saved joined the shared order; empty until then. */
  joinedOn: string;
}

export function reviewsSchedule(value: ReviewsValue, today: ISODate): Extract<Schedule, { kind: 'talmudReviews' }> {
  if (value.reviewsFrom === 'shared') return { kind: 'talmudReviews', startDate: value.joinedOn || today, order: SHARED_REVIEW_ORDER };
  const sunday = sundayFrom(value.startDate);
  return { kind: 'talmudReviews', startDate: sunday, order: { date: sunday, tractate: value.reviewsTractate } };
}

export function reviewsValue(schedule: Extract<Schedule, { kind: 'talmudReviews' }>): ReviewsValue {
  const { order, startDate } = schedule;
  const shared = order.date === SHARED_REVIEW_ORDER.date && order.tractate === SHARED_REVIEW_ORDER.tractate;
  return { reviewsFrom: shared ? 'shared' : 'own', reviewsTractate: order.tractate, startDate, joinedOn: shared ? startDate : '' };
}

/** A track that is only looked at, from the start of the shared order. */
const SHARED_TRACK = {
  id: 'preview',
  title: '',
  color: '#000000',
  schedule: { kind: 'talmudReviews', startDate: SHARED_REVIEW_ORDER.date, order: SHARED_REVIEW_ORDER },
  link: { provider: 'none' },
  reminders: [],
  archived: false,
  deleted: false,
  hlc: '',
} satisfies Parameters<typeof sessionOn>[0];

export function ReviewsFields({ value, onChange, today }: { value: ReviewsValue; onChange: (patch: Partial<ReviewsValue>) => void; today: ISODate }) {
  const { locale, t } = useLocale();
  const withHebrew = useWithHebrewDate();
  const place = (s: Session | null) => (s && ((locale === 'he' && s.labelHe) || s.label)) ?? '';
  const dateText = (date: ISODate) => withHebrew(new Intl.DateTimeFormat(intlFor(locale), { day: 'numeric', month: 'long', year: 'numeric' }).format(toLocalDate(date)), date);

  const friday = sessionOn(SHARED_TRACK, addDays(today, 5 - dayOfWeek(today)));
  const shabbat = sessionOn(SHARED_TRACK, addDays(today, 6 - dayOfWeek(today)));
  const finish = sectionFinish(SHARED_TRACK, today);
  const week: [string, string][] =
    friday?.weekend === 'same'
      ? [[t.reviewsWeekdays, place(friday)], [t.reviewsWeekend, t.reviewsAgain(place(friday))]]
      : [[t.reviewsFriday, place(friday)], [t.reviewsShabbat, place(shabbat)]];
  const sunday = value.startDate && sundayFrom(value.startDate);

  return (
    <>
      <p className="muted">{t.reviewsAbout}</p>
      <fieldset className="field">
        <legend>{t.reviewsWhere}</legend>
        <div className="choice-rows">
          <label className="choice-row">
            <input type="radio" name="reviews-from" checked={value.reviewsFrom === 'shared'} onChange={() => onChange({ reviewsFrom: 'shared' })} />
            <span>
              <strong>{t.reviewsShared}</strong>
              <br />
              <span className="muted small">{t.reviewsSharedToday(place(sessionOn(SHARED_TRACK, today)))}</span>
            </span>
          </label>
          <label className="choice-row">
            <input type="radio" name="reviews-from" checked={value.reviewsFrom === 'own'} onChange={() => onChange({ reviewsFrom: 'own', startDate: sundayFrom(value.startDate || today) })} />
            <span>
              <strong>{t.reviewsOwn}</strong>
              <br />
              <span className="muted small">{t.reviewsOwnHint}</span>
            </span>
          </label>
        </div>
      </fieldset>
      {value.reviewsFrom === 'shared' ? (
        <dl className="preview-rows">
          {week.map(([name, what]) => (
            <div key={name}>
              <dt>{name}</dt>
              <dd>{what}</dd>
            </div>
          ))}
          {finish && (
            <div>
              <dt>{t.sectionEnds(locale === 'he' ? finish.sectionHe : finish.section, dateText(finish.date))}</dt>
            </div>
          )}
        </dl>
      ) : (
        <>
          <label className="field">
            <span>{t.reviewsTractate}</span>
            <select value={value.reviewsTractate} onChange={(e) => onChange({ reviewsTractate: e.target.value })}>
              {reviewVolumes().map(({ start, sections: [first] }) => first && (
                <option key={start} value={first.name}>
                  {volumeName(first.name, locale)}
                </option>
              ))}
            </select>
          </label>
          <label className="field narrow">
            <span>{t.startDate}</span>
            <DateInput required value={value.startDate} onChange={(e) => onChange({ startDate: e.target.value })} />
          </label>
          <p className="muted small" role="status">{sunday && sunday !== value.startDate ? t.reviewsSundayMoved(dateText(sunday)) : t.reviewsSunday}</p>
        </>
      )}
    </>
  );
}
