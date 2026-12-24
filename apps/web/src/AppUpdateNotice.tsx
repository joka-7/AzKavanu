import { useEffect, useState } from 'react';
import { useLocale } from './context';
import { ANDROID_APP_URL, newerVersion } from './platform/androidApp';
import { isNative } from './platform/notifications';
import { prefs } from './platform/prefs';

const CHECKED_KEY = 'azk.updateCheckedAt';
const DISMISSED_KEY = 'azk.updateDismissed';
const DAY_MS = 24 * 60 * 60_000;

/** In the Android app, which nothing updates by itself: says when a newer one is published. Asks at most once a day. */
export function AppUpdateNotice({ check = isNative ? newerVersion : null }: { check?: (() => Promise<string | null>) | null }) {
  const { t } = useLocale();
  const [version, setVersion] = useState<string | null>(null);
  useEffect(() => {
    if (!check || Date.now() - Number(prefs.get(CHECKED_KEY) ?? 0) < DAY_MS) return;
    check().then(
      (found) => {
        // Only an answered check counts for the day, and one that found something is repeated until it is dealt with.
        if (found === null) prefs.set(CHECKED_KEY, String(Date.now()));
        else if (found !== prefs.get(DISMISSED_KEY)) setVersion(found);
      },
      (err: unknown) => console.warn('Could not look for a new version', err), // Offline, most often.
    );
  }, [check]);
  if (version === null) return null;

  const dismiss = () => {
    prefs.set(DISMISSED_KEY, version);
    prefs.set(CHECKED_KEY, String(Date.now()));
    setVersion(null);
  };
  return (
    <aside className="done-note" aria-label={t.updateTitle}>
      <span>{t.updateTitle}</span>
      <span className="actions tight">
        <a className="btn primary" href={ANDROID_APP_URL} target="_blank" rel="noopener noreferrer">
          {t.updateGet}
        </a>
        <button className="btn" onClick={dismiss}>
          {t.notNow}
        </button>
      </span>
    </aside>
  );
}
