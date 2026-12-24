import { useEffect, useRef, type KeyboardEvent, type RefObject } from 'react';
import { useBackLayer } from './backLayers';

const FOCUSABLE = 'a[href], button:not(:disabled), input:not(:disabled):not([hidden]), select:not(:disabled), textarea:not(:disabled), summary, [tabindex="0"]';

/** What Tab can reach inside `box`, in order; the content of a folded section is not reachable. */
function focusableIn(box: HTMLElement): HTMLElement[] {
  return [...box.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => {
    const folded = el.closest('details:not([open])');
    return !el.closest('[hidden]') && (folded === null || !box.contains(folded) || el.parentElement === folded);
  });
}

/**
 * What a box over the page owes the person: focus starts on `first` and returns to where it was, Tab
 * stays inside, and Escape or Back closes it.
 */
export function useModal<E extends HTMLElement>(first: RefObject<HTMLElement | null>, onClose: () => void) {
  const box = useRef<E>(null);
  useEffect(() => {
    const opener = document.activeElement;
    first.current?.focus();
    return () => {
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
    };
  }, [first]);
  useBackLayer(true, onClose);

  const onKeyDown = (event: KeyboardEvent<E>) => {
    // A box opened from inside another must not close or steer the one below it too.
    event.stopPropagation();
    if (event.key === 'Escape') return onClose();
    if (event.key !== 'Tab' || !box.current) return;
    const reachable = focusableIn(box.current);
    const edge = event.shiftKey ? reachable[0] : reachable.at(-1);
    const target = event.shiftKey ? reachable.at(-1) : reachable[0];
    if (document.activeElement !== edge) return;
    event.preventDefault();
    target?.focus();
  };
  return { box, onKeyDown };
}
