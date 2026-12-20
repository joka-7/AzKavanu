import { ImportError, importPath, parsePathExport, pathTrackId, toISODate, type PathExport } from '@kavanu/core';
import { useRef, useState, type ChangeEvent } from 'react';
import { useLocale, useRepo } from '../context';
import { intlFor } from '../i18n';
import { COLORS } from './TracksView';

const WEEK = [0, 1, 2, 3, 4, 5, 6] as const;

/** Adds a learning path exported by StepByLearn to the plan: one session per step, each with its link. */
export function PathImport() {
  const repo = useRepo();
  const { t, locale } = useLocale();
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<PathExport | null>(null);
  const [startDate, setStartDate] = useState(() => toISODate(new Date()));
  const [days, setDays] = useState<readonly number[]>([]);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);

  const choose = async (e: ChangeEvent<HTMLInputElement>) => {
    const chosen = e.currentTarget.files?.[0];
    e.currentTarget.value = ''; // Choosing the same file again must fire another change.
    if (!chosen) return;
    try {
      setFile(parsePathExport(JSON.parse(await chosen.text())));
      setNote(null);
    } catch (err) {
      console.warn('Path import failed', err);
      setFile(null);
      setNote({ ok: false, text: t.pathImportFailed });
    }
  };

  const add = async () => {
    if (!file) return;
    try {
      const track = await importPath(repo, file, { startDate, daysOfWeek: days, color: COLORS[repo.tracks().length % COLORS.length] ?? '#3f4eb5' });
      setNote({ ok: true, text: t.pathImportDone(track.title) });
      setFile(null);
    } catch (err) {
      console.warn('Path import failed', err);
      setNote({ ok: false, text: err instanceof ImportError ? t.pathImportNoFit : t.pathImportFailed });
    }
  };

  const toggle = (d: number) => setDays((now) => (now.includes(d) ? now.filter((x) => x !== d) : [...now, d]));
  const weekday = (d: number) => new Date(2026, 11, 20 + d).toLocaleDateString(intlFor(locale), { weekday: 'short' });
  const again = file ? repo.track(pathTrackId(file.path.id)) !== undefined : false;

  return (
    <>
      <button className="row-btn" onClick={() => input.current?.click()}>
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M4 5h16M4 12h10M4 19h16" />
        </svg>
        {t.pathImport}
      </button>
      <input ref={input} type="file" accept="application/json,.json" hidden aria-label={t.pathImport} onChange={(e) => void choose(e)} />
      {file && (
        <div className="stack">
          <p>{t.pathImportSummary(file.path.title, file.path.steps.length)}</p>
          {again ? (
            <p className="muted small">{t.pathImportAgain}</p>
          ) : (
            <>
              <label>
                {t.startDate}
                <input type="date" value={startDate} onChange={(e) => setStartDate(e.currentTarget.value)} />
              </label>
              <fieldset>
                <legend>{t.pathImportDays}</legend>
                {WEEK.map((d) => (
                  <label key={d}>
                    <input type="checkbox" checked={days.includes(d)} onChange={() => toggle(d)} />
                    {weekday(d)}
                  </label>
                ))}
                <p className="muted small">{t.pathImportEveryDay}</p>
              </fieldset>
            </>
          )}
          <div className="actions">
            <button className="btn primary" disabled={!startDate} onClick={() => void add()}>
              {t.pathImportAdd}
            </button>
            <button className="btn" onClick={() => setFile(null)}>
              {t.cancel}
            </button>
          </div>
        </div>
      )}
      {note && (
        <p className={note.ok ? undefined : 'error'} role="status">
          {note.text}
        </p>
      )}
    </>
  );
}
