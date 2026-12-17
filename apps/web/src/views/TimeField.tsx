import { useRef, useState } from 'react';
import { useLocale } from '../context';

interface Props {
  /** What the time is for; the parts are named from it for screen readers. */
  label: string;
  /** `HH:MM` on the 24-hour clock. */
  value: string;
  onChange: (value: string) => void;
}

const pad = (n: string): string => n.padStart(2, '0');
const digits = (text: string, max: number): string => {
  const kept = text.replace(/\D/g, '').slice(0, 2);
  return kept !== '' && Number(kept) > max ? String(max) : kept;
};

/**
 * A time on the 24-hour clock that can be typed or picked with the phone's own clock. The browser's
 * own time field follows the device's locale and shows 7:00 PM on an English phone even in a Hebrew
 * page, so the hour and minutes are plain number fields and the native clock only fills them in.
 */
export function TimeField({ label, value, onChange }: Props) {
  const { t } = useLocale();
  const native = useRef<HTMLInputElement>(null);
  const [hour = '', minute = ''] = value.split(':');
  // While a part is being typed it shows what was typed ("1"), not the padded value ("01").
  const [typed, setTyped] = useState<{ hour?: string; minute?: string }>({});
  const emit = (h: string, m: string) => h !== '' && onChange(`${pad(h)}:${pad(m === '' ? '0' : m)}`);
  const settle = () => setTyped({});
  return (
    <span className="time-field" dir="ltr">
      <input
        inputMode="numeric"
        autoComplete="off"
        required
        aria-label={`${label}, ${t.timeHour}`}
        value={typed.hour ?? hour}
        onChange={(e) => {
          const h = digits(e.target.value, 23);
          setTyped({ ...typed, hour: h });
          emit(h, typed.minute ?? minute);
        }}
        onBlur={settle}
      />
      <span aria-hidden="true">:</span>
      <input
        inputMode="numeric"
        autoComplete="off"
        required
        aria-label={`${label}, ${t.timeMinute}`}
        value={typed.minute ?? minute}
        onChange={(e) => {
          const m = digits(e.target.value, 59);
          setTyped({ ...typed, minute: m });
          emit(typed.hour ?? hour, m);
        }}
        onBlur={settle}
      />
      <button
        type="button"
        className="time-clock"
        aria-label={`${label}, ${t.timeClock}`}
        onClick={() => {
          const picker = native.current;
          if (picker && typeof picker.showPicker === 'function') picker.showPicker();
        }}
      >
        <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
          <circle cx="12" cy="12" r="9" />
          <path d="M12 7v5l3 2" />
        </svg>
      </button>
      {/* Its value is always HH:MM on the 24-hour clock, whatever the phone shows to the person. */}
      <input
        ref={native}
        type="time"
        className="time-native"
        tabIndex={-1}
        aria-hidden="true"
        value={value}
        onChange={(e) => e.target.value && onChange(e.target.value)}
      />
    </span>
  );
}
