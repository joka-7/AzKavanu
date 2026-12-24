// @vitest-environment happy-dom
import { addDays } from '@kavanu/core';
import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { BackupNotice } from '../src/BackupNotice';
import { renderWith, testServices } from './services';

async function studied(days: number) {
  const services = await testServices();
  const { id } = await services.repo.saveTrack({ title: 'Daf', color: '#27408b', schedule: { kind: 'fixedCycle', cycle: 'dafYomi' }, link: { provider: 'none' }, reminders: [], archived: false });
  await services.repo.markLearned(id, Array.from({ length: days }, (_, i) => addDays('2026-01-01', i)));
  renderWith(services, <BackupNotice />);
}
const TITLE = 'Your study is only on this device.';

describe('BackupNotice', () => {
  afterEach(() => {
    cleanup();
    localStorage.clear();
  });

  it('says nothing while there is little to lose', async () => {
    await studied(9);

    expect(screen.queryByText(TITLE)).toBeNull();
  });

  it('is put off by Not now, and comes back after a month', async () => {
    await studied(10);
    await act(async () => void fireEvent.click(screen.getByRole('button', { name: 'Not now' })));
    expect(screen.queryByText(TITLE)).toBeNull();
    cleanup();
    localStorage.setItem('azk.backupAskedAt', String(Date.now() - 31 * 24 * 60 * 60_000));

    await studied(10);

    expect(screen.getByText(TITLE)).toBeTruthy();
  });
});
