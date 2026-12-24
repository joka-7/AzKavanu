// @vitest-environment happy-dom
import type { DesiredNotification } from '@kavanu/core';
import { beforeEach, describe, expect, it, vi } from 'vitest';

// The plugin is the phone's own scheduler and exists only on a device: this stands in for it.
const phone = vi.hoisted(() => ({ pending: new Map<number, { id: number; title: string }>(), scheduled: 0, cancelled: 0, display: 'granted' }));
vi.mock('@capacitor/local-notifications', () => ({
  LocalNotifications: {
    addListener: async () => {},
    checkPermissions: async () => ({ display: phone.display }),
    getPending: async () => ({ notifications: [...phone.pending.values()] }),
    cancel: async ({ notifications }: { notifications: { id: number }[] }) => {
      for (const n of notifications) phone.pending.delete(n.id);
      phone.cancelled += notifications.length;
    },
    schedule: async ({ notifications }: { notifications: { id: number; title: string }[] }) => {
      for (const n of notifications) phone.pending.set(n.id, n);
      phone.scheduled += notifications.length;
    },
  },
}));
const { NativeNotifier } = await import('../../src/platform/notifications');

const reminder = (n: number, body = 'Temurah 4'): DesiredNotification => ({ id: `t|${n}|r`, fireAt: Date.now() + n * 1000, title: `Daf ${n}`, body, url: null, trackId: 't', date: '2026-12-24' });

describe('NativeNotifier.reconcile', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 24) });
    phone.pending.clear();
    Object.assign(phone, { scheduled: 0, cancelled: 0, display: 'granted' });
  });

  it('sets again only what changed', async () => {
    const notifier = new NativeNotifier();
    await notifier.reconcile([reminder(1), reminder(2), reminder(3)]);
    Object.assign(phone, { scheduled: 0, cancelled: 0 });

    await notifier.reconcile([reminder(1), reminder(2, 'Temurah 5'), reminder(4)]);

    expect([...phone.pending.values()].map((n) => n.title).sort()).toEqual(['Daf 1', 'Daf 2', 'Daf 4']);
    expect(phone).toMatchObject({ scheduled: 2, cancelled: 2 });
  });

  it('keeps the nearest within what Android allows an app', async () => {
    await new NativeNotifier().reconcile(Array.from({ length: 600 }, (_, i) => reminder(i + 1)));

    expect(phone.pending.size).toBe(400);
    expect([...phone.pending.values()].some((n) => n.title === 'Daf 1')).toBe(true);
  });

  it('clears everything when notifications are turned off', async () => {
    const notifier = new NativeNotifier();
    await notifier.reconcile([reminder(1)]);
    phone.display = 'denied';

    await notifier.reconcile([reminder(1)]);

    expect(phone.pending.size).toBe(0);
  });
});
