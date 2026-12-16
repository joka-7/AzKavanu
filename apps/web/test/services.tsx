import { MemoryStore, Repository } from '@kavanu/core';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import type { ReactElement } from 'react';
import { ConfirmProvider } from '../src/confirm';
import { ServicesContext } from '../src/context';
import type { Notifier } from '../src/platform/notifications';
import { SyncController, type Services } from '../src/services';

/** A notifier that schedules nothing: screens only read its permission. */
const quietNotifier: Notifier = {
  background: false,
  windowDays: 2,
  permission: async () => 'default',
  requestPermission: async () => 'default',
  reconcile: async () => {},
};

/** Real repository and sync controller over memory, with Google sign-in not configured. */
export async function testServices(overrides: Partial<Services> = {}): Promise<Services> {
  const store = new MemoryStore();
  const repo = new Repository(store, 'test_device');
  await repo.load();
  return { repo, sync: new SyncController(repo, store, null), notifier: quietNotifier, persistent: true, replanReminders: () => {}, ...overrides };
}

export function renderWith(services: Services, ui: ReactElement) {
  return render(<ServicesContext.Provider value={services}><ConfirmProvider>{ui}</ConfirmProvider></ServicesContext.Provider>);
}

/** Answers the in-app confirmation dialog: its action button when `accept`, otherwise Cancel. */
export async function answerConfirm(accept: boolean) {
  const dialog = await screen.findByRole('alertdialog');
  const buttons = within(dialog).getAllByRole('button');
  const cancel = within(dialog).getByRole('button', { name: 'Cancel' });
  const action = buttons.find((b) => b !== cancel);
  if (!action) throw new Error('The confirmation dialog has no action button');
  await act(async () => void fireEvent.click(accept ? action : cancel));
}
