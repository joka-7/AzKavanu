import { isNative } from './platform/notifications';

/** The Android app is served from https://localhost, which nobody else can open; links point at the hosted web app. */
const HOSTED_APP_URL = 'https://kavanu-yahad.vercel.app/';

export function inviteLink(fileId: string, ownerKey?: string): string {
  const base = isNative ? HOSTED_APP_URL : `${location.origin}${location.pathname}`;
  // The owner's public key lets the joiner's app check that the file really is the owner's signed group.
  return `${base}#join=${fileId}${ownerKey ? `&key=${ownerKey}` : ''}`;
}
