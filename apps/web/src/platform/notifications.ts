import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import { z, type DesiredNotification } from '@kavanu/core';

export type NotifPermission = 'granted' | 'denied' | 'default' | 'unsupported';

/** Platform scheduler: makes what the OS has scheduled equal to the planned set. */
export interface Notifier {
  /** True when reminders fire even while the app is closed. */
  readonly background: boolean;
  /** How far ahead the planner should materialise notifications. */
  readonly windowDays: number;
  permission(): Promise<NotifPermission>;
  requestPermission(): Promise<NotifPermission>;
  reconcile(desired: DesiredNotification[]): Promise<void>;
  /** Whether the system lets reminders come at their exact minute; without that Android may hold them back. */
  exactTiming(): Promise<boolean>;
  /** Opens the system's own screen for that, and resolves to what the person chose. */
  allowExactTiming(): Promise<boolean>;
  /** Shows a trial notification after `TEST_DELAY_MS`, by the same way as the real ones. */
  sendTest(content: Pick<DesiredNotification, 'title' | 'body'>): Promise<void>;
}

/** Long enough to close the app and see whether a reminder arrives without it. */
export const TEST_DELAY_MS = 60_000;
/** The trial's own id, so planning the real reminders never cancels it. */
const TEST_ID = 2 ** 31 - 1;

/** Asks the person to allow notifications if they were never asked. Call from a click handler: browsers ignore the question otherwise. */
export async function ensurePermission(notifier: Notifier): Promise<NotifPermission> {
  const current = await notifier.permission();
  return current === 'default' ? notifier.requestPermission() : current;
}

/** The `extra` a scheduled reminder carries; a tap on it opens its link. */
const notificationExtraSchema = z.object({ url: z.string().min(1) });
const MAX_TIMEOUT = 2 ** 31 - 1;

/**
 * Browser scheduler. A browser cannot fire a notification while the app is
 * closed without a push server, so this only covers the time the tab or
 * installed PWA is open: it holds a timer per upcoming notification.
 */
export class WebNotifier implements Notifier {
  readonly background = false;
  readonly windowDays = 2;
  private timers = new Map<string, { timer: number; notification: DesiredNotification }>();

  async permission(): Promise<NotifPermission> {
    return 'Notification' in window ? Notification.permission : 'unsupported';
  }

  async requestPermission(): Promise<NotifPermission> {
    return 'Notification' in window ? Notification.requestPermission() : 'unsupported';
  }

  async reconcile(desired: DesiredNotification[]): Promise<void> {
    const granted = (await this.permission()) === 'granted';
    const now = Date.now();
    const overdue: DesiredNotification[] = [];
    // Cleared after the await: two overlapping calls would otherwise each set timers and leak the first set.
    for (const { timer, notification } of this.timers.values()) {
      clearTimeout(timer);
      // A browser holds timers back in a tab out of sight; one whose time came meanwhile is shown now, not dropped.
      if (notification.fireAt <= now) overdue.push(notification);
    }
    this.timers.clear();
    if (!granted) return;
    for (const n of overdue) void this.show(n);
    for (const n of desired) {
      const delay = n.fireAt - now;
      if (delay <= 0 || delay > MAX_TIMEOUT) continue;
      this.timers.set(n.id, { timer: window.setTimeout(() => void this.show(n), delay), notification: n });
    }
  }

  async exactTiming(): Promise<boolean> {
    return true;
  }

  async allowExactTiming(): Promise<boolean> {
    return true;
  }

  async sendTest({ title, body }: Pick<DesiredNotification, 'title' | 'body'>): Promise<void> {
    window.setTimeout(() => void this.show({ id: 'test', fireAt: Date.now(), title, body, url: null }), TEST_DELAY_MS);
  }

  private async show(n: DesiredNotification): Promise<void> {
    this.timers.delete(n.id);
    const options: NotificationOptions = { body: n.body, tag: n.id, data: { url: n.url }, icon: './icon-192.png' };
    const reg = await navigator.serviceWorker?.getRegistration();
    if (reg) {
      await reg.showNotification(n.title, options);
    } else {
      const notification = new Notification(n.title, options);
      notification.onclick = () => {
        if (n.url) window.open(n.url, '_blank', 'noopener');
      };
    }
  }
}

/** Stable positive 31-bit id for the OS, derived from a string. */
function numericId(id: string): number {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (Math.imul(h, 31) + id.charCodeAt(i)) | 0;
  return Math.abs(h) || 1;
}

/** The OS id of a reminder, from everything it shows and when: one that changes in any way is another reminder. */
const contentId = (n: DesiredNotification): number => numericId([n.id, n.fireAt, n.title, n.body, n.url].join('\n'));

/** Android scheduler: hands notifications to the OS alarm service, so they fire with the app closed. */
export class NativeNotifier implements Notifier {
  readonly background = true;
  /** Long, because planning needs the app: reminders end this many days after it was last opened. */
  readonly windowDays = 90;
  /** Android refuses an app's alarms past 500; the nearest ones matter most. */
  private static readonly MAX_SCHEDULED = 400;
  private queue: Promise<void> = Promise.resolve();
  /** Whether the alarms were last set as exact ones; `null` until this run of the app has set them. */
  private setAsExact: boolean | null = null;

  constructor() {
    void LocalNotifications.addListener('localNotificationActionPerformed', (event) => {
      const extra = notificationExtraSchema.safeParse(event.notification.extra);
      if (extra.success) window.open(extra.data.url, '_system');
    });
  }

  private static map(state: string): NotifPermission {
    return state === 'granted' ? 'granted' : state === 'denied' ? 'denied' : 'default';
  }

  async permission(): Promise<NotifPermission> {
    return NativeNotifier.map((await LocalNotifications.checkPermissions()).display);
  }

  async requestPermission(): Promise<NotifPermission> {
    return NativeNotifier.map((await LocalNotifications.requestPermissions()).display);
  }

  async exactTiming(): Promise<boolean> {
    return (await LocalNotifications.checkExactNotificationSetting()).exact_alarm === 'granted';
  }

  async allowExactTiming(): Promise<boolean> {
    return (await LocalNotifications.changeExactNotificationSetting()).exact_alarm === 'granted';
  }

  async sendTest({ title, body }: Pick<DesiredNotification, 'title' | 'body'>): Promise<void> {
    await LocalNotifications.schedule({
      notifications: [{ id: TEST_ID, title, body, schedule: { at: new Date(Date.now() + TEST_DELAY_MS), allowWhileIdle: true }, isExactNotification: await this.exactTiming() }],
    });
  }

  reconcile(desired: DesiredNotification[]): Promise<void> {
    // Serialise: overlapping cancel/schedule calls would leave duplicates or gaps.
    this.queue = this.queue.then(() => this.apply(desired)).catch((err) => console.warn('Reminder scheduling failed', err));
    return this.queue;
  }

  private async apply(desired: DesiredNotification[]): Promise<void> {
    const pending = await LocalNotifications.getPending();
    const granted = (await this.permission()) === 'granted';
    const wanted = new Map((granted ? desired.slice(0, NativeNotifier.MAX_SCHEDULED) : []).map((n) => [contentId(n), n]));
    const stale = pending.notifications.filter((n) => n.id !== TEST_ID && !wanted.has(n.id));
    if (stale.length) await LocalNotifications.cancel({ notifications: stale.map((n) => ({ id: n.id })) });
    if (!granted) this.setAsExact = null;
    if (wanted.size === 0) return;
    const exact = await this.exactTiming();
    // Hundreds of alarms are too many to set again on every tick of a day, so after the first time only what
    // changed is. The first time everything is: `pending` is the plugin's own list, and keeps reminders whose
    // alarm Android has dropped, as it does with all exact ones when that permission is taken away.
    if (this.setAsExact === exact) for (const n of pending.notifications) wanted.delete(n.id);
    if (wanted.size === 0) return;
    await LocalNotifications.schedule({
      notifications: [...wanted].map(([id, n]) => ({
        id,
        title: n.title,
        body: n.body,
        schedule: { at: new Date(n.fireAt), allowWhileIdle: true },
        // Asking for an exact alarm without the permission opens a system screen and waits for its answer, which
        // never comes while the app is out of sight; every later plan would wait behind it.
        isExactNotification: exact,
        extra: { url: n.url },
      })),
    });
    this.setAsExact = exact;
  }
}

export const isNative = Capacitor.isNativePlatform();

export function createNotifier(): Notifier {
  return isNative ? new NativeNotifier() : new WebNotifier();
}
