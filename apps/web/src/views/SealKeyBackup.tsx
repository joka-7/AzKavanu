import type { GroupManager, GroupView } from '@kavanu/core';
import { useLocale } from '../context';
import { PassphraseForm } from './PassphraseForm';

/**
 * Organizer of a group only they can read: back up the key that opens the members' data under a
 * passphrase, or bring it to this device with that passphrase.
 */
export function SealKeyBackup({ group, groups }: { group: GroupView; groups: GroupManager }) {
  const { t } = useLocale();
  if (group.role !== 'owner' || group.visibility !== 'owner-only') return null;

  const unlocking = group.sealKeyLost === true && group.sealKeyBackedUp === true;
  const form = (
    <PassphraseForm
      mode={unlocking ? 'enter' : 'choose'}
      hint={unlocking ? t.passphraseUnlockHint : t.passphraseHint}
      submitLabel={unlocking ? t.passphraseUnlock : t.passphraseSave}
      onSubmit={(passphrase) => (unlocking ? groups.unlockSealingKey(group.id, passphrase) : groups.backUpSealingKey(group.id, passphrase))}
    />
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
