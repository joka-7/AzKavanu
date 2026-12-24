import { App as CapacitorApp } from '@capacitor/app';

/** The website whose links Android opens in the app (see `public/.well-known/assetlinks.json`). */
export const APP_LINK_HOST = 'kavanu-yahad.vercel.app';

/** The part of a link the app acts on (`#done=`, `#join=`, …), or null when it is not the website's. */
export function appLinkHash(url: string): string | null {
  const link = URL.parse(url);
  return link?.protocol === 'https:' && link.host === APP_LINK_HOST && link.hash ? link.hash : null;
}

/** Puts a tapped link's hash on the page, where `App` reads it, at launch or while running. */
export function followAppLinks(): void {
  CapacitorApp.addListener('appUrlOpen', ({ url }) => {
    const hash = appLinkHash(url);
    if (hash) location.hash = hash;
  }).catch((err: unknown) => console.warn('Links are not handled', err));
}
