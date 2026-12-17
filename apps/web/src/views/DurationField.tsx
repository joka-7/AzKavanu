import { useId } from 'react';
import { useLocale } from '../context';

const PRESETS = [15, 30, 45, 60, 90, 120];

interface Props {
  label: string;
  /** Minutes, as typed. */
  value: string;
  onChange: (value: string) => void;
}

/** How long something lasts: type the minutes, or pick a usual length from the list. */
export function DurationField({ label, value, onChange }: Props) {
  const { t } = useLocale();
  const list = useId();
  return (
    <label className="field narrow">
      <span>{label}</span>
      <span className="every-row">
        <input required type="number" inputMode="numeric" min={1} max={1440} list={list} value={value} onChange={(e) => onChange(e.target.value)} />
        {t.minutesShort}
      </span>
      <datalist id={list}>
        {PRESETS.map((n) => (
          <option key={n} value={n} />
        ))}
      </datalist>
    </label>
  );
}
