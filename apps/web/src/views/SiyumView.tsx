import {
  DEDICATION_MAX,
  SIYUM_TEXTS,
  addDays,
  mishnahOrders,
  runsOf,
  siyumSections,
  toISODate,
  unitsOfRun,
  unitsPerSessionToFinish,
  type GroupManager,
  type GroupView,
  type PartRun,
  type Siyum,
  type SiyumSection,
  type SiyumText,
  type SiyumView,
} from '@kavanu/core';
import { useState } from 'react';
import { useConfirm } from '../confirm';
import { useLocale, useRepo } from '../context';
import { intlFor } from '../i18n';
import { sectionName, textName } from '../materialSearch';
import { Icon } from './Icon';
import { COLORS } from './TracksView';

/** What is being filled in for a new group that finishes a text together. */
export interface SiyumDraft {
  readonly curriculum: SiyumText;
  /** Indexes of the tractates or books chosen; null for the whole text. */
  readonly sections: readonly number[] | null;
  readonly goal: string;
  readonly dedication: string;
}
export const NEW_SIYUM: SiyumDraft = { curriculum: 'mishnah', sections: null, goal: '', dedication: '' };

/** The group's content for a draft, or null while nothing is chosen. */
export function siyumOfDraft(draft: SiyumDraft): Pick<Siyum, 'curriculum' | 'scope' | 'goal' | 'dedication'> | null {
  const chosen = siyumSections(draft.curriculum).filter((_, i) => draft.sections === null || draft.sections.includes(i));
  const dedication = draft.dedication.trim();
  if (chosen.length === 0) return null;
  return {
    curriculum: draft.curriculum,
    scope: runsOf(chosen.flatMap((s) => s.parts.map((p) => p.number))),
    ...(draft.goal ? { goal: draft.goal } : {}),
    ...(dedication ? { dedication } : {}),
  };
}

/** A text's sections under their headings: the six orders of the Mishnah, and one unnamed group for the others. */
function headed(text: SiyumText, orders: readonly string[]): { name: string; sections: { section: SiyumSection; index: number }[] }[] {
  const all = siyumSections(text).map((section, index) => ({ section, index }));
  if (text !== 'mishnah') return [{ name: '', sections: all }];
  return mishnahOrders().map((o, i) => ({ name: orders[i] ?? '', sections: all.slice(o.from, o.to + 1) }));
}

export function SiyumFields({ draft, onChange }: { draft: SiyumDraft; onChange: (draft: SiyumDraft) => void }) {
  const { locale, t } = useLocale();
  const chosen = new Set(draft.sections);
  const toggle = (indexes: readonly number[], on: boolean) => {
    const next = new Set(chosen);
    for (const i of indexes) if (on) next.add(i); else next.delete(i);
    onChange({ ...draft, sections: [...next].sort((a, b) => a - b) });
  };
  return (
    <>
      <label className="field">
        <span>{t.siyumText}</span>
        <select
          value={draft.curriculum}
          onChange={(e) => {
            const curriculum = SIYUM_TEXTS.find((x) => x === e.target.value);
            if (curriculum) onChange({ ...draft, curriculum, sections: draft.sections && [] });
          }}
        >
          {SIYUM_TEXTS.map((id) => (
            <option key={id} value={id}>
              {textName(id, locale, t)}
            </option>
          ))}
        </select>
      </label>
      <div className="segmented" role="group" aria-label={t.siyumText}>
        <button type="button" aria-pressed={draft.sections === null} onClick={() => onChange({ ...draft, sections: null })}>
          {t.siyumAll}
        </button>
        <button type="button" aria-pressed={draft.sections !== null} onClick={() => onChange({ ...draft, sections: draft.sections ?? [] })}>
          {t.siyumChoose}
        </button>
      </div>
      {draft.sections !== null &&
        headed(draft.curriculum, t.siyumOrders).map(({ name, sections }) => {
          const indexes = sections.map((s) => s.index);
          return (
            <fieldset key={name} className="field siyum-scope">
              {name && (
                <legend>
                  <label className="choice">
                    <input type="checkbox" checked={indexes.every((i) => chosen.has(i))} onChange={(e) => toggle(indexes, e.target.checked)} /> <strong>{name}</strong>
                  </label>
                </legend>
              )}
              {sections.map(({ section, index }) => (
                <label key={section.name} className="choice">
                  <input type="checkbox" checked={chosen.has(index)} onChange={(e) => toggle([index], e.target.checked)} /> {sectionName(draft.curriculum, section.name, locale)}
                </label>
              ))}
            </fieldset>
          );
        })}
      <SiyumTarget goal={draft.goal} dedication={draft.dedication} onChange={(patch) => onChange({ ...draft, ...patch })} />
    </>
  );
}

/** The target date and the dedication, on the creation form and in the group's settings. */
export function SiyumTarget({ goal, dedication, onChange }: { goal: string; dedication: string; onChange: (patch: { goal?: string; dedication?: string }) => void }) {
  const { t } = useLocale();
  return (
    <>
      <label className="field">
        <span>{t.siyumGoal}</span>
        <input type="date" value={goal} onChange={(e) => onChange({ goal: e.target.value })} />
      </label>
      <label className="field">
        <span>{t.siyumDedication}</span>
        <input maxLength={DEDICATION_MAX} value={dedication} onChange={(e) => onChange({ dedication: e.target.value })} />
      </label>
      <p className="muted small">{t.siyumDedicationHint}</p>
    </>
  );
}

/** "Berakhot 1–3", or the name alone for a whole tractate; a run made elsewhere may cross into the next one. */
function runLabel(text: SiyumText, run: PartRun, locale: string): string {
  return siyumSections(text)
    .filter((s) => s.to >= run.from && s.from <= run.to)
    .map((s) => {
      const name = sectionName(text, s.name, locale);
      const parts = s.parts.filter((p) => p.number >= run.from && p.number <= run.to);
      const refs = [parts[0], parts[parts.length - 1]].map((p) => (locale === 'he' ? p?.refHe : p?.ref));
      return parts.length === s.parts.length ? name : `${name} ${refs[0] === refs[1] ? refs[0] : refs.join('–')}`;
    })
    .join(', ');
}

type SiyumGroup = GroupView & { siyum: SiyumView };

/** What was tapped: parts to take, or for the organizer who hands out, parts to mark. */
interface Selection extends PartRun {
  readonly purpose: 'take' | 'give';
}

/** The body of a group that finishes a text: how far it is, my parts, and what is free. */
export function SiyumBoard({ group, groups, busy, run, onNotice }: { group: SiyumGroup; groups: GroupManager; busy: boolean; run: (fn: () => Promise<void>) => Promise<void>; onNotice: (text: string) => void }) {
  const confirm = useConfirm();
  const repo = useRepo();
  const { locale, t } = useLocale();
  const [open, setOpen] = useState<number | null>(null);
  const [selection, setSelection] = useState<Selection | null>(null);
  const { siyum } = group;
  const text = siyum.curriculum;
  const owner = group.role === 'owner';
  const handsOut = group.mode === 'schedule';
  const mayTake = !handsOut && !group.awaitingApproval && !group.removed;
  const byNumber = new Map(siyum.parts.map((p) => [p.number, p]));
  const learned = siyum.parts.filter((p) => p.state === 'learned').length;
  const taken = siyum.parts.filter((p) => p.state !== 'free').length;
  const total = siyum.parts.length;
  const label = (r: PartRun) => runLabel(text, r, locale);
  const color = COLORS[repo.tracks().length % COLORS.length] ?? '#3f4eb5';
  const titleOf = (r: PartRun) => `${label(r)} · ${group.name}`;
  const named = siyum.takes.filter((x) => x.displayName !== undefined);

  const take = (r: PartRun, unitsPerSession: number) =>
    run(async () => {
      await groups.takeParts(group.id, { from: r.from, to: r.to }, { title: titleOf(r), color, unitsPerSession });
      setSelection(null);
      onNotice(t.siyumTaken(label(r)));
    });
  const give = (r: PartRun, state: 'free' | 'taken' | 'learned') =>
    run(async () => {
      await groups.setGiven(group.id, { from: r.from, to: r.to }, state);
      setSelection(null);
    });

  /** One run at a time: a part next to the choice joins it, one at its end leaves it, and any other starts a new one. */
  const tap = (n: number) => {
    const purpose = handsOut ? ('give' as const) : ('take' as const);
    if (selection?.purpose === purpose) {
      if (n === selection.to + 1) return setSelection({ ...selection, to: n });
      if (n === selection.from - 1) return setSelection({ ...selection, from: n });
      if (n === selection.from && n === selection.to) return setSelection(null);
      if (n === selection.to) return setSelection({ ...selection, to: n - 1 });
      if (n === selection.from) return setSelection({ ...selection, from: n + 1 });
    }
    setSelection({ from: n, to: n, purpose });
  };

  return (
    <div className="siyum">
      {siyum.dedication && <p className="siyum-dedication">{siyum.dedication}</p>}
      <progress max={total} value={learned} aria-label={t.siyumProgress(learned, taken, total)} />
      <p className="small">{learned === total && total > 0 ? <strong role="status">{t.siyumDone}</strong> : t.siyumProgress(learned, taken, total)}</p>

      {siyum.mine.length > 0 && (
        <>
          <h3 className="section-label">{t.siyumMine}</h3>
          <ul className="access-list">
            {siyum.mine.map((x) => {
              const size = x.to - x.from + 1;
              return (
                <li key={x.at + x.from}>
                  <span>
                    <strong>{label(x)}</strong>
                    <br />
                    <span className="muted small">{t.siyumMineProgress(x.learned, size)}</span>
                  </span>
                  {x.released || (handsOut && x.lost.length > 0) ? (
                    <>
                      <span role="status">{t.siyumReleased}</span>
                      <button className="btn" disabled={busy} onClick={() => void run(() => groups.returnParts(group.id, x))}>
                        {t.siyumGotIt}
                      </button>
                    </>
                  ) : x.lost.length > 0 && mayTake ? (
                    <>
                      <span role="status">{t.siyumLost(runsOf(x.lost).map(label).join(', '))}</span>
                      <button className="btn" disabled={busy} onClick={() => void run(() => groups.keepHeldParts(group.id, x, { titleOf, color, unitsPerSession: paceFor(text, x, siyum.goal) }))}>
                        {t.siyumKeepRest}
                      </button>
                    </>
                  ) : (
                    <span className="actions tight">
                      {(x.finished || x.learned < size) && (
                        <button className="btn" disabled={busy} aria-label={`${x.finished ? t.siyumNotFinished : t.siyumFinished}: ${label(x)}`} onClick={() => void run(() => groups.setPartsFinished(group.id, x, !x.finished))}>
                          {x.finished ? t.siyumNotFinished : t.siyumFinished}
                        </button>
                      )}
                      <button
                        className="btn"
                        disabled={busy}
                        aria-label={`${t.siyumReturn}: ${label(x)}`}
                        onClick={() =>
                          void run(async () => {
                            if (await confirm(t.siyumConfirmReturn(label(x)), { confirmLabel: t.siyumReturn })) await groups.returnParts(group.id, x);
                          })
                        }
                      >
                        {t.siyumReturn}
                      </button>
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        </>
      )}

      <h3 className="section-label">{t.siyumChooseParts}</h3>
      <p className="muted small">{!handsOut ? t.siyumTakeHint : owner ? t.siyumGiveHint : t.siyumAskHint}</p>
      {headed(text, t.siyumOrders).map(({ name, sections }) => {
        const inScope = sections.filter(({ section }) => section.parts.some((p) => byNumber.has(p.number)));
        if (inScope.length === 0) return null;
        return (
          <div key={name} className="siyum-order">
            {name && <h4>{name}</h4>}
            {inScope.map(({ section, index }) => {
              const parts = section.parts.flatMap((p) => {
                const state = byNumber.get(p.number);
                return state ? [{ ...p, ...state }] : [];
              });
              const free = parts.filter((p) => p.state === 'free');
              const done = parts.every((p) => p.state === 'learned');
              const expanded = open === index;
              const selected = selection && selection.from >= section.from && selection.to <= section.to ? selection : null;
              const selectable = mayTake || (handsOut && owner);
              return (
                <div key={section.name} className="siyum-section">
                  <button
                    className="siyum-head"
                    aria-expanded={expanded}
                    onClick={() => {
                      setOpen(expanded ? null : index);
                      setSelection(null);
                    }}
                  >
                    <span>{sectionName(text, section.name, locale)}</span>
                    <span className="muted small">{done ? t.siyumLearnedAll : t.siyumFree(free.length, parts.length)}</span>
                  </button>
                  {expanded && (
                    <div className="siyum-body">
                      <div className="siyum-parts">
                        {parts.map((p) => (
                          <button
                            key={p.number}
                            className="siyum-part"
                            data-state={p.state}
                            data-mine={p.mine || undefined}
                            disabled={busy || p.state !== 'free' || !selectable}
                            aria-pressed={selected !== null && p.number >= selected.from && p.number <= selected.to}
                            aria-label={`${locale === 'he' ? p.refHe : p.ref}, ${t.siyumState[p.state]}${p.mine ? `, ${t.siyumYours}` : ''}`}
                            onClick={() => tap(p.number)}
                          >
                            {locale === 'he' ? p.refHe : p.ref}
                          </button>
                        ))}
                      </div>
                      {selectable && free.length === parts.length && parts.length > 1 && !(selected?.from === section.from && selected.to === section.to) && (
                        <button className="btn" disabled={busy} onClick={() => setSelection({ from: section.from, to: section.to, purpose: handsOut ? 'give' : 'take' })}>
                          {t.siyumSelectAll}
                        </button>
                      )}
                      {selected?.purpose === 'take' && <TakeForm key={`${selected.from}-${selected.to}`} text={text} run={selected} label={label(selected)} goal={siyum.goal} busy={busy} onTake={(pace) => void take(selected, pace)} />}
                      {selected?.purpose === 'give' && (
                        <button className="btn primary" disabled={busy} onClick={() => void give(selected, 'taken')}>
                          {t.siyumGive}: {label(selected)}
                        </button>
                      )}
                      {handsOut && (
                        <ul className="access-list">
                          {siyum.takes
                            .filter((x) => x.from >= section.from && x.to <= section.to)
                            .map((x) => {
                              const mine = parts.some((p) => p.mine && p.number >= x.from && p.number <= x.to);
                              return (
                                <li key={x.from}>
                                  <span>
                                    {label(x)} · {t.siyumState[x.learned > 0 ? 'learned' : 'taken']}
                                  </span>
                                  <span className="actions tight">
                                    {!mine && (
                                      <button className="btn" disabled={busy} onClick={() => setSelection({ from: x.from, to: x.to, purpose: 'take' })}>
                                        {t.siyumAddMine}
                                      </button>
                                    )}
                                    {owner && (
                                      <>
                                        <button className="btn" disabled={busy} onClick={() => void give(x, x.learned > 0 ? 'taken' : 'learned')}>
                                          {x.learned > 0 ? t.siyumGiveNotLearned : t.siyumGiveLearned}
                                        </button>
                                        <button className="btn" disabled={busy} onClick={() => void give(x, 'free')}>
                                          {t.siyumGiveFree}
                                        </button>
                                      </>
                                    )}
                                  </span>
                                </li>
                              );
                            })}
                        </ul>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        );
      })}

      {!handsOut && (group.visibility === 'members' || owner) && named.length > 0 && (
        <details className="invite-panel week-panel">
          <summary>{t.siyumWho}</summary>
          <ul className="access-list">
            {named.map((x) => (
              <li key={`${x.at}|${x.from}`}>
                <span>
                  <strong>{x.displayName}</strong> · {label(x)}
                  <br />
                  <span className="muted small">{t.siyumMineProgress(x.learned, x.to - x.from + 1)}</span>
                </span>
                {owner && !x.isMe && (
                  <button
                    className="btn"
                    disabled={busy}
                    aria-label={`${t.siyumRelease}: ${label(x)}`}
                    onClick={() =>
                      void run(async () => {
                        if (x.at && (await confirm(t.siyumConfirmRelease(label(x), x.displayName ?? ''), { confirmLabel: t.siyumRelease }))) await groups.releaseMemberParts(group.id, x.at);
                      })
                    }
                  >
                    {t.siyumRelease}
                  </button>
                )}
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

const MOST_A_DAY = 100;

/** Enough a day to finish by the target; without one, a gentle start. */
function paceFor(text: SiyumText, run: PartRun, goal: string | undefined): number {
  const units = unitsOfRun(text, run)?.count ?? 1;
  const needed = goal ? unitsPerSessionToFinish(units, { type: 'daily' }, toISODate(new Date()), goal) : null;
  return Math.min(MOST_A_DAY, needed ?? (text === 'mishnah' ? 2 : 1));
}

function TakeForm({ text, run, label, goal, busy, onTake }: { text: SiyumText; run: PartRun; label: string; goal: string | undefined; busy: boolean; onTake: (perDay: number) => void }) {
  const { locale, t } = useLocale();
  const [perDay, setPerDay] = useState(String(paceFor(text, run, goal)));
  const units = unitsOfRun(text, run)?.count ?? 0;
  const pace = Math.min(MOST_A_DAY, Math.max(1, Math.floor(Number(perDay)) || 1));
  const days = Math.ceil(units / pace);
  const late = goal !== undefined && addDays(toISODate(new Date()), days - 1) > goal;
  return (
    <form
      className="invite-panel"
      onSubmit={(e) => {
        e.preventDefault();
        onTake(pace);
      }}
    >
      <p>
        <strong>{t.siyumUnits(label, units, text === 'mishnah')}</strong>
      </p>
      <label className="field narrow">
        <span>{t.siyumPerDay}</span>
        <input type="number" min={1} max={MOST_A_DAY} value={perDay} onChange={(e) => setPerDay(e.target.value)} />
      </label>
      <p className="muted small">
        {t.siyumDays(days)}
        {goal && ` · ${t.siyumBy(new Intl.DateTimeFormat(intlFor(locale), { dateStyle: 'medium' }).format(new Date(`${goal}T12:00:00`)))}`}
      </p>
      {late && <p className="muted small" role="status">{t.siyumLate}</p>}
      <button className="btn primary" disabled={busy}>
        <Icon name="check" />
        {t.siyumTake}
      </button>
    </form>
  );
}
