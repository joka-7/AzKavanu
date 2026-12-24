import { toISODate, type Repository } from '@kavanu/core';
import { saveFile } from './download';
import { prefs } from './platform/prefs';

const ASKED_KEY = 'azk.backupAskedAt';

/** Saves everything but the group keys as a file, and counts as having thought of a backup. */
export function saveBackupFile(repo: Repository): void {
  saveFile(JSON.stringify(repo.exportAll(), null, 2), `kavanu-export-${toISODate(new Date())}.json`, 'application/json');
  postponeBackup();
}

export const postponeBackup = (): void => prefs.set(ASKED_KEY, String(Date.now()));
/** When the person last saved a file or put the question off; 0 when never. */
export const backupAskedAt = (): number => Number(prefs.get(ASKED_KEY) ?? 0) || 0;
