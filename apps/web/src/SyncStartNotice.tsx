import { useSyncExternalStore } from 'react';
import { useLocale, useServices } from './context';

/**
 * Shown while a tap is renewing the Google sign-in. Google's window can flash open and shut by
 * itself; this says why. It fades in after a moment, so a renewal that finishes at once shows nothing.
 */
export function SyncStartNotice() {
  const { sync } = useServices();
  const { t } = useLocale();
  const renewing = useSyncExternalStore(sync.subscribe, sync.isRenewing);
  if (!renewing) return null;
  return (
    <p className="done-note sync-start" role="status">
      {t.syncStarting}
    </p>
  );
}
