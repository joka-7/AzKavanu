import { createContext, useCallback, useContext, useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { useLocale } from './context';

export interface ConfirmOptions {
  /** The action button's label; the question alone does not say what pressing it does. */
  readonly confirmLabel?: string;
}

type Ask = (message: string, options?: ConfirmOptions) => Promise<boolean>;

interface Pending {
  readonly message: string;
  readonly confirmLabel: string | undefined;
  readonly answer: (confirmed: boolean) => void;
}

const ConfirmContext = createContext<Ask | null>(null);

/** Asks a yes/no question in the app's own box, instead of the browser's "this site says" one. */
export function useConfirm(): Ask {
  const ask = useContext(ConfirmContext);
  if (!ask) throw new Error('useConfirm needs a ConfirmProvider above it');
  return ask;
}

export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [pending, setPending] = useState<Pending | null>(null);
  const ask = useCallback<Ask>(
    (message, options) =>
      new Promise<boolean>((resolve) => {
        setPending({ message, confirmLabel: options?.confirmLabel, answer: resolve });
      }),
    [],
  );
  const close = (confirmed: boolean) => {
    pending?.answer(confirmed);
    setPending(null);
  };
  return (
    <ConfirmContext.Provider value={ask}>
      {children}
      {pending && <ConfirmBox pending={pending} onAnswer={close} />}
    </ConfirmContext.Provider>
  );
}

function ConfirmBox({ pending, onAnswer }: { pending: Pending; onAnswer: (confirmed: boolean) => void }) {
  const { t } = useLocale();
  const cancel = useRef<HTMLButtonElement>(null);
  // The safe answer holds the focus, so a stray Enter cannot delete anything.
  useEffect(() => cancel.current?.focus(), []);
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') onAnswer(false);
  };
  return (
    <div className="confirm-backdrop" data-testid="confirm-backdrop" onClick={() => onAnswer(false)}>
      {/* The box stops clicks, so only the dimmed area around it dismisses. */}
      <div className="confirm-box" role="alertdialog" aria-modal="true" aria-describedby="confirm-message" onKeyDown={onKeyDown} onClick={(e) => e.stopPropagation()}>
        <p id="confirm-message">{pending.message}</p>
        <div className="actions">
          <button ref={cancel} className="btn" onClick={() => onAnswer(false)}>
            {t.cancel}
          </button>
          <button className="btn danger" onClick={() => onAnswer(true)}>
            {pending.confirmLabel ?? t.confirmAction}
          </button>
        </div>
      </div>
    </div>
  );
}
