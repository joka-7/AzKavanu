import { gematriya } from '@hebcal/core';
import { useLocale } from '../context';
import { weekdayNames } from '../describe';
import { toggle, type WhenKind, type WhenValue } from '../when';
import { TimeField } from './TimeField';

/** The weekday or day of the month a repeat starts on, when the date is known. */
function anchoredDays(kind: WhenKind, anchorDate: string | undefined): Partial<WhenValue> {
  if (!anchorDate) return {};
  const date = new Date(`${anchorDate}T12:00:00`);
  if (Number.isNaN(date.getTime())) return {};
  if (kind === 'weekly') return { daysOfWeek: [date.getDay()] };
  if (kind === 'monthly') return { daysOfMonth: [date.getDate()] };
  return {};
}

interface Props {
  value: WhenValue;
  onChange: (patch: Partial<WhenValue>) => void;
  /** Which repeats are offered, in this order; none when the study itself says on which days it is. */
  kinds: readonly WhenKind[];
  /** True for a track, where "any time of day" is an answer; a meeting always has a time. */
  timeOptional: boolean;
  /** Whether a monthly repeat can follow the Hebrew calendar; a meeting's dates are always Gregorian. */
  hebrewMonths: boolean;
  /** Names the start time; a track says "From", a meeting "Time". */
  timeLabel?: string;
  /** The date the first occurrence is on, if known: "every week" then starts on that weekday and "every month" on that date. */
  anchorDate?: string;
}

/** Every day, some weekdays or dates, a number of times, or once; and at what time. One form part for a track, a meeting and a calendar event. */
export function WhenFields({ value, onChange, kinds, timeOptional, hebrewMonths, timeLabel, anchorDate }: Props) {
  const { locale, t } = useLocale();
  const dayNames = weekdayNames(locale);
  const labels: Record<WhenKind, string> = {
    none: t.whenNone,
    daily: t.whenDaily,
    weekly: t.whenWeekly,
    monthly: t.whenMonthly,
    perWeek: t.whenPerWeek,
    perMonth: t.whenPerMonth,
  };
  const flexible = value.when === 'perWeek' || value.when === 'perMonth';
  const showTime = value.timed || !timeOptional;
  return (
    <>
      {kinds.length > 0 && (
        <fieldset className="field">
          <legend>{t.when}</legend>
          <div className="presets" role="group" aria-label={t.when}>
            {kinds.map((k) => (
              <button type="button" key={k} className="preset" aria-pressed={value.when === k} onClick={() => onChange({ when: k, ...anchoredDays(k, anchorDate) })}>
                {labels[k]}
              </button>
            ))}
          </div>
        </fieldset>
      )}

      {value.when === 'weekly' && (
        <div className="days" role="group" aria-label={t.whenWeekly}>
          {dayNames.map((name, i) => (
            // oxlint-disable-next-line react/no-array-index-key -- a fixed list of weekdays; the index is the weekday number
            <button type="button" key={i} className="day-toggle" aria-pressed={value.daysOfWeek.includes(i)} onClick={() => onChange({ daysOfWeek: toggle(value.daysOfWeek, i) })}>
              {name}
            </button>
          ))}
        </div>
      )}
      {value.when === 'monthly' && (
        <>
          {hebrewMonths && (
            <label className="field narrow">
              <span>{t.monthOf}</span>
              <select
                value={value.monthCalendar}
                // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the two options below are the two calendars
                onChange={(e) => onChange({ monthCalendar: e.target.value as WhenValue['monthCalendar'] })}
              >
                <option value="gregorian">{t.monthGregorian}</option>
                <option value="hebrew">{t.monthHebrew}</option>
              </select>
            </label>
          )}
          <div className="days month-days" role="group" aria-label={t.whenMonthly}>
            {Array.from({ length: value.monthCalendar === 'hebrew' ? 30 : 31 }, (_, i) => i + 1).map((d) => (
              <button type="button" key={d} className="day-toggle" aria-pressed={value.daysOfMonth.includes(d)} onClick={() => onChange({ daysOfMonth: toggle(value.daysOfMonth, d) })}>
                {value.monthCalendar === 'hebrew' && locale === 'he' ? gematriya(d) : d}
              </button>
            ))}
          </div>
        </>
      )}
      {flexible && (
        <label className="field narrow">
          <span>{value.when === 'perWeek' ? t.timesPerWeek : t.timesPerMonth}</span>
          <input type="number" min={1} max={value.when === 'perWeek' ? 7 : 31} value={value.times} onChange={(e) => onChange({ times: e.target.value })} />
        </label>
      )}

      {timeOptional && (
        <label className="field">
          <span>{t.timeOfDay}</span>
          <select value={value.timed ? 'fixed' : 'any'} onChange={(e) => onChange({ timed: e.target.value === 'fixed' })}>
            <option value="any">{t.timeAny}</option>
            <option value="fixed">{t.timeFixed}</option>
          </select>
        </label>
      )}
      {showTime && !flexible && (
        <>
          <div className="field">
            <span>{timeLabel ?? t.timeFrom}</span>
            <TimeField label={timeLabel ?? t.timeFrom} value={value.timeStart} onChange={(v) => onChange({ timeStart: v })} />
          </div>
          {value.when === 'weekly' && value.daysOfWeek.length > 0 && (
            <>
              <label className="choice">
                <input type="checkbox" checked={value.perDay} onChange={(e) => onChange({ perDay: e.target.checked })} /> {t.eventDayTimes}
              </label>
              {value.perDay &&
                [...value.daysOfWeek].sort((a, b) => a - b).map((d) => (
                  <div className="field" key={d}>
                    <span>{dayNames[d]}</span>
                    <TimeField label={dayNames[d] ?? ''} value={value.dayStarts[String(d)] ?? value.timeStart} onChange={(v) => onChange({ dayStarts: { ...value.dayStarts, [String(d)]: v } })} />
                  </div>
                ))}
            </>
          )}
        </>
      )}
    </>
  );
}
