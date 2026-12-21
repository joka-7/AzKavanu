// @vitest-environment happy-dom
import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { ReminderOrCalendar } from '../../src/views/ReminderOrCalendar';
import { renderWith, testServices } from '../services';

async function show() {
  const services = await testServices();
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

    expect(screen.getByRole('button', { name: 'Open in my calendar app' })).toBeTruthy();
  });

  it('saves a reminder for the track when the reminder is chosen', async () => {
    const { services, track } = await show();

    fireEvent.click(screen.getByRole('button', { name: /^Reminder/ }));
    await act(async () => void fireEvent.click(screen.getByRole('button', { name: 'Save' })));

    expect(services.repo.tracks().find((x) => x.id === track.id)?.reminders).toHaveLength(1);
  });
});
