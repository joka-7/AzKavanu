import { useState } from 'react';
import { backupAskedAt, postponeBackup, saveBackupFile } from './backupFile';
import { useLocale, useRepo, useServices, useSyncStatus } from './context';

/** Below this there is little to lose, and a new user has enough to read. */
const WORTH_KEEPING_DAYS = 10;
const ASK_AGAIN_MS = 30 * 24 * 60 * 60_000;

/** For someone whose study is on this device alone: offers to connect Drive or save a file, once a month. */
export function BackupNotice() {
  const { t } = useLocale();
  const repo = useRepo();
  const { sync } = useServices();
  const status = useSyncStatus();
  const [now] = useState(() => Date.now());
  const [askedAt, setAskedAt] = useState(backupAskedAt);
  const onlyHere = status.state === 'disconnected' || status.state === 'unconfigured';
  if (!onlyHere || now - askedAt < ASK_AGAIN_MS) return null;
  const doneDays = repo.tracks().reduce((sum, track) => sum + repo.doneDates(track.id).length, 0);
  if (doneDays < WORTH_KEEPING_DAYS) return null;

  const answered = (act: () => void) => () => {
    act();
    setAskedAt(Date.now());
  };
  return (
    <aside className="done-note install-note" aria-label={t.backupTitle}>
      <p>
        <strong>{t.backupTitle}</strong> <span className="small">{t.backupText(doneDays)}</span>
      </p>
      <div className="actions tight">
        {status.state === 'disconnected' && (
          <button className="btn primary" onClick={() => void sync.connect()}>
            {t.driveConnect}
          </button>
        )}
        <button className="btn" onClick={answered(() => saveBackupFile(repo))}>
          {t.backupSave}
        </button>
        <button className="btn" onClick={answered(postponeBackup)}>
          {t.notNow}
        </button>
      </div>
    </aside>
  );
}
