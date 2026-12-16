import type { GroupView } from '@kavanu/core';
import { useGroupManager, useLocale } from '../context';
import { prefs } from '../platform/prefs';
import { parseInvitePhone, parseInvitePhones } from '../platform/share';
import { useState } from 'react';

/** Whether a number a person gave is one the organizer listed; a contact that is not a readable number matches nothing. */
function isExpected(contact: string, expected: ReadonlySet<string>): boolean {
  const phone = parseInvitePhone(contact);
  return phone !== null && expected.has(phone.whatsapp);
}

interface Props {
  group: GroupView;
  busy: boolean;
  run: (fn: () => Promise<void>) => Promise<void>;
  onNotice: (text: string) => void;
}

/** Organizer: the people waiting to be approved into a group or meeting, with the numbers they gave. */
export function PendingMembers({ group, busy, run, onNotice }: Props) {
  const { t } = useLocale();
  const groups = useGroupManager();
  // The organizer's own list of numbers stays on this device, never in the shared file.
  const expectedKey = `kavanu.expected.${group.id}`;
  const [expected, setExpected] = useState(prefs.get(expectedKey) ?? '');
  const expectedWhatsapp = new Set(parseInvitePhones(expected).valid.map((p) => p.whatsapp));
  if (group.pending.length === 0) return null;

  const approve = (memberId: string, name: string) =>
    run(async () => {
      await groups.approveMember(group.id, memberId);
      onNotice(t.approved(name));
    });

  return (
    <div className="invite-panel">
      <h3 className="section-label">{t.pendingTitle}</h3>
      <p className="muted small">{t.pendingNote}</p>
      <label className="field">
        <span>{t.expectedNumbers}</span>
        <textarea
          rows={2}
          dir="ltr"
          value={expected}
          onChange={(e) => {
            setExpected(e.target.value);
            prefs.set(expectedKey, e.target.value);
          }}
        />
      </label>
      <ul className="access-list">
        {group.pending.map((p) => (
          <li key={p.memberId}>
            <span>
              {p.unreadable ? t.privateUnreadable : p.displayName}
              {p.contact && (
                <>
                  <br />
                  <span className="muted small" dir="ltr">{p.contact}</span>
                  {isExpected(p.contact, expectedWhatsapp) && <span className="chip"> {t.onYourList}</span>}
                </>
              )}
            </span>
            <button className="btn primary" disabled={busy} onClick={() => void approve(p.memberId, p.displayName)} aria-label={`${t.approve}: ${p.unreadable ? t.privateUnreadable : p.displayName}`}>
              {t.approve}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
