import { addDays, diffDays, type ISODate, type StudyTrack } from '@kavanu/core';
import { useState } from 'react';
import { useLocale, useRepo } from '../context';
import { DateInput } from './DateInput';
import { describeError } from '../errors';

/** Longer than the longest cycle (Daf Yomi, seven and a half years). */
const MAX_RANGE_DAYS = 3000;

/** Whether each day of the track has its own fixed material, so past days can be marked by their dates. */
export function learnsByDate(track: StudyTrack): boolean {
  const s = track.schedule;
  if (s.kind === 'freeform') return false;
  if (s.kind === 'sequential') return s.advance === 'calendar' && s.recurrence.type !== 'flexible';
  if (s.kind === 'talmudReviews') return true;
  return s.recurrence?.type !== 'flexible';
}

/** Marks a run of past days done at once, for what was learned before the track was added here. */
export function LearnedBefore({ track, today }: { track: StudyTrack; today: ISODate }) {
  const repo = useRepo();
  const { t } = useLocale();
  const [from, setFrom] = useState('');
  const [to, setTo] = useState<ISODate>(addDays(today, -1));
  const [marked, setMarked] = useState<readonly ISODate[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const mark = async () => {
    setMarked(null);
    setError(null);
    if (!from || !to || from > to || to > today || diffDays(to, from) >= MAX_RANGE_DAYS) return setError(t.learnedBadRange);
    const dates = Array.from({ length: diffDays(to, from) + 1 }, (_, i) => addDays(from, i)).filter((date) => repo.session(track, date) !== null);
    try {
      setMarked(await repo.markLearned(track.id, dates));
    } catch (err) {
      setError(describeError(err, t));
    }
  };
  const undo = async () => {
    await repo.markLearned(track.id, marked ?? [], false);
    setMarked(null);
  };

  return (
    <details className="about">
      <summary>{t.learnedBefore}</summary>
      <form
        className="session-panel"
        onSubmit={(e) => {
          e.preventDefault();
          void mark();
        }}
      >
        <p className="muted small">{t.learnedBeforeHint}</p>
        <label className="field narrow">
          <span>{t.learnedFrom}</span>
          <DateInput required max={today} value={from} onChange={(e) => setFrom(e.target.value)} />
        </label>
        <label className="field narrow">
          <span>{t.learnedTo}</span>
          <DateInput required max={today} value={to} onChange={(e) => setTo(e.target.value)} />
        </label>
        {error && <p className="error" role="alert">{error}</p>}
        <div className="actions tight">
          <button className="btn primary">{t.learnedMark}</button>
        </div>
        {marked && (
          <p role="status">
            {t.learnedMarked(marked.length)}{' '}
            {marked.length > 0 && (
              <button type="button" className="session-link" onClick={() => void undo()}>
                {t.undo}
              </button>
            )}
          </p>
        )}
      </form>
    </details>
  );
}
