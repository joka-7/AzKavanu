import { Share } from '@capacitor/share';
import { isNative } from './notifications';

export interface SharePayload {
  readonly title: string;
  readonly text: string;
}

/** A phone number in international form, ready for the phone's own messaging apps. */
export interface InvitePhone {
  /** `+` and digits, for an `sms:` link. */
  readonly sms: string;
  /** Digits only, as WhatsApp's `wa.me` link wants them. */
  readonly whatsapp: string;
}

/**
 * Reads a typed phone number, or null when it is not in international form. WhatsApp opens a chat
 * only from the full number with its country code, so a local number is not accepted.
 */
export function parseInvitePhone(typed: string): InvitePhone | null {
  const compact = typed.replace(/[\s\-().]/g, '');
  if (!/^\+\d{7,15}$/.test(compact)) return null;
  return { sms: compact, whatsapp: compact.slice(1) };
}

/** Whether the platform has a share sheet; the Android WebView has none of its own, so the app uses the Capacitor plugin. */
export const canShare = isNative || typeof navigator.share === 'function';

function isDismissal(err: unknown): boolean {
  if (err instanceof DOMException) return err.name === 'AbortError';
  return err instanceof Error && /cancel/i.test(err.message);
}

/** Opens the share sheet. Resolves quietly when the person dismisses it; any other failure rejects. */
export async function shareText({ title, text }: SharePayload): Promise<void> {
  try {
    if (isNative) await Share.share({ title, text, dialogTitle: title });
    else await navigator.share({ title, text });
  } catch (err) {
    if (!isDismissal(err)) throw err;
  }
}
