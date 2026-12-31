// @vitest-environment happy-dom
import type { DesiredNotification } from '@kavanu/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// The plugin is the phone's own scheduler and exists only on a device: this stands in for it.
const phone = vi.hoisted(() => ({ pending: new Map<number, { id: number; title: string }>(), scheduled: 0, cancelled: 0, display: 'granted', exact: 'granted', asExact: true }));
vi.mock('@capacitor/local-notifications', () => ({
  LocalNotifications: {
    addListener: async () => {},
    checkExactNotificationSetting: async () => ({ exact_alarm: phone.exact }),
    checkPermissions: async () => ({ display: phone.display }),
    getPending: async () => ({ notifications: [...phone.pending.values()] }),
    cancel: async ({ notifications }: { notifications: { id: number }[] }) => {
      for (const n of notifications) phone.pending.delete(n.id);
      phone.cancelled += notifications.length;
    },
    schedule: async ({ notifications }: { notifications: { id: number; title: string; isExactNotification?: boolean }[] }) => {
      for (const n of notifications) phone.pending.set(n.id, n);
      phone.scheduled += notifications.length;
      phone.asExact = notifications.every((n) => n.isExactNotification === true);
    },
  },
}));
const { NativeNotifier, TEST_DELAY_MS, WebNotifier } = await import('../../src/platform/notifications');

const reminder = (n: number, body = 'Temurah 4'): DesiredNotification => ({ id: `t|${n}|r`, fireAt: Date.now() + n * 1000, title: `Daf ${n}`, body, url: null });

describe('NativeNotifier.reconcile', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 24) });
    phone.pending.clear();
    Object.assign(phone, { scheduled: 0, cancelled: 0, display: 'granted', exact: 'granted' });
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

  it('sets everything again when the app starts, since a listed reminder may have lost its alarm', async () => {
    await new NativeNotifier().reconcile([reminder(1), reminder(2)]);
    phone.scheduled = 0;

    await new NativeNotifier().reconcile([reminder(1), reminder(2)]);

    expect(phone.scheduled).toBe(2);
  });

  it('without the exact-time permission asks for no exact alarm, and sets all again once it is given', async () => {
    const notifier = new NativeNotifier();
    phone.exact = 'denied';
    await notifier.reconcile([reminder(1), reminder(2)]);
    expect(phone).toMatchObject({ scheduled: 2, asExact: false });

    phone.exact = 'granted';
    await notifier.reconcile([reminder(1), reminder(2)]);
    expect(phone).toMatchObject({ scheduled: 4, asExact: true });
  });

  it('leaves a trial reminder alone', async () => {
    const notifier = new NativeNotifier();
    await notifier.sendTest({ title: 'Trial', body: '' });
    await notifier.reconcile([reminder(1)]);
    expect([...phone.pending.values()].map((n) => n.title).sort()).toEqual(['Daf 1', 'Trial']);
  });
});

describe('WebNotifier', () => {
  const shown: string[] = [];
  beforeEach(() => {
    vi.useFakeTimers({ now: new Date(2026, 11, 24) });
    shown.length = 0;
    vi.stubGlobal('Notification', Object.assign(function (title: string) { shown.push(title); }, { permission: 'granted' }));
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('shows a reminder whose time came while the browser held its timer back, once', async () => {
    const notifier = new WebNotifier();
    await notifier.reconcile([reminder(60)]);
    vi.setSystemTime(Date.now() + 90_000); // the clock moves, the timer does not run

    await notifier.reconcile([]);
    await vi.advanceTimersByTimeAsync(120_000);

    expect(shown).toEqual(['Daf 60']);
  });

  it('does not show again one that was already shown', async () => {
    const notifier = new WebNotifier();
    await notifier.reconcile([reminder(60)]);
    await vi.advanceTimersByTimeAsync(61_000);

    await notifier.reconcile([]);

    expect(shown).toEqual(['Daf 60']);
  });

  it('shows a trial after a minute', async () => {
    await new WebNotifier().sendTest({ title: 'Trial', body: '' });
    await vi.advanceTimersByTimeAsync(TEST_DELAY_MS - 1);
    expect(shown).toEqual([]);
    await vi.advanceTimersByTimeAsync(1);
    expect(shown).toEqual(['Trial']);
  });
});
