import { useState } from 'react';
import { useLocale } from './context';
import type { InstallState } from './platform/install';

interface InstallButtonProps {
  install: Exclude<InstallState, { kind: 'installed' }>;
  /** A whole settings row, laid out as in the sibling apps, rather than a button beside other words. */
  row?: boolean;
}

/** The install button. The steps to do it by hand appear only once pressing it could not install. */
export function InstallButton({ install, row = false }: InstallButtonProps) {
  const { t } = useLocale();
  const [asked, setAsked] = useState(false);
  const press = () => (install.kind === 'promptable' ? void install.install() : setAsked(true));
  return (
    <>
      {row ? (
        <button className="install-row" onClick={press}>
          <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" aria-hidden="true">
            <rect x="3.5" y="3.5" width="17" height="17" rx="4.5" />
            <path d="M12 8.5v7M8.5 12h7" />
          </svg>
          <span>{t.installRow}</span>
          <b>{t.installApp}</b>
        </button>
      ) : (
        <button className="btn primary" onClick={press}>
          {t.installApp}
        </button>
      )}
      {asked && install.kind !== 'promptable' && (
        <span className="small" role="status">
          {install.kind === 'manual' ? t.installManual : t.installHow}
        </span>
      )}
    </>
  );
}
