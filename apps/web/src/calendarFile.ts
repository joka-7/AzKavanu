import {
  buildIcs,
  eventsIcs,
  planReminders,
  toISODate,
  type EventSpec,
  type Repository,
  type StudyTrack,
} from '@kavanu/core';
import { openFile, saveFile } from './download';

function save(text: string, name: string): void {
  // A phone can hand the file straight to its calendar app; a computer can only keep it, so it is downloaded.
  if (window.matchMedia('(pointer: coarse)').matches) openFile(text, 'text/calendar;charset=utf-8');
  else saveFile(text, name, 'text/calendar;charset=utf-8');
}

/** Some browsers discard a file name made only of non-Latin letters, so keep the name ASCII. */
function fileName(title: string): string {
  const slug = title.replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '').toLowerCase();
  return `az-kavanu${slug ? `-${slug}` : ''}.ics`;
}

/** Download the track's upcoming reminders as a calendar file (works with the app closed). */
export function downloadCalendarFile(repo: Repository, track: StudyTrack, locale: string, appName: string): void {
  const plan = planReminders([track], repo.context, new Date(), { windowDays: 60, locale });
  save(buildIcs(plan, `${appName}: ${track.title}`), fileName(track.title || 'reminders'));
}

/** One calendar file with these events: one per time of day chosen. */
export function downloadEvents(specs: readonly EventSpec[]): void {
  const first = specs[0];
  if (!first) return;
  save(eventsIcs(specs), fileName(first.title));
}

export const todayISO = (): string => toISODate(new Date());
