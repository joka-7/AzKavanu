import { useState } from 'react';
import { useLocale } from './context';
import type { InstallState } from './platform/install';

/**
 * The install button. A browser that offered to install does it at once; one that did not can only be
 * told where its own menu item is, so pressing says so.
 */
export function InstallButton({ install }: { install: Extract<InstallState, { kind: 'promptable' | 'unavailable' }> }) {
  const { t } = useLocale();
  const [asked, setAsked] = useState(false);
  return (
    <>
      <button className="btn primary" onClick={() => (install.kind === 'promptable' ? void install.install() : setAsked(true))}>
        {t.installApp}
      </button>
      {asked && install.kind === 'unavailable' && (
        <span className="small" role="status">
          {t.installHow}
        </span>
      )}
    </>
  );
}
