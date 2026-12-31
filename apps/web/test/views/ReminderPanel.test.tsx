// @vitest-environment happy-dom
import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { NotifPermission, Notifier } from '../../src/platform/notifications';
import { ReminderPanel } from '../../src/views/ReminderPanel';
import { renderWith, testServices } from '../services';

/** Saves a reminder with notifications at `before`, where asking the person ends in `answer`. */
async function saveReminder(before: NotifPermission, answer: NotifPermission) {
  const calls = { asked: 0, replanned: 0 };
  const notifier: Notifier = {
    background: false,
    windowDays: 2,
    permission: async () => before,
    requestPermission: async () => {
      calls.asked++;
      return answer;
    },
    reconcile: async () => {}, exactTiming: async () => true, allowExactTiming: async () => true, sendTest: async () => {},
  };
  const services = await testServices({ notifier, replanReminders: () => { calls.replanned++; } });
  const track = await services.repo.saveTrack({ title: 'Daf Yomi', color: '#27408b', schedule: { kind: 'fixedCycle', cycle: 'dafYomi' }, link: { provider: 'builtin' }, reminders: [], archived: false });
  renderWith(services, <ReminderPanel repo={services.repo} track={track} onClose={() => {}} />);
  await act(async () => void fireEvent.click(screen.getByRole('button', { name: 'Save' })));
  return { calls, saved: services.repo.track(track.id)?.reminders.length };
}

describe('ReminderPanel', () => {
  afterEach(cleanup);

  it.each([
    { name: 'already allowed', before: 'granted', answer: 'granted', asked: 0, arrives: true },
    { name: 'allowed when asked', before: 'default', answer: 'granted', asked: 1, arrives: true },
    { name: 'refused when asked', before: 'default', answer: 'denied', asked: 1, arrives: false },
    { name: 'blocked earlier', before: 'denied', answer: 'denied', asked: 0, arrives: false },
    { name: 'not supported', before: 'unsupported', answer: 'unsupported', asked: 0, arrives: false },
  ] as const)('keeps the reminder and says whether it will arrive: notifications $name', async ({ before, answer, asked, arrives }) => {
    const { calls, saved } = await saveReminder(before, answer);

    expect(saved).toBe(1);
    expect(calls.asked).toBe(asked);
    expect(screen.queryByText(/^Reminder set for/) !== null).toBe(arrives);
    expect(screen.queryByText(/will not arrive/) !== null).toBe(!arrives);
    expect(calls.replanned).toBe(1);
  });

  it('sets a reminder a while before a study that has a time', async () => {
    const services = await testServices();
    const track = await services.repo.saveTrack({ title: 'Daf Yomi', color: '#27408b', schedule: { kind: 'fixedCycle', cycle: 'dafYomi' }, link: { provider: 'builtin' }, reminders: [], archived: false, time: { start: '20:00' } });
    renderWith(services, <ReminderPanel repo={services.repo} track={track} onClose={() => {}} />);

    fireEvent.click(screen.getByRole('button', { name: '15 minutes before' }));
    await act(async () => void fireEvent.click(screen.getByRole('button', { name: 'Save' })));

    expect(services.repo.track(track.id)?.reminders.map((r) => r.time)).toEqual(['19:45']);
  });
});
