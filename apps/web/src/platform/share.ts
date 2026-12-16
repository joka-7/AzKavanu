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
 * Reads a typed phone number, or null when it cannot be told which country it is in. WhatsApp opens a
 * chat only from the full number with its country code, so `+` or `00` marks one from abroad, and a
 * number that starts with a single `0` is read as Israeli.
 */
export function parseInvitePhone(typed: string): InvitePhone | null {
  const compact = typed.replace(/[\s\-().]/g, '');
  const international = /^\+\d{7,15}$/.test(compact)
    ? compact
    : /^00\d{7,15}$/.test(compact)
      ? `+${compact.slice(2)}`
      : /^0\d{8,10}$/.test(compact)
        ? `+972${compact.slice(1)}`
        : null;
  if (international === null) return null;
  return { sms: international, whatsapp: international.slice(1) };
}

/**
 * Reads several typed numbers, one per line or separated by commas or semicolons. Numbers that cannot
 * be read are returned as typed so the caller can say so; a repeated number is kept once.
 */
export function parseInvitePhones(typed: string): { readonly valid: readonly InvitePhone[]; readonly invalid: readonly string[] } {
  const valid: InvitePhone[] = [];
  const invalid: string[] = [];
  for (const part of typed.split(/[\n,;]+/).map((p) => p.trim()).filter((p) => p !== '')) {
    const phone = parseInvitePhone(part);
    if (phone === null) invalid.push(part);
    else if (!valid.some((v) => v.whatsapp === phone.whatsapp)) valid.push(phone);
  }
  return { valid, invalid };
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

const WHATSAPP_GROUP = /https:\/\/chat\.whatsapp\.com\/[A-Za-z0-9]{10,40}(?![A-Za-z0-9])/;

/**
 * The first WhatsApp group invite link in `text`, or null. Only that exact host over https counts, so
 * text written by someone else cannot pass another address off as a WhatsApp group.
 */
export function whatsappGroupLink(text: string): string | null {
  return WHATSAPP_GROUP.exec(text)?.[0] ?? null;
}

/** `text` with its WhatsApp group link and the blank space around it taken out. */
export function withoutWhatsappGroupLink(text: string): string {
  return text.replace(WHATSAPP_GROUP, '').replace(/[ \t]+\n/g, '\n').trim();
}

/** The one stored note: the WhatsApp link on the first line, then the organizer's own words. */
export function composeNote(chat: string, note: string): string {
  return [chat.trim(), note.trim()].filter(Boolean).join('\n');
}
