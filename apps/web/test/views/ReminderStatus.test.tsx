// @vitest-environment happy-dom
import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Notifier } from '../../src/platform/notifications';
import { ReminderStatus } from '../../src/views/ReminderStatus';
import { renderWith, testServices } from '../services';

const notifier = (over: Partial<Notifier> = {}): Notifier => ({
  background: true,
  windowDays: 90,
  permission: async () => 'granted',
  requestPermission: async () => 'granted',
  reconcile: async () => {},
  exactTiming: async () => true,
  allowExactTiming: async () => true,
  sendTest: async () => {},
  ...over,
});

async function show(over: Partial<Notifier> = {}, reminders: { id: string; time: string; onlyIfNotDone: boolean }[] = []) {
  const services = await testServices({ notifier: notifier(over) });
  await services.repo.saveTrack({ title: 'Daf Yomi', color: '#27408b', schedule: { kind: 'fixedCycle', cycle: 'dafYomi' }, link: { provider: 'builtin' }, reminders, archived: false });
  await act(async () => void renderWith(services, <ReminderStatus />));
}

describe('ReminderStatus', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 10, 12, 12) });
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it.each([
    { name: 'the next one', reminders: [{ id: 'r', time: '20:00', onlyIfNotDone: true }], says: /^Next reminder: Daf Yomi, .*12 November.*20:00/ },
    { name: 'that there is none', reminders: [], says: /^No reminder is due in the next 14 days/ },
  ])('says $name', async ({ reminders, says }) => {
    await show({}, reminders);
    expect(screen.getByText(says)).toBeTruthy();
  });

  it('says when Android holds back the exact time, until the person allows it', async () => {
    await show({ exactTiming: async () => false });
    await act(async () => void fireEvent.click(screen.getByRole('button', { name: 'Allow the exact time' })));
    expect(screen.queryByText(/does not let Az Kavanu remind at the exact time/)).toBeNull();
  });

  it('sends a trial and says what to look for', async () => {
    const sendTest = vi.fn(async () => {});
    await show({ sendTest });
    await act(async () => void fireEvent.click(screen.getByRole('button', { name: 'Send a trial reminder' })));
    expect(sendTest).toHaveBeenCalledOnce();
    expect(screen.getByRole('status').textContent).toContain('Close the app');
  });

  it('offers no trial while notifications are blocked', async () => {
    await show({ permission: async () => 'denied' });
    expect(screen.queryByRole('button', { name: 'Send a trial reminder' })).toBeNull();
  });
});
