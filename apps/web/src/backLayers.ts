import { useEffect, useEffectEvent } from 'react';

/**
 * Back closes what is open on top of a screen (a sheet, a question, a form) before it changes the tab.
 * The browser only tells a page about Back when there is an entry to go back to, so an open layer holds
 * one history entry. Closing it any other way leaves that entry behind; it is reused by the next layer
 * or tab, and skipped if Back reaches it.
 */
const layers: (() => void)[] = [];
let onSpareEntry = false;

const isLayerEntry = (state: unknown): boolean => typeof state === 'object' && state !== null && Reflect.get(state, 'kavanuLayer') === true;

function holdEntry(): void {
  if (onSpareEntry) return;
  const state: unknown = history.state;
  history.pushState({ ...(typeof state === 'object' ? state : {}), kavanuLayer: true }, '');
  onSpareEntry = true;
}

/** Adds a history entry for a newly opened screen, in place of an entry a closed layer left behind. */
export function pushScreen(state: Record<string, unknown>, url?: string): void {
  if (onSpareEntry) history.replaceState(state, '', url);
  else history.pushState(state, '', url);
  onSpareEntry = false;
}

/** Handles a Back that a layer was waiting for; false means it belongs to the screen underneath. */
export function backClosedLayer(state: unknown): boolean {
  const wasHeld = onSpareEntry;
  onSpareEntry = isLayerEntry(state);
  if (!wasHeld || onSpareEntry) return false;
  const top = layers.at(-1);
  if (!top) {
    history.back();
    return true;
  }
  top();
  return true;
}

/** While `open`, Back calls `onBack` instead of leaving the screen. */
export function useBackLayer(open: boolean, onBack: () => void): void {
  const back = useEffectEvent(onBack);
  useEffect(() => {
    if (!open) return;
    const layer = () => {
      back();
      // The answer may be to stay (or a layer below is still open), and the entry was just used up.
      window.setTimeout(() => layers.length > 0 && holdEntry(), 0);
    };
    layers.push(layer);
    holdEntry();
    return () => {
      layers.splice(layers.indexOf(layer), 1);
    };
  }, [open]);
}
