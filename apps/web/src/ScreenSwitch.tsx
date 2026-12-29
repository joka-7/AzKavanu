import { useId } from 'react';

/** A screen that can be switched to, with an optional line saying what it is for. */
export interface ScreenChoice<Id extends string> {
  id: Id;
  label: string;
  /** The path of a 24 by 24 line icon. */
  icon: string;
  hint?: string;
}

interface ScreenSwitchProps<Id extends string> {
  /** The section these screens belong to. */
  label: string;
  screens: readonly ScreenChoice<Id>[];
  current: Id;
  onPick: (id: Id) => void;
}

/** One switch at the top of a section that holds more than one screen; the page under it takes the chosen side's colour. */
export function ScreenSwitch<Id extends string>({ label, screens, current, onPick }: ScreenSwitchProps<Id>) {
  const baseId = useId();
  return (
    <div className="screen-switch" role="group" aria-label={label}>
      {screens.map(({ id, label: name, icon, hint }) => (
        <button
          key={id}
          aria-pressed={current === id}
          aria-labelledby={`${baseId}-${id}`}
          aria-describedby={hint ? `${baseId}-${id}-hint` : undefined}
          onClick={() => onPick(id)}
        >
          <span className="screen-name">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d={icon} />
            </svg>
            <span id={`${baseId}-${id}`}>{name}</span>
          </span>
          {hint && <small id={`${baseId}-${id}-hint`}>{hint}</small>}
        </button>
      ))}
    </div>
  );
}
