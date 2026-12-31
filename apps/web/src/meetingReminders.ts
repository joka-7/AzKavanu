import { planMeetingReminders, reminderLeadSchema, type DesiredNotification, type GroupView, type ReminderLead, type Repository } from '@kavanu/core';
import { deviceLocale } from './deviceLanguage';
import { intlFor } from './i18n';

const key = (groupId: string) => `meetingReminder:${groupId}`;

/** How long before a meeting this person is reminded, or `null` for not at all. It is their own choice: other members never see it. */
export function meetingLead(repo: Repository, groupId: string): ReminderLead | null {
  // Another device wrote it, through Drive.
  return reminderLeadSchema.nullable().catch(null).parse(repo.setting<unknown>(key(groupId), null));
}

export function setMeetingLead(repo: Repository, groupId: string, lead: ReminderLead | null): Promise<void> {
  return repo.setSetting(key(groupId), lead);
}

/** The reminders due for this person's meetings; not for one they answered "no" to or were taken out of. */
export function meetingNotifications(repo: Repository, groups: readonly GroupView[], now: Date, windowDays: number): DesiredNotification[] {
  const meetings = groups.flatMap((group) => {
    const lead = meetingLead(repo, group.id);
    if (!group.meeting || group.removed || lead === null || group.members.some((m) => m.isMe && m.rsvp === 'no')) return [];
    return [{ id: group.id, name: group.name, meeting: group.meeting, lead }];
  });
  const format = new Intl.DateTimeFormat(intlFor(deviceLocale(repo)), { weekday: 'long', hour: '2-digit', minute: '2-digit' });
  return planMeetingReminders(meetings, now, {
    windowDays,
    describe: (start, { where }) => [format.format(start), where].filter(Boolean).join(' · '),
    quietOnRestDays: repo.setting('quietOnRestDays', false),
    israel: repo.setting('israel', true),
  });
}
