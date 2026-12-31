// @vitest-environment happy-dom
import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { ReminderOrCalendar } from '../../src/views/ReminderOrCalendar';
import type { Notifier } from '../../src/platform/notifications';
import { quietNotifier, renderWith, testServices } from '../services';

async function show(notifier: Notifier | null = quietNotifier) {
  const services = await testServices({ notifier });
  const track = await services.repo.saveTrack({ title: 'Daf Yomi', color: '#27408b', schedule: { kind: 'fixedCycle', cycle: 'dafYomi' }, link: { provider: 'builtin' }, reminders: [], archived: false });
  renderWith(services, <ReminderOrCalendar repo={services.repo} track={track} date="2026-11-12" onClose={() => {}} />);
  return { services, track };
}

describe('ReminderOrCalendar', () => {
  afterEach(cleanup);

  it('says in a line what each of the two choices does', async () => {
    await show();

    expect(screen.getByText(/This app reminds you at a time you choose/)).toBeTruthy();
    expect(screen.getByText(/An event in your calendar, with its own alert/)).toBeTruthy();
  });

  it('opens the calendar panel when the calendar is chosen', async () => {
    await show();

    fireEvent.click(screen.getByRole('button', { name: /Add to calendar/ }));

    expect(screen.getByRole('link', { name: 'Open in Google Calendar' })).toBeTruthy();
  });

  it('opens the calendar at once in a browser, where the app cannot remind', async () => {
    await show(null);

    expect(screen.getByRole('dialog', { name: 'Add to calendar' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Reminder/ })).toBeNull();
  });

  it('saves a reminder for the track when the reminder is chosen', async () => {
    const { services, track } = await show();

    fireEvent.click(screen.getByRole('button', { name: /^Reminder/ }));
    await act(async () => void fireEvent.click(screen.getByRole('button', { name: 'Save' })));

    expect(services.repo.tracks().find((x) => x.id === track.id)?.reminders).toHaveLength(1);
  });
});
