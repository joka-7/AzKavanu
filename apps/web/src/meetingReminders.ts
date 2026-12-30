import { planMeetingReminders, type DesiredNotification, type GroupView, type Repository } from '@kavanu/core';
import { deviceLocale } from './deviceLanguage';
import { intlFor } from './i18n';
import { REMINDER_LEADS } from './reminderLead';

/** How long before a meeting this app can remind, in minutes; the last is a day. */
export const MEETING_LEADS: readonly number[] = [...REMINDER_LEADS, 24 * 60];

const key = (groupId: string) => `meetingReminder:${groupId}`;

/** How many minutes before a meeting this person is reminded, or `null` for not at all. It is their own choice: other members never see it. */
export function meetingLead(repo: Repository, groupId: string): number | null {
  const saved = repo.setting<unknown>(key(groupId), null);
  return typeof saved === 'number' && MEETING_LEADS.includes(saved) ? saved : null;
}

export function setMeetingLead(repo: Repository, groupId: string, minutes: number | null): Promise<void> {
  return repo.setSetting(key(groupId), minutes);
}

/** The reminders due for this person's meetings; not for one they answered "no" to or were taken out of. */
export function meetingNotifications(repo: Repository, groups: readonly GroupView[], now: Date, windowDays: number): DesiredNotification[] {
  const meetings = groups.flatMap((group) => {
    const minutesBefore = meetingLead(repo, group.id);
    if (!group.meeting || group.removed || minutesBefore === null || group.members.some((m) => m.isMe && m.rsvp === 'no')) return [];
    return [{ id: group.id, name: group.name, meeting: group.meeting, minutesBefore }];
  });
  const format = new Intl.DateTimeFormat(intlFor(deviceLocale(repo)), { weekday: 'long', hour: '2-digit', minute: '2-digit' });
  return planMeetingReminders(meetings, now, {
    windowDays,
    describe: (start, { where }) => [format.format(start), where].filter(Boolean).join(' · '),
    quietOnRestDays: repo.setting('quietOnRestDays', false),
    israel: repo.setting('israel', true),
  });
}
