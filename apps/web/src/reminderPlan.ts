import { planReminders, type DesiredNotification, type GroupView, type Repository } from '@kavanu/core';
import { deviceLocale } from './deviceLanguage';
import { meetingNotifications } from './meetingReminders';

/** Every reminder this device should show in the coming window, of studies and of meetings, the nearest first. */
export function plannedReminders(repo: Repository, groups: readonly GroupView[], now: Date, windowDays: number): DesiredNotification[] {
  return [
    ...planReminders(repo.tracks(), repo.context, now, {
      windowDays,
      locale: deviceLocale(repo),
      quietOnRestDays: repo.setting('quietOnRestDays', false),
    }),
    ...meetingNotifications(repo, groups, now, windowDays),
  ].sort((x, y) => x.fireAt - y.fireAt);
}
