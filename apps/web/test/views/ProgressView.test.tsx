// @vitest-environment happy-dom
import type { TrackInput } from '@kavanu/core';
import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ProgressView } from '../../src/views/ProgressView';
import { renderWith, testServices } from '../services';

const daf: TrackInput = { title: 'Daf Yomi', color: '#27408b', schedule: { kind: 'fixedCycle', cycle: 'dafYomi' }, link: { provider: 'builtin' }, reminders: [], archived: false };

describe('ProgressView', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 10, 12, 12));
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it('says there is nothing to show without a track', async () => {
    renderWith(await testServices(), <ProgressView />);
    expect(screen.getByText('No study tracks yet.')).toBeTruthy();
  });

  it('shows a track\'s streak, lists the days it missed, and lets one be marked done from the list', async () => {
    const services = await testServices();
    const track = await services.repo.saveTrack(daf);
    for (const date of ['2026-11-12', '2026-11-11', '2026-11-09']) await services.repo.setDone(track.id, date, true);

    renderWith(services, <ProgressView />);
    expect(screen.getByText('Daf Yomi')).toBeTruthy();
    expect(screen.getByText(/^2-day streak/)).toBeTruthy();
    expect(screen.getByRole('img', { name: 'Daf Yomi: 3 days done, 1 missed, in the last year' })).toBeTruthy();

    await act(async () => void fireEvent.click(screen.getByRole('button', { name: 'Mark Daf Yomi as done (2026-11-10)' })));

    expect(screen.getByText(/^4-day streak/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Mark Daf Yomi as done (2026-11-10)' })).toBeNull();
  });

  it('offers no catch-up days for a track with nothing done yet', async () => {
    const services = await testServices();
    await services.repo.saveTrack(daf);

    renderWith(services, <ProgressView />);

    expect(screen.getByText('Nothing missed in the last two weeks.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Mark Daf Yomi as done/ })).toBeNull();
  });
});
