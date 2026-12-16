import { useLocale } from '../context';

const HOURS = Array.from({ length: 24 }, (_, h) => String(h).padStart(2, '0'));
const MINUTES = Array.from({ length: 12 }, (_, i) => String(i * 5).padStart(2, '0'));

interface Props {
  /** What the time is for; the two parts are named from it for screen readers. */
  label: string;
  /** `HH:MM` on the 24-hour clock, or empty when the time is optional and not set. */
  value: string;
  onChange: (value: string) => void;
  optional?: boolean;
}

/**
 * A time on the 24-hour clock. The browser's own time field follows the device's locale and shows
 * 7:00 PM on an English phone even in a Hebrew page; two lists always show 19:00.
 */
export function TimeField({ label, value, onChange, optional = false }: Props) {
  const { t } = useLocale();
  const [hour = '', minute = ''] = value.split(':');
  // A loaded time that is not on a five-minute step stays as it is.
  const minutes = minute && !MINUTES.includes(minute) ? [...MINUTES, minute].sort() : MINUTES;
  const change = (h: string, m: string) => onChange(h === '' ? '' : `${h}:${m === '' ? '00' : m}`);
  return (
    <span className="time-field" dir="ltr">
      <select aria-label={`${label}, ${t.timeHour}`} required={!optional} value={hour} onChange={(e) => change(e.target.value, minute)}>
        {optional && <option value="">--</option>}
        {HOURS.map((h) => (
          <option key={h} value={h}>
            {h}
          </option>
        ))}
      </select>
      <span aria-hidden="true">:</span>
      <select aria-label={`${label}, ${t.timeMinute}`} required={!optional} value={hour === '' ? '' : minute} disabled={hour === ''} onChange={(e) => change(hour, e.target.value)}>
        {hour === '' && <option value="">--</option>}
        {minutes.map((m) => (
          <option key={m} value={m}>
            {m}
          </option>
        ))}
      </select>
    </span>
  );
}
