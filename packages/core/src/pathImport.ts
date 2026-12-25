import { z } from 'zod';
import type { ISODate } from './dates';
import { safe } from './links';
import type { StudyTrack, TrackStep } from './model';
import { withoutUnsafeCharacters } from './safeText';
import { ImportError, MAX_LINK_LENGTH, type Repository } from './repository';

export const PATH_EXPORT_FORMAT = 'stepbylearn-path';
const MAX_STEPS = 200;
const MAX_TITLE_LENGTH = 120;

/** Titles are cleaned, not refused: StepByLearn's come from an AI or a paste, and a stray tab should not fail the file. */
const title = z.string().transform(withoutUnsafeCharacters).pipe(z.string().trim().min(1));

const stepLink = z.string().refine((url) => {
  // The stored form is percent-encoded and can outgrow the input; it must still fit the track's link limit.
  const clean = safe(url);
  return clean !== null && clean.length <= MAX_LINK_LENGTH;
});

/** A learning path as StepByLearn exports it. The file is untrusted input, like a Drive document. */
export const pathExportSchema = z.object({
  format: z.literal(PATH_EXPORT_FORMAT),
  version: z.literal(1),
  path: z.object({
    id: z.string().regex(/^[A-Za-z0-9_-]{1,100}$/),
    title,
    steps: z
      .array(z.object({ title: title.pipe(z.string().max(200)), duration: z.string().max(100).optional(), url: stepLink.optional() }))
      .min(1)
      .max(MAX_STEPS),
  }),
});
export type PathExport = z.infer<typeof pathExportSchema>;

export function parsePathExport(raw: unknown): PathExport {
  const parsed = pathExportSchema.safeParse(raw);
  if (!parsed.success) throw new ImportError('Not a StepByLearn path export', { cause: parsed.error });
  return parsed.data;
}

/** The same path always lands on the same track, so importing it again updates instead of duplicating. */
export const pathTrackId = (pathId: string): string => `sbl_${pathId}`;

/** The track an earlier import of this path made, when its schedule can be kept as it is. */
export function updatablePathTrack(repo: Repository, pathId: string): StudyTrack | undefined {
  const track = repo.track(pathTrackId(pathId));
  return track?.schedule.kind === 'sequential' ? track : undefined;
}

/** What importing the file again would change in the track it updates. */
export interface PathChanges {
  /** The track's title now, which the file's title replaces. */
  readonly currentTitle: string;
  readonly added: number;
  readonly removed: number;
  /** Steps in the same place whose title or link differs. */
  readonly changed: number;
}

export function pathChanges(track: StudyTrack, file: PathExport): PathChanges {
  const before = track.steps ?? [];
  const after = stepsOf(file);
  const changed = after.filter((step, i) => {
    const old = before[i];
    return old !== undefined && (old.title !== step.title || old.url !== step.url);
  }).length;
  return {
    currentTitle: track.title,
    added: Math.max(after.length - before.length, 0),
    removed: Math.max(before.length - after.length, 0),
    changed,
  };
}

export interface PathImportOptions {
  startDate: ISODate;
  /** Days of the week (0 = Sunday) to study on; empty means every day. */
  daysOfWeek: readonly number[];
  color: string;
}

function stepsOf(file: PathExport): TrackStep[] {
  return file.path.steps.map((s) => {
    const url = s.url === undefined ? null : safe(s.url);
    return { title: s.title, ...(url ? { url } : {}) };
  });
}

function minutesOf(duration: string | undefined): number | undefined {
  const m = /^\s*(\d{1,4})\s*min/i.exec(duration ?? '');
  const minutes = m?.[1] ? Number(m[1]) : NaN;
  return minutes >= 1 && minutes <= 600 ? minutes : undefined;
}

/** Cut to `max` UTF-16 units without leaving half of a surrogate pair, which stores as a replacement character. */
export function truncate(text: string, max: number): string {
  const cut = text.slice(0, max);
  const last = cut.charCodeAt(cut.length - 1);
  return text.length > max && last >= 0xd800 && last <= 0xdbff ? cut.slice(0, -1) : cut;
}

function scheduleFor(path: PathExport['path'], options: PathImportOptions, kept: StudyTrack | undefined): StudyTrack['schedule'] {
  if (kept?.schedule.kind === 'sequential') return { ...kept.schedule, totalUnits: path.steps.length };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(options.startDate)) throw new ImportError('The start date is not a date');
  const days = [...new Set(options.daysOfWeek)].sort((a, b) => a - b);
  if (days.some((d) => !Number.isInteger(d) || d < 0 || d > 6)) throw new ImportError('A weekday must be 0 to 6');
  return {
    kind: 'sequential',
    startDate: options.startDate,
    curriculum: 'custom',
    unitLabel: '',
    startUnit: 1,
    unitsPerSession: 1,
    totalUnits: path.steps.length,
    recurrence: days.length === 0 || days.length === 7 ? { type: 'daily' } : { type: 'weekly', daysOfWeek: days },
    advance: 'calendar',
  };
}

/**
 * Turns a path into a track with one session per step, named and linked after the step. A path
 * imported before keeps its schedule, colour, reminders, link settings and progress; only its steps change.
 */
export async function importPath(repo: Repository, file: PathExport, options: PathImportOptions): Promise<StudyTrack> {
  const { path } = file;
  const id = pathTrackId(path.id);
  const existing = repo.track(id);
  const schedule = scheduleFor(path, options, updatablePathTrack(repo, path.id));
  const sessionMinutes = minutesOf(path.steps[0]?.duration);

  // One write, so a failure leaves the track as it was.
  return repo.saveTrack({
    ...(existing ?? { color: options.color, reminders: [], archived: false, link: { provider: 'none' as const } }),
    id,
    title: truncate(path.title, MAX_TITLE_LENGTH),
    schedule,
    steps: stepsOf(file),
    ...(sessionMinutes !== undefined ? { sessionMinutes } : {}),
  });
}
