import { useSyncExternalStore } from 'react';

/** Chromium's install prompt; not part of lib.dom. */
interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  readonly userChoice: Promise<{ readonly outcome: 'accepted' | 'dismissed' }>;
}

export type InstallState =
  | { readonly kind: 'installed' }
  | { readonly kind: 'promptable'; readonly install: () => Promise<void> }
  /** iOS Safari never fires the prompt event; the person has to use the share menu. */
  | { readonly kind: 'manual' }
  | { readonly kind: 'unavailable' };

const isStandalone = () =>
  window.matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;
const isIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent);

/** The signed Android build the release workflow publishes on every push to main. */
export const APK_URL = 'https://github.com/joka-7/AzKavanu/releases/latest/download/AzKavanu.apk';
/** The APK installs only on Android; elsewhere the link would download a file that cannot be opened. */
export const isAndroidBrowser = () => /android/i.test(navigator.userAgent);
/** A touch device, where an installed app is worth offering. */
export const isPhone = () => window.matchMedia('(pointer: coarse)').matches;

// The browser fires the event once, early, so it is captured at startup rather than when Settings opens.
let deferred: BeforeInstallPromptEvent | null = null;
let installed = isStandalone();
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferred = e as BeforeInstallPromptEvent;
  snapshot = compute();
  notify();
});
window.addEventListener('appinstalled', () => {
  installed = true;
  deferred = null;
  snapshot = compute();
  notify();
});

async function install(): Promise<void> {
  const event = deferred;
  if (!event) return;
  await event.prompt();
  const { outcome } = await event.userChoice;
  // A prompt event can be used once, whatever the answer.
  deferred = null;
  if (outcome === 'accepted') installed = true;
  snapshot = compute();
  notify();
}

function compute(): InstallState {
  if (installed) return { kind: 'installed' };
  if (deferred) return { kind: 'promptable', install };
  return isIos() ? { kind: 'manual' } : { kind: 'unavailable' };
}

// useSyncExternalStore needs a stable reference between changes.
let snapshot = compute();

export function useInstallState(): InstallState {
  return useSyncExternalStore(
    (onChange) => {
      listeners.add(onChange);
      return () => listeners.delete(onChange);
    },
    () => snapshot,
  );
}
