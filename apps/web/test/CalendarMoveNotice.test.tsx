// @vitest-environment happy-dom
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CalendarMoveNotice } from '../src/CalendarMoveNotice';
import type { Services } from '../src/services';
import { quietNotifier, renderWith, testServices } from './services';

const TITLE = 'Reminders move to your calendar.';
const REMINDER = { id: 'r', time: '20:00', onlyIfNotDone: true };

async function show({ reminders = [REMINDER], ...overrides }: Partial<Services> & { reminders?: (typeof REMINDER)[] } = {}) {
  const services = await testServices(overrides);
  const track = await services.repo.saveTrack({ title: 'Daf', color: '#27408b', schedule: { kind: 'fixedCycle', cycle: 'dafYomi' }, link: { provider: 'none' }, reminders, archived: false });
  const onOpenTracks = vi.fn();
  renderWith(services, <CalendarMoveNotice onOpenTracks={onOpenTracks} onOpenMeetings={() => {}} />);
  return { onOpenTracks, reminders: () => services.repo.track(track.id)?.reminders };
}

describe('CalendarMoveNotice', () => {
  afterEach(() => {
    cleanup();
    localStorage.clear();
  });

  it.each([
    { name: 'someone without reminders', overrides: { reminders: [] } },
    { name: 'someone in the Android app, which goes on reminding', overrides: { notifier: quietNotifier } },
  ])('says nothing to $name', async ({ overrides }) => {
    await show(overrides);

    expect(screen.queryByText(TITLE)).toBeNull();
  });

  it('comes once, leads to the tracks and leaves the saved reminders as they are', async () => {
    const { onOpenTracks, reminders } = await show();
    fireEvent.click(screen.getByRole('button', { name: 'Tracks with a reminder' }));
    expect(onOpenTracks).toHaveBeenCalledOnce();
    expect(reminders()).toEqual([REMINDER]);
    cleanup();

    await show();

    expect(screen.queryByText(TITLE)).toBeNull();
  });
});
