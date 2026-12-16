/** Seven weekday toggle buttons for limiting a reminder to chosen days of the week. */
import { useLocale } from '../context';
import { weekdayNames } from '../describe';

interface WeekdayPickerProps {
  readonly selected: readonly number[];
  readonly onChange: (days: number[]) => void;
}

/** Seven day buttons, 0 = Sunday; an empty selection means every day. */
export function WeekdayPicker({ selected, onChange }: WeekdayPickerProps) {
  const { locale, t } = useLocale();
  return (
    <div className="stack tight">
      <span className="muted small">{t.reminderDaysTrack}</span>
      <div className="days" role="group" aria-label={t.reminderDaysTrack}>
        {weekdayNames(locale).map((name, i) => (
          <button
            type="button"
            key={name}
            className="day-toggle"
            aria-pressed={selected.includes(i)}
            onClick={() => onChange(selected.includes(i) ? selected.filter((d) => d !== i) : [...selected, i].sort((a, b) => a - b))}
          >
            {name}
          </button>
        ))}
      </div>
    </div>
  );
}
