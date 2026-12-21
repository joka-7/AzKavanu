import { useState } from 'react';
import { useLocale } from '../context';
import type { Strings } from '../i18n';
import { composeNote, whatsappGroupLink, withoutWhatsappGroupLink } from '../platform/share';

interface NoteWithChatProps {
  /** The stored note: it may already hold a WhatsApp group link. Read once, when the field opens. */
  readonly initial: string;
  readonly noteLabel: string;
  readonly max: number;
  readonly onChange: (note: string) => void;
}

/** A field for the group's WhatsApp invite link and one for the note, stored together as the one note. */
export function NoteWithChat({ initial, noteLabel, max, onChange }: NoteWithChatProps) {
  const { t } = useLocale();
  const [chat, setChat] = useState(() => whatsappGroupLink(initial) ?? '');
  const [note, setNote] = useState(() => withoutWhatsappGroupLink(initial));
  const room = max - (chat.trim() ? chat.trim().length + 1 : 0);
  const invalid = chat.trim() !== '' && whatsappGroupLink(chat.trim()) !== chat.trim();

  const update = (nextChat: string, nextNote: string) => {
    setChat(nextChat);
    setNote(nextNote);
    onChange(composeNote(nextChat, nextNote));
  };

  return (
    <>
      <label className="field">
        <span>{t.whatsappLinkLabel}</span>
        <input type="url" dir="ltr" inputMode="url" maxLength={80} placeholder="https://chat.whatsapp.com/…" value={chat} onChange={(e) => update(e.target.value, note.slice(0, Math.max(0, max - (e.target.value.trim() ? e.target.value.trim().length + 1 : 0))))} />
      </label>
      <p className={invalid ? 'error small' : 'muted small'} role={invalid ? 'alert' : undefined}>
        {invalid ? t.whatsappLinkInvalid : t.whatsappLinkHelp}
      </p>
      <label className="field">
        <span>{noteLabel}</span>
        <textarea rows={2} maxLength={Math.max(0, room)} value={note} onChange={(e) => update(chat, e.target.value)} />
      </label>
    </>
  );
}

/** What goes after the invitation link: the WhatsApp join line when the note holds a group link, the call link, then the organizer's invitation note. */
export function invitationExtra(t: Pick<Strings, 'inviteWhatsappLine' | 'inviteCallLine'>, storedNote: string, inviteNote: string, callLink = ''): string {
  const chat = whatsappGroupLink(storedNote);
  return [chat ? t.inviteWhatsappLine(chat) : '', callLink ? t.inviteCallLine(callLink) : '', inviteNote.trim()].filter(Boolean).join('\n\n');
}
