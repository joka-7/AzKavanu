import { useState } from 'react';
import { useLocale } from './context';
import { APK_URL, isAndroidBrowser, isPhone, useInstallState } from './platform/install';
import { prefs } from './platform/prefs';
import { isNative } from './platform/notifications';

const DISMISSED_KEY = 'azk.installDismissed';

const wasDismissed = (): boolean => prefs.get(DISMISSED_KEY) === '1';

/** On a phone where the web app is not installed: how to install it, until the person says not now. */
export function InstallBanner() {
  const { t } = useLocale();
  const install = useInstallState();
  const [dismissed, setDismissed] = useState(wasDismissed);
  if (isNative || dismissed || install.kind === 'installed' || !isPhone()) return null;

  const dismiss = () => {
    setDismissed(true);
    prefs.set(DISMISSED_KEY, '1');
  };

  return (
    <aside className="done-note install-note" aria-label={t.installBannerTitle}>
      <div>
        <strong>{t.installBannerTitle}</strong>
        <p className="small">{t.installBannerText}</p>
        {install.kind === 'manual' && <p className="small">{t.installManual}</p>}
        {install.kind === 'unavailable' && <p className="small">{t.installMenuShort}</p>}
        {isAndroidBrowser() && (
          <p className="small">
            <a href={APK_URL} rel="noopener noreferrer" download>
              {t.apkBannerLink}
            </a>
          </p>
        )}
      </div>
      <div className="actions tight">
        {install.kind === 'promptable' && (
          <button className="btn primary" onClick={() => void install.install()}>
            {t.installApp}
          </button>
        )}
        <button className="btn" onClick={dismiss}>
          {t.notNow}
        </button>
      </div>
    </aside>
  );
}
