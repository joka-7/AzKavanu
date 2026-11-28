import { Share } from '@capacitor/share';
import { isNative } from './notifications';

export interface SharePayload {
  readonly title: string;
  readonly text: string;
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
