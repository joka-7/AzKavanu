import { MAX_LEAD, type LeadUnit, type ReminderLead } from '@kavanu/core';
import { useId, useState } from 'react';
import { useLocale } from '../context';

const MODES = ['none', 'start', 'before'] as const;
type Mode = (typeof MODES)[number];

interface Props {
  label: string;
  /** Where the fields start from; after that they hold what the person typed, so half a number is never rewritten. */
  initial: ReminderLead | null;
  units: readonly LeadUnit[];
  /** The words for no reminder; without them there is no such choice. */
  noneLabel?: string;
  /** Called with every complete choice, and not while the number is missing or out of range. */
  onChange: (lead: ReminderLead | null) => void;
}

const modeOf = (lead: ReminderLead | null): Mode => (lead === null ? 'none' : lead.amount === 0 ? 'start' : 'before');

/** When a reminder comes: not at all, at the start, or any number of minutes, hours, days, weeks or months before. */
export function LeadPicker({ label, initial, units, noneLabel, onChange }: Props) {
  const { t } = useLocale();
  const errorId = useId();
  const [mode, setMode] = useState(modeOf(initial));
  const [amount, setAmount] = useState(initial?.amount ? String(initial.amount) : '15');
  const [unit, setUnit] = useState<LeadUnit>(initial?.amount ? initial.unit : 'minutes');
  const isValid = (text: string, of: LeadUnit) => /^\d+$/.test(text) && Number(text) >= 1 && Number(text) <= MAX_LEAD[of];
  const valid = isValid(amount, unit);

  const change = (next: { mode?: Mode; amount?: string; unit?: LeadUnit }) => {
    const m = next.mode ?? mode;
    const a = next.amount ?? amount;
    const u = next.unit ?? unit;
    setMode(m);
    setAmount(a);
    setUnit(u);
    if (m === 'none') onChange(null);
    else if (m === 'start') onChange({ amount: 0, unit: 'minutes' });
    else if (isValid(a, u)) onChange({ amount: Number(a), unit: u });
  };

  return (
    <div className="field" role="group" aria-label={label}>
      <span aria-hidden="true">{label}</span>
      <div className="lead-picker">
        <select aria-label={label} value={mode} onChange={(e) => change({ mode: MODES.find((m) => m === e.target.value) ?? mode })}>
          {noneLabel !== undefined && <option value="none">{noneLabel}</option>}
          <option value="start">{t.alarmAtStart}</option>
          <option value="before">{t.leadBefore}</option>
        </select>
        {mode === 'before' && (
          <>
            <input
              required
              type="number"
              inputMode="numeric"
              min={1}
              max={MAX_LEAD[unit]}
              aria-label={t.leadAmount}
              aria-invalid={!valid}
              aria-describedby={valid ? undefined : errorId}
              value={amount}
              onChange={(e) => change({ amount: e.target.value })}
            />
            <select aria-label={t.leadUnit} value={unit} onChange={(e) => change({ unit: units.find((u) => u === e.target.value) ?? unit })}>
              {units.map((u) => (
                <option key={u} value={u}>
                  {t.leadUnits[u]}
                </option>
              ))}
            </select>
          </>
        )}
      </div>
      {mode === 'before' && !valid && (
        <p id={errorId} className="error" role="alert">
          {t.leadInvalid(MAX_LEAD[unit])}
        </p>
      )}
    </div>
  );
}
