import type { GroupManager, KeyLock } from '@kavanu/core';
import { useEffect, useState } from 'react';
import { useConfirm } from '../confirm';
import { useLocale, useServices } from '../context';
import { PassphraseForm } from './PassphraseForm';

/** Whether the person's signing keys in Drive are locked with a passphrase; `null` until known. */
function useKeyLock(groups: GroupManager): KeyLock | null {
  const { repo } = useServices();
  const [lock, setLock] = useState<KeyLock | null>(null);
  useEffect(() => {
    let current = true;
    const refresh = () => void groups.keyLock().then((next) => current && setLock(next));
    refresh();
    // The keys arrive from Drive as a change to the repository, and this device is unlocked through the groups.
    const unsubscribe = [repo.subscribe(refresh), groups.subscribe(refresh)];
    return () => {
      current = false;
      for (const stop of unsubscribe) stop();
    };
  }, [groups, repo]);
  return lock;
}

/** Set, change or enter the passphrase that encrypts the person's signing keys in their Drive. */
export function SigningKeyLock({ groups }: { groups: GroupManager }) {
  const { t } = useLocale();
  const confirm = useConfirm();
  const lock = useKeyLock(groups);
  if (lock === null) return null;

  const choose = <PassphraseForm mode="choose" hint={t.signingLockHint} submitLabel={t.signingLockSave} onSubmit={(passphrase) => groups.protectKeys(passphrase)} />;

  if (lock === 'locked') {
    return (
      <div>
        <p className="error" role="alert">{t.signingLocked}</p>
        <PassphraseForm mode="enter" hint={t.signingUnlockHint} submitLabel={t.passphraseUnlock} onSubmit={(passphrase) => groups.unlockKeys(passphrase)} />
        <details className="about">
          <summary>{t.signingForgot}</summary>
          <p className="small">{t.signingForgotHint}</p>
          <PassphraseForm
            mode="choose"
            hint={t.signingLockHint}
            submitLabel={t.signingLockSave}
            onSubmit={async (passphrase) => {
              if (await confirm(t.confirmSigningForgot, { confirmLabel: t.signingLockSave })) await groups.protectKeys(passphrase);
            }}
          />
        </details>
      </div>
    );
  }
  return (
    <details className="about">
      <summary>{lock === 'open' ? t.signingLockChange : t.signingLockSet}</summary>
      <p className="small">{lock === 'open' ? t.signingLockOn : t.signingLockOff}</p>
      {choose}
    </details>
  );
}
