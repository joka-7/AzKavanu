import { MIN_PASSPHRASE_LENGTH, type GroupManager, type GroupView } from '@kavanu/core';
import { useState } from 'react';
import { useLocale } from '../context';
import { describeError } from '../errors';
import { Icon } from './Icon';

/**
 * Organizer of a group only they can read: back up the key that opens the members' data under a
 * passphrase, or bring it to this device with that passphrase.
 */
export function SealKeyBackup({ group, groups }: { group: GroupView; groups: GroupManager }) {
  const { t } = useLocale();
  const [passphrase, setPassphrase] = useState('');
  const [repeated, setRepeated] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (group.role !== 'owner' || group.visibility !== 'owner-only') return null;

  const unlocking = group.sealKeyLost === true && group.sealKeyBackedUp === true;

  const submit = async () => {
    if (!unlocking) {
      if (passphrase.trim().length < MIN_PASSPHRASE_LENGTH) return setError(t.passphraseShort(MIN_PASSPHRASE_LENGTH));
      if (passphrase.trim() !== repeated.trim()) return setError(t.passphraseDiffers);
    }
    setBusy(true);
    setError(null);
    try {
      await (unlocking ? groups.unlockSealingKey(group.id, passphrase) : groups.backUpSealingKey(group.id, passphrase));
      setPassphrase('');
      setRepeated('');
    } catch (err) {
      setError(describeError(err, t));
    } finally {
      setBusy(false);
    }
  };

  const form = (
    <form
      className="session-panel"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <p className="muted small">{unlocking ? t.passphraseUnlockHint : t.passphraseHint}</p>
      <label className="field">
        <span>{t.passphrase}</span>
        <input type="password" dir="auto" autoComplete={unlocking ? 'current-password' : 'new-password'} value={passphrase} onChange={(e) => setPassphrase(e.target.value)} />
      </label>
      {!unlocking && (
        <label className="field">
          <span>{t.passphraseRepeat}</span>
          <input type="password" dir="auto" autoComplete="new-password" value={repeated} onChange={(e) => setRepeated(e.target.value)} />
        </label>
      )}
      {error && <p className="error" role="alert">{error}</p>}
      <div className="actions tight">
        <button className="btn primary" disabled={busy || !passphrase.trim()}>
          <Icon name="check" />
          {unlocking ? t.passphraseUnlock : t.passphraseSave}
        </button>
      </div>
    </form>
  );

  if (group.sealKeyLost) {
    return (
      <div>
        <p className="error" role="alert">{unlocking ? t.privateKeyLocked : t.privateKeyLost}</p>
        {form}
      </div>
    );
  }
  return (
    <details className="about">
      <summary>{group.sealKeyBackedUp ? t.passphraseChange : t.passphraseSet}</summary>
      <p className="small">{group.sealKeyBackedUp ? t.privateKeySaved : t.privateKeyOnlyHere}</p>
      {form}
    </details>
  );
}
