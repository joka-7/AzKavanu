import type { GroupManager, GroupView } from '@kavanu/core';
import { useState } from 'react';
import { useConfirm } from '../confirm';
import { useLocale, useRepo } from '../context';
import { describeError } from '../errors';

/**
 * Shown when my entry in a group was made on another device. A member can leave and join the same
 * group again here; an owner only gets the explanation, since leaving would take the group away.
 */
export function KeyMissingNotice({ group, groups }: { group: GroupView; groups: GroupManager }) {
  const { t } = useLocale();
  const repo = useRepo();
  const confirm = useConfirm();
  const [error, setError] = useState<string | null>(null);

  const rejoin = async () => {
    if (!(await confirm(t.confirmRejoin, { confirmLabel: t.groupKeyRejoin }))) return;
    setError(null);
    try {
      const name = group.members.find((m) => m.isMe)?.displayName || repo.setting('displayName', '');
      await groups.rejoinGroup(group.id, name);
    } catch (err) {
      setError(describeError(err, t));
    }
  };

  return (
    <div className="error" role="alert">
      <p>{group.role === 'owner' ? t.groupKeyMissingOwner : t.groupKeyMissing}</p>
      {group.role !== 'owner' && (
        <button className="btn" onClick={() => void rejoin()}>
          {t.groupKeyRejoin}
        </button>
      )}
      {error && <p>{error}</p>}
    </div>
  );
}
