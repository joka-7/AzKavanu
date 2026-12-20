import { z } from 'zod';
import { addDays, type ISODate } from './dates';
import { safe } from './links';
import type { StudyTrack } from './model';
import { ImportError, MAX_LINK_LENGTH, type Repository } from './repository';
import { occurrence } from './schedule';

export const PATH_EXPORT_FORMAT = 'stepbylearn-path';
const MAX_STEPS = 200;
/** Far more than any plan needs; a path that does not fit is a mistake in the file or the weekdays. */
const MAX_SPAN_DAYS = 3660;

const stepLink = z
  .string()
  .refine((url) => {
    // The stored form is percent-encoded and can outgrow the input; it must still fit a day's link.
    const clean = safe(url);
    return clean !== null && clean.length <= MAX_LINK_LENGTH;
  });

/** A learning path as StepByLearn exports it. The file is untrusted input, like a Drive document. */
export const pathExportSchema = z.object({
  format: z.literal(PATH_EXPORT_FORMAT),
  version: z.literal(1),
  path: z.object({
    id: z.string().regex(/^[A-Za-z0-9_-]{1,100}$/),
    title: z.string().trim().min(1),
    steps: z
      .array(z.object({ title: z.string().trim().min(1), duration: z.string().max(100).optional(), url: stepLink.optional() }))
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

export interface PathImportOptions {
  startDate: ISODate;
  /** Days of the week (0 = Sunday) to study on; empty means every day. */
  daysOfWeek: readonly number[];
  color: string;
}

function minutesOf(duration: string | undefined): number | undefined {
  const m = /^\s*(\d{1,4})\s*min/i.exec(duration ?? '');
  const minutes = m?.[1] ? Number(m[1]) : NaN;
  return minutes >= 1 && minutes <= 600 ? minutes : undefined;
}

/** The dates of the first `count` sessions of a schedule, in order. */
function sessionDates(track: Pick<StudyTrack, 'schedule'>, count: number): ISODate[] {
  if (track.schedule.kind !== 'sequential') throw new Error('A path is imported as a sequential track');
  const dates: ISODate[] = [];
  for (let i = 0; dates.length < count; i++) {
    if (i > MAX_SPAN_DAYS) throw new ImportError('The steps do not fit in the chosen days');
    const date = addDays(track.schedule.startDate, i);
    if (occurrence(track.schedule, date)) dates.push(date);
  }
  return dates;
}

/**
 * Turns a path into a track with one session per step, each carrying that step's link. A path that
 * was imported before keeps its colour, reminders, schedule and progress; only the steps change.
 */
export async function importPath(repo: Repository, file: PathExport, options: PathImportOptions): Promise<StudyTrack> {
  const { path } = file;
  const id = pathTrackId(path.id);
  const existing = repo.track(id);
  const days = [...new Set(options.daysOfWeek)].sort((a, b) => a - b);
  if (days.some((d) => !Number.isInteger(d) || d < 0 || d > 6)) throw new ImportError('A weekday must be 0 to 6');

  const kept = existing?.schedule.kind === 'sequential' ? existing.schedule : null;
  const schedule = {
    kind: 'sequential' as const,
    startDate: kept?.startDate ?? options.startDate,
    curriculum: 'custom' as const,
    unitLabel: 'Step',
    startUnit: 1,
    unitsPerSession: 1,
    totalUnits: path.steps.length,
    recurrence: kept?.recurrence ?? (days.length === 0 || days.length === 7 ? ({ type: 'daily' } as const) : ({ type: 'weekly', daysOfWeek: days } as const)),
    advance: 'calendar' as const,
  };
  // Dates are computed before anything is written, so a path that does not fit changes nothing.
  const dates = sessionDates({ schedule }, Math.max(path.steps.length, kept?.totalUnits ?? 0));
  const sessionMinutes = minutesOf(path.steps[0]?.duration);

  const track = await repo.saveTrack({
    ...(existing ?? { color: options.color, reminders: [], archived: false }),
    id,
    title: path.title.slice(0, 120),
    schedule,
    link: { provider: 'none' },
    ...(sessionMinutes !== undefined ? { sessionMinutes } : {}),
  });
  for (const [i, date] of dates.entries()) await repo.setSessionLink(id, date, path.steps[i]?.url ?? null);
  return track;
}
