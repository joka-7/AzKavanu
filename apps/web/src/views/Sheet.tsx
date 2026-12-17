import {
  useEffect,
  useId,
  useRef,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { useLocale } from "../context";

interface SheetProps {
  title: string;
  onClose: () => void;
  children: ReactNode;
}

/** A panel that rises over the screen from the bottom, so a side task never opens somewhere the person is not looking. */
export function Sheet({ title, onClose, children }: SheetProps) {
  const { t } = useLocale();
  const titleId = useId();
  const closeButton = useRef<HTMLButtonElement>(null);
  useEffect(() => closeButton.current?.focus(), []);
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Escape") onClose();
  };
  return (
    <div
      className="sheet-backdrop"
      data-testid="sheet-backdrop"
      onClick={onClose}
    >
      {/* The sheet stops clicks, so only the dimmed area above it dismisses. */}
      <div
        className="sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onKeyDown={onKeyDown}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sheet-head">
          <h2 id={titleId}>{title}</h2>
          <button
            ref={closeButton}
            type="button"
            className="btn"
            onClick={onClose}
          >
            {t.sheetClose}
          </button>
        </div>
        <div className="sheet-body">{children}</div>
      </div>
    </div>
  );
}
