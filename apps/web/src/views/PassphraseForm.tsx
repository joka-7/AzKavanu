import { MIN_PASSPHRASE_LENGTH } from '@kavanu/core';
import { useState } from 'react';
import { useLocale } from '../context';
import { describeError } from '../errors';
import { Icon } from './Icon';

interface Props {
  /** `choose` asks for a new passphrase twice; `enter` for one chosen before. */
  mode: 'choose' | 'enter';
  hint: string;
  submitLabel: string;
  onSubmit: (passphrase: string) => Promise<void>;
}

/** Asks for the passphrase that protects a group key, and shows why it was refused. */
export function PassphraseForm({ mode, hint, submitLabel, onSubmit }: Props) {
  const { t } = useLocale();
  const [passphrase, setPassphrase] = useState('');
  const [repeated, setRepeated] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    if (mode === 'choose') {
      if (passphrase.trim().length < MIN_PASSPHRASE_LENGTH) return setError(t.passphraseShort(MIN_PASSPHRASE_LENGTH));
      if (passphrase.trim() !== repeated.trim()) return setError(t.passphraseDiffers);
    }
    setBusy(true);
    setError(null);
    try {
      await onSubmit(passphrase);
      setPassphrase('');
      setRepeated('');
    } catch (err) {
      setError(describeError(err, t));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form
      className="session-panel"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <p className="muted small">{hint}</p>
      <label className="field">
        <span>{t.passphrase}</span>
        <input type="password" dir="auto" autoComplete={mode === 'enter' ? 'current-password' : 'new-password'} value={passphrase} onChange={(e) => setPassphrase(e.target.value)} />
      </label>
      {mode === 'choose' && (
        <label className="field">
          <span>{t.passphraseRepeat}</span>
          <input type="password" dir="auto" autoComplete="new-password" value={repeated} onChange={(e) => setRepeated(e.target.value)} />
        </label>
      )}
      {error && <p className="error" role="alert">{error}</p>}
      <div className="actions tight">
        <button className="btn primary" disabled={busy || !passphrase.trim()}>
          <Icon name="check" />
          {submitLabel}
        </button>
      </div>
    </form>
  );
}
