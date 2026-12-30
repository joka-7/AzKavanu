import {
  DEDICATION_MAX,
  SIYUM_TEXTS,
  addDays,
  runsOf,
  siyumOrders,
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
import { intlFor, type strings } from '../i18n';
import { sectionName, textName } from '../materialSearch';
import { useWithHebrewDate } from '../hebrewDate';
import { DateInput } from './DateInput';
import { Icon } from './Icon';
import { COLORS } from './TracksView';

type Strings = (typeof strings)['en'];

/** Psalms is a book of Tanakh, offered as a text of its own because it is so often divided on its own. */
const PSALMS = 'Psalms';
type TextChoice = SiyumText | typeof PSALMS;
const TEXT_CHOICES: readonly TextChoice[] = [PSALMS, ...SIYUM_TEXTS];
const curriculumOf = (choice: TextChoice): SiyumText => (choice === PSALMS ? 'tanakh' : choice);

/** From the first part of some runs to the last. */
export function spanOf(runs: readonly PartRun[]): PartRun {
  return { from: Math.min(...runs.map((r) => r.from)), to: Math.max(...runs.map((r) => r.to)) };
}

/** What a group finishes, for its card and its invitation: the text, or the one tractate or book when that is all of it. */
export function siyumTitle(text: SiyumText, scope: PartRun, locale: string, t: Strings): string {
  const only = siyumSections(text).find((s) => scope.from >= s.from && scope.to <= s.to);
  return only ? sectionName(text, only.name, locale) : textName(text, locale, t);
}

/** What is being filled in for a new group that finishes a text together. */
export interface SiyumDraft {
  readonly text: TextChoice;
  /** Indexes of the tractates or books chosen; null for the whole text. */
  readonly sections: readonly number[] | null;
  readonly goal: string;
  readonly dedication: string;
}
export const NEW_SIYUM: SiyumDraft = { text: 'mishnah', sections: null, goal: '', dedication: '' };

/** The group's content for a draft, or null while nothing is chosen. */
export function siyumOfDraft(draft: SiyumDraft): Pick<Siyum, 'curriculum' | 'scope' | 'goal' | 'dedication'> | null {
  const curriculum = curriculumOf(draft.text);
  const chosen = siyumSections(curriculum).filter((s, i) => (draft.text === PSALMS ? s.name === PSALMS : draft.sections === null || draft.sections.includes(i)));
  const dedication = draft.dedication.trim();
  if (chosen.length === 0) return null;
  return {
    curriculum,
    scope: runsOf(chosen.flatMap((s) => s.parts.map((p) => p.number))),
    ...(draft.goal ? { goal: draft.goal } : {}),
    ...(dedication ? { dedication } : {}),
  };
}

/** A text's sections under their headings: the orders of the Mishnah and the Talmuds, and one unnamed group for the others. */
function headed(text: SiyumText, orders: readonly string[]): { name: string; sections: { section: SiyumSection; index: number }[] }[] {
  const all = siyumSections(text).map((section, index) => ({ section, index }));
  const byOrder = siyumOrders(text);
  if (byOrder.length === 0) return [{ name: '', sections: all }];
  return byOrder.map((o) => ({ name: orders[o.order] ?? '', sections: all.slice(o.from, o.to + 1) }));
}

export function SiyumFields({ draft, onChange }: { draft: SiyumDraft; onChange: (draft: SiyumDraft) => void }) {
  const { locale, t } = useLocale();
  const curriculum = curriculumOf(draft.text);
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
          value={draft.text}
          onChange={(e) => {
            const text = TEXT_CHOICES.find((x) => x === e.target.value);
            if (text) onChange({ ...draft, text, sections: draft.sections && [] });
          }}
        >
          {TEXT_CHOICES.map((id) => (
            <option key={id} value={id}>
              {id === PSALMS ? sectionName('tanakh', PSALMS, locale) : textName(id, locale, t)}
            </option>
          ))}
        </select>
      </label>
      {draft.text !== PSALMS && (
      <div className="segmented" role="group" aria-label={t.siyumText}>
        <button type="button" aria-pressed={draft.sections === null} onClick={() => onChange({ ...draft, sections: null })}>
          {t.siyumAll}
        </button>
        <button type="button" aria-pressed={draft.sections !== null} onClick={() => onChange({ ...draft, sections: draft.sections ?? [] })}>
          {t.siyumChoose}
        </button>
      </div>
      )}
      {draft.text !== PSALMS && draft.sections !== null &&
        headed(curriculum, t.siyumOrders).map(({ name, sections }) => {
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
                  <input type="checkbox" checked={chosen.has(index)} onChange={(e) => toggle([index], e.target.checked)} /> {sectionName(curriculum, section.name, locale)}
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
        <DateInput value={goal} onChange={(e) => onChange({ goal: e.target.value })} />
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
  // With one tractate or book to finish there is nothing to choose between, so it starts open.
  const [open, setOpen] = useState<number | null>(() => {
    const inScope = new Set(group.siyum.parts.map((p) => p.number));
    const sections = siyumSections(group.siyum.curriculum).flatMap((s, i) => (s.parts.some((p) => inScope.has(p.number)) ? [i] : []));
    return sections.length === 1 ? (sections[0] ?? null) : null;
  });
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
                      {/* What is learned stays learned, so with all of it learned there is nothing to give back. */}
                      {(handsOut || x.learned < size) && <button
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
                      </button>}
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
                {owner && !x.isMe && x.learned < x.to - x.from + 1 && (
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
  const withHebrew = useWithHebrewDate();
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
        {goal && ` · ${t.siyumBy(withHebrew(new Intl.DateTimeFormat(intlFor(locale), { dateStyle: 'medium' }).format(new Date(`${goal}T12:00:00`)), goal))}`}
      </p>
      {late && <p className="muted small" role="status">{t.siyumLate}</p>}
      <button className="btn primary" disabled={busy}>
        <Icon name="check" />
        {t.siyumTake}
      </button>
    </form>
  );
}
