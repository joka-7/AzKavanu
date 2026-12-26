import { useId } from 'react';

/** A screen that can be switched to, with an optional line saying what it is for. */
export interface ScreenChoice<Id extends string> {
  id: Id;
  label: string;
  hint?: string;
}

interface ScreenSwitchProps<Id extends string> {
  /** The section these screens belong to. */
  label: string;
  screens: readonly ScreenChoice<Id>[];
  current: Id;
  onPick: (id: Id) => void;
}

/** Side-by-side buttons at the top of a section that holds more than one screen. */
export function ScreenSwitch<Id extends string>({ label, screens, current, onPick }: ScreenSwitchProps<Id>) {
  const baseId = useId();
  return (
    <div className="screen-switch" role="group" aria-label={label}>
      {screens.map(({ id, label: name, hint }) => (
        <button
          key={id}
          aria-pressed={current === id}
          aria-labelledby={`${baseId}-${id}`}
          aria-describedby={hint ? `${baseId}-${id}-hint` : undefined}
          onClick={() => onPick(id)}
        >
          <span id={`${baseId}-${id}`}>{name}</span>
          {hint && <small id={`${baseId}-${id}-hint`}>{hint}</small>}
        </button>
      ))}
    </div>
  );
}
