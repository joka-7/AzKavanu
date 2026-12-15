import {
  isInvalidDataError,
  FIXED_CYCLES,
  diffDays,
  findDuplicateTracks,
  getCurriculum,
  mergeDuplicateTracks,
  recurrenceOf,
  unitsPerSessionToFinish,
  toISODate,
  type FixedCycle,
  type Recurrence,
  type ReminderRule,
  type StudyTrack,
  type TrackInput,
} from '@kavanu/core';
import { gematriya } from '@hebcal/core';
import { useState } from 'react';
import { useGroups, useLocale, useRepo } from '../context';
import { describeSchedule, weekdayNames } from '../describe';
import { sectionName, suggestionsFor, textName, type Pick } from '../materialSearch';
import { describeError } from '../errors';
import { WeekdayPicker } from './WeekdayPicker';
import { CATEGORIES, curriculumOf, type Category, type Material, type Preset, type When } from '../presets';

const DEFAULT_COLOR = '#27408b';
const COLORS = ['#3f4eb5', '#256858', '#1d69a6', '#436a3e', '#c05621', '#6f4299', '#b83232', '#8c4d28'];

/** The rule with its weekdays replaced; no days is stored as absent, not as an empty list. */
function withDays({ days: _previous, ...rule }: ReminderRule, days: readonly number[]): ReminderRule {
  return days.length ? { ...rule, days: [...days] } : rule;
}

/** Id of the reminder that is tied to the session's start time. */
const AT_START = 'at-start';

interface Draft {
  id?: string;
  title: string;
  /** Suggested title, used when the field is left empty. */
  defaultTitle: string;
  color: string;
  material: Material;
  /** Study of the Jewish texts: only there the form offers the Talmud, Mishnah and cycles. */
  judaism: boolean;
  cycle: FixedCycle;
  section: string;
  /** Where in the section the person is up to, counting from 1 (a daf, a chapter, a siman). */
  unitInSection: string;
  onlySection: boolean;
  startDate: string;
  unitLabel: string;
  startUnit: string;
  unitsPerSession: string;
  totalUnits: string;
  /** Form only: a date to get through the units by, which sets how many to take per session. */
  finishBy: string;
  goal: 'finish' | 'exam';
  sessionMinutes: string;
  when: When;
  daysOfWeek: number[];
  daysOfMonth: number[];
  monthCalendar: 'gregorian' | 'hebrew';
  times: string;
  advance: 'calendar' | 'completion';
  builtinLink: boolean;
  urlTemplate: string;
  notes: string;
  timed: boolean;
  timeStart: string;
  timeEnd: string;
  remindAtStart: boolean;
  /** `key` exists only in the form, to keep each row's identity while rows are removed. */
  extraLinks: { key: string; label: string; urlTemplate: string }[];
  reminders: ReminderRule[];
}

function blankDraft(count: number): Draft {
  return {
    title: '',
    defaultTitle: '',
    color: COLORS[count % COLORS.length] ?? DEFAULT_COLOR,
    material: 'none',
    judaism: false,
    cycle: 'dafYomi',
    section: '',
    unitInSection: '1',
    onlySection: false,
    startDate: toISODate(new Date()),
    unitLabel: '',
    startUnit: '1',
    unitsPerSession: '1',
    totalUnits: '',
    finishBy: '',
    goal: 'finish',
    sessionMinutes: '',
    when: 'daily',
    daysOfWeek: [0, 1, 2, 3, 4],
    daysOfMonth: [1],
    monthCalendar: 'gregorian',
    times: '2',
    advance: 'completion',
    builtinLink: true,
    urlTemplate: '',
    notes: '',
    timed: false,
    timeStart: '20:00',
    timeEnd: '',
    remindAtStart: true,
    extraLinks: [],
    reminders: [],
  };
}

/** A track already made: Jewish study if it follows a cycle, the Talmud or the Mishnah, or numbered units read from Sefaria. */
function isJudaism(d: Draft): boolean {
  return (d.material !== 'units' && d.material !== 'none') || d.urlTemplate.includes('sefaria.org');
}

function toDraft(t: StudyTrack): Draft {
  const d = blankDraft(0);
  d.id = t.id;
  d.title = t.title;
  d.color = t.color;
  d.reminders = t.reminders.filter((r) => r.id !== AT_START);
  d.timed = !!t.time;
  if (t.time) {
    d.timeStart = t.time.start;
    d.timeEnd = t.time.end ?? '';
    d.remindAtStart = t.reminders.some((r) => r.id === AT_START);
  }
  d.extraLinks = (t.extraLinks ?? []).map((l) => ({ ...l, key: crypto.randomUUID() }));
  d.notes = t.notes ?? '';
  d.sessionMinutes = t.sessionMinutes ? String(t.sessionMinutes) : '';
  if (t.goal) {
    d.finishBy = t.goal.date;
    d.goal = t.goal.kind;
  }
  d.builtinLink = t.link.provider === 'builtin';
  d.urlTemplate = t.link.provider === 'template' ? t.link.urlTemplate : '';

  const rec = recurrenceOf(t.schedule);
  if (rec.type === 'weekly') {
    d.when = 'weekly';
    d.daysOfWeek = rec.daysOfWeek;
  } else if (rec.type === 'monthly') {
    d.when = 'monthly';
    d.daysOfMonth = rec.daysOfMonth;
    d.monthCalendar = rec.calendar;
  } else if (rec.type === 'flexible') {
    d.when = rec.per === 'week' ? 'perWeek' : 'perMonth';
    d.times = String(rec.times);
  } else {
    d.when = 'daily';
  }

  const s = t.schedule;
  if (s.kind === 'fixedCycle') {
    d.material = 'cycle';
    d.cycle = s.cycle;
    return d;
  }
  d.startDate = s.startDate;
  if (s.kind === 'freeform') {
    d.material = 'none';
    return d;
  }
  d.advance = s.advance;
  d.unitsPerSession = String(s.unitsPerSession);
  const curriculum = getCurriculum(s.curriculum);
  if (curriculum && s.curriculum !== 'custom') {
    d.material = s.curriculum;
    const section = curriculum.sections.find((x) => s.startUnit >= x.start && s.startUnit < x.start + x.count);
    d.section = section?.name ?? '';
    d.unitInSection = section ? String(s.startUnit - section.start + 1) : '1';
    d.onlySection = !!section && s.totalUnits === section.start + section.count - 1;
  } else {
    d.material = 'units';
    d.unitLabel = s.unitLabel;
    d.startUnit = String(s.startUnit);
    d.totalUnits = s.totalUnits ? String(s.totalUnits) : '';
  }
  return d;
}

const withJudaism = (d: Draft): Draft => ({ ...d, judaism: isJudaism(d) });

const int = (s: string, min: number, max = Number.MAX_SAFE_INTEGER) =>
  Math.min(max, Math.max(min, Math.floor(Number(s)) || min));

function toRecurrence(d: Draft): Recurrence {
  if (d.when === 'weekly' && d.daysOfWeek.length > 0) return { type: 'weekly', daysOfWeek: [...d.daysOfWeek].sort((a, b) => a - b) };
  if (d.when === 'monthly' && d.daysOfMonth.length > 0) {
    return {
      type: 'monthly',
      daysOfMonth: [...d.daysOfMonth].filter((x) => d.monthCalendar === 'gregorian' || x <= 30).sort((a, b) => a - b),
      calendar: d.monthCalendar,
    };
  }
  if (d.when === 'perWeek') return { type: 'flexible', times: int(d.times, 1, 7), per: 'week' };
  if (d.when === 'perMonth') return { type: 'flexible', times: int(d.times, 1, 31), per: 'month' };
  return { type: 'daily' };
}

/**
 * Units per session that finish the material by the chosen date: undefined when the form has no such
 * goal (it needs numbered units, a total and a date), null when no session falls before that date.
 */
function finishPace(d: Draft): number | null | undefined {
  if (d.material !== 'units' || !d.finishBy || !d.totalUnits.trim()) return undefined;
  const remaining = int(d.totalUnits, 1) - int(d.startUnit, 1) + 1;
  return remaining < 1 ? undefined : unitsPerSessionToFinish(remaining, toRecurrence(d), d.startDate, d.finishBy);
}

function toInput(d: Draft): TrackInput {
  const recurrence = toRecurrence(d);
  const flexible = recurrence.type === 'flexible';
  const template = d.urlTemplate.trim();
  const hasBuiltin = d.material === 'cycle' || curriculumOf(d.material) !== 'custom';
  const extra = d.extraLinks
    .map((l) => ({ label: l.label.trim(), urlTemplate: l.urlTemplate.trim() }))
    .filter((l) => l.label && l.urlTemplate);

  let schedule: TrackInput['schedule'];
  if (d.material === 'cycle') {
    schedule = { kind: 'fixedCycle', cycle: d.cycle, ...(recurrence.type === 'daily' ? {} : { recurrence }) };
  } else if (d.material === 'none') {
    schedule = { kind: 'freeform', startDate: d.startDate, recurrence };
  } else {
    const curriculum = getCurriculum(curriculumOf(d.material));
    const section = curriculum?.sections.find((x) => x.name === d.section) ?? curriculum?.sections[0];
    schedule = {
      kind: 'sequential',
      startDate: d.startDate,
      curriculum: curriculumOf(d.material),
      unitLabel: curriculum ? '' : d.unitLabel.trim(),
      startUnit: section ? section.start + int(d.unitInSection, 1, section.count) - 1 : int(d.startUnit, 1),
      unitsPerSession: int(String(finishPace(d) ?? d.unitsPerSession), 1, 100),
      ...(section
        ? d.onlySection
          ? { totalUnits: section.start + section.count - 1 }
          : {}
        : d.totalUnits.trim()
          ? { totalUnits: int(d.totalUnits, 1) }
          : {}),
      recurrence,
      advance: flexible ? 'completion' : d.advance,
    };
  }

  return {
    id: d.id,
    title: d.title.trim() || d.defaultTitle,
    color: d.color,
    archived: false,
    reminders: [
      ...(d.timed && d.remindAtStart ? [{ id: AT_START, time: d.timeStart, onlyIfNotDone: true }] : []),
      ...d.reminders,
    ],
    ...(d.notes.trim() ? { notes: d.notes.trim() } : {}),
    ...(d.sessionMinutes.trim() ? { sessionMinutes: int(d.sessionMinutes, 1, 600) } : {}),
    ...(d.material === 'units' && d.finishBy ? { goal: { date: d.finishBy, kind: d.goal } } : {}),
    ...(d.timed ? { time: { start: d.timeStart, ...(d.timeEnd ? { end: d.timeEnd } : {}) } } : {}),
    ...(extra.length ? { extraLinks: extra } : {}),
    schedule,
    link: hasBuiltin
      ? d.builtinLink
        ? { provider: 'builtin' }
        : { provider: 'none' }
      : template
        ? { provider: 'template', urlTemplate: template }
        : { provider: 'none' },
  };
}

interface TracksViewProps {
  /** Opened from a group form to make one track: start at the chooser, and hand the new track back instead of staying here. */
  startNew?: boolean;
  onSaved?: (trackId: string) => void;
  onCancel?: () => void;
}

export function TracksView({ startNew = false, onSaved, onCancel }: TracksViewProps = {}) {
  const repo = useRepo();
  const groups = useGroups();
  const { locale, t, cycles } = useLocale();
  const tracks = repo.tracks();
  const [picking, setPicking] = useState(startNew);
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<Category | null>(null);
  const [groupIndex, setGroupIndex] = useState(0);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [mergeError, setMergeError] = useState<string | null>(null);
  /** The track just deleted, until the person deletes another or leaves this screen: one tap brings it back. */
  const [undoable, setUndoable] = useState<{ id: string; title: string } | null>(null);
  const todayIso = toISODate(new Date());
  const duplicateCount = findDuplicateTracks(repo).reduce((n, set) => n + set.extras.length, 0);
  const dayNames = weekdayNames(locale);

  const mergeDuplicates = async () => {
    if (!confirm(t.confirmMergeDuplicates)) return;
    setMergeError(null);
    try {
      await mergeDuplicateTracks(repo);
    } catch (err) {
      setMergeError(describeError(err, t));
    }
  };

  const set = (patch: Partial<Draft>) => setDraft((d) => (d ? { ...d, ...patch } : d));

  const startFrom = (p: Preset) => {
    const d = blankDraft(tracks.length);
    d.material = p.material;
    d.judaism = category?.key === 'judaism';
    d.defaultTitle = p.cycle ? cycles[p.cycle] : p.key === 'custom' || p.key === 'language' ? '' : (p.label?.(t) ?? '');
    if (p.cycle) d.cycle = p.cycle;
    if (p.when) d.when = p.when;
    if (p.times) d.times = String(p.times);
    if (p.daysOfWeek) d.daysOfWeek = p.daysOfWeek;
    if (p.unitLabel) d.unitLabel = p.unitLabel(t);
    if (p.totalUnits) d.totalUnits = String(p.totalUnits);
    if (p.goal) d.goal = p.goal;
    if (p.urlTemplate) d.urlTemplate = p.urlTemplate;
    const curriculum = getCurriculum(curriculumOf(p.material));
    d.section = curriculum?.sections[0]?.name ?? d.section;
    setDraft(d);
    setPicking(false);
    setCategory(null);
  };

  const startFromPick = (pick: Pick) => {
    const d = blankDraft(tracks.length);
    d.judaism = true;
    if (pick.kind === 'cycle') {
      d.material = 'cycle';
      d.cycle = pick.cycle;
      d.defaultTitle = cycles[pick.cycle];
    } else {
      const { curriculum, section } = pick.ref;
      d.material = curriculum;
      d.section = section ?? getCurriculum(curriculum)?.sections[0]?.name ?? '';
      d.defaultTitle = section === undefined ? textName(curriculum, locale, t) : sectionName(curriculum, section, locale);
    }
    setDraft(d);
    setPicking(false);
    setCategory(null);
    setQuery('');
  };

  const startNamed = (name: string) => {
    const d = blankDraft(tracks.length);
    d.title = name;
    setDraft(d);
    setPicking(false);
    setQuery('');
  };

  const save = async () => {
    if (!draft) return;
    try {
      if (finishPace(draft) === null) return setError(t.errPace);
      const input = toInput(draft);
      if (!input.title) return setError(t.errTitleRequired);
      const saved = await repo.saveTrack(input);
      setDraft(null);
      setError(null);
      onSaved?.(saved.id);
    } catch (err) {
      // A form value the track schema refuses; the raw validation text means nothing to the reader.
      setError(isInvalidDataError(err) ? t.errTrackInvalid : describeError(err, t));
    }
  };

  const remove = async () => {
    if (!draft?.id) return;
    // A group follows a track of each member's; deleting it leaves the group running without new days.
    const id = draft.id;
    const groupNames = (groups?.groups() ?? []).filter((g) => repo.memberships()[g.id]?.trackId === id).map((g) => g.name);
    if (!confirm(groupNames.length ? t.confirmDeleteGrouped(groupNames.join(', ')) : t.confirmDelete)) return;
    await repo.deleteTrack(draft.id);
    setUndoable({ id, title: draft.title });
    setDraft(null);
  };

  if (picking) {
    const closePicker = () => {
      setPicking(false);
      setCategory(null);
      setQuery('');
      onCancel?.();
    };
    const presets = category?.groups ? (category.groups[groupIndex]?.presets ?? []) : (category?.presets ?? []);
    return (
      <section className="card">
        <div className="list-head">
          <h2>{category ? category.title(t) : t.chooseCategory}</h2>
          <div className="month-nav">
            {category && (
              <button className="btn" onClick={() => setCategory(null)}>
                {t.back}
              </button>
            )}
            <button className="btn" onClick={closePicker}>
              {t.cancel}
            </button>
          </div>
        </div>
        {!category && (
          <div className="search">
            <label className="field">
              <span>{t.searchLabel}</span>
              <input type="search" value={query} maxLength={120} placeholder={t.searchHint} onChange={(e) => setQuery(e.target.value)} />
            </label>
            {query.trim() && (
              <ul className="suggestions" aria-label={t.suggestions}>
                {suggestionsFor(query, locale, t).map((s) => (
                  <li key={s.pick.kind === 'cycle' ? s.pick.cycle : `${s.pick.ref.curriculum}/${s.pick.ref.section ?? ''}`}>
                    <button type="button" className="preset" onClick={() => startFromPick(s.pick)}>
                      {s.label} <small className="muted">{s.pick.kind === 'cycle' ? t.kindCycle : t.kindOwnPace}</small>
                    </button>
                  </li>
                ))}
                <li>
                  <button type="button" className="preset" onClick={() => startNamed(query.trim())}>
                    {t.searchNoMatch(query.trim())}
                  </button>
                </li>
              </ul>
            )}
            {!query.trim() && <p className="muted">{t.orBrowse}</p>}
          </div>
        )}
        {!category && query.trim() ? null : !category ? (
          <div className="categories">
            {CATEGORIES.map((c) => (
              <button
                key={c.key}
                className="category"
                onClick={() => {
                  // A field with a single choice needs no second screen.
                  const only = c.presets?.length === 1 ? c.presets[0] : undefined;
                  if (!c.groups && only) return startFrom(only);
                  setGroupIndex(0);
                  setCategory(c);
                }}
              >
                {c.title(t)}
              </button>
            ))}
          </div>
        ) : (
          <>
            {category.groups && (
              <div className="subtabs" role="tablist">
                {category.groups.map((g, i) => (
                  <button
                    // oxlint-disable-next-line react/no-array-index-key -- a fixed list from presets.ts that never reorders
                    key={i}
                    role="tab"
                    className="tab"
                    aria-selected={i === groupIndex}
                    aria-current={i === groupIndex ? 'page' : undefined}
                    onClick={() => setGroupIndex(i)}
                  >
                    {g.title(t)}
                  </button>
                ))}
              </div>
            )}
            <div className="presets">
              {presets.map((p) => (
                <button key={p.key} className="preset" onClick={() => startFrom(p)}>
                  {p.cycle ? cycles[p.cycle] : p.label?.(t)}
                </button>
              ))}
            </div>
          </>
        )}
      </section>
    );
  }

  if (draft) {
    const curriculum = getCurriculum(curriculumOf(draft.material));
    const flexible = draft.when === 'perWeek' || draft.when === 'perMonth';
    const sequential = draft.material !== 'cycle' && draft.material !== 'none';
    const hasBuiltin = draft.material === 'cycle' || !!curriculum;
    const chosenSection = curriculum?.sections.find((x) => x.name === draft.section) ?? curriculum?.sections[0];
    const sectionStart = chosenSection?.start ?? 1;
    const sectionCount = chosenSection?.count ?? 0;
    // The Talmud, the Mishnah and the cycles are Jewish study; anything else is numbered units or just counted.
    const materials: [Material, string][] = draft.judaism
      ? [
          ['cycle', t.matCycle],
          ['talmud', t.matTalmud],
          ['mishnah', t.matMishnah],
          ['yerushalmi', t.matText(textName('yerushalmi', locale, t))],
          ['tanakh', t.matText(textName('tanakh', locale, t))],
          ['rambam', t.matText(textName('rambam', locale, t))],
          ['shulchanArukh', t.matText(textName('shulchanArukh', locale, t))],
          ['units', t.matUnits],
          ['none', t.matNone],
        ]
      : [
          ['units', t.matUnitsGeneral],
          ['none', t.matNone],
        ];
    const whens: [When, string][] = [
      ['daily', t.whenDaily],
      ['weekly', t.whenWeekly],
      ['monthly', t.whenMonthly],
      ['perWeek', t.whenPerWeek],
      ['perMonth', t.whenPerMonth],
    ];
    const toggle = (list: number[], v: number) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

    return (
      <form
        className="card form"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <h2>{draft.id ? t.editTrack : t.newTrack}</h2>

        <label className="field">
          <span>{t.title}</span>
          <input
            value={draft.title}
            maxLength={120}
            required={!draft.defaultTitle}
            placeholder={draft.defaultTitle}
            onChange={(e) => set({ title: e.target.value })}
          />
        </label>

        <fieldset className="field">
          <legend>{t.color}</legend>
          <div className="swatches" role="group" aria-label={t.color}>
            {COLORS.map((color, i) => (
              <button
                type="button"
                key={color}
                className="swatch"
                style={{ background: color }}
                aria-label={t.colorNames[i]}
                aria-pressed={draft.color === color}
                onClick={() => set({ color })}
              />
            ))}
          </div>
        </fieldset>

        <label className="field">
          <span>{t.material}</span>
          <select
            value={draft.material}
            onChange={(e) => {
              // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the options are the keys of `materials`
              const material = e.target.value as Material;
              const c = getCurriculum(curriculumOf(material));
              set({ material, section: c?.sections[0]?.name ?? '', unitInSection: '1', onlySection: false });
            }}
          >
            {materials.map(([k, label]) => (
              <option key={k} value={k}>
                {label}
              </option>
            ))}
          </select>
        </label>

        {draft.material === 'cycle' && (
          <label className="field">
            <span>{t.cycle}</span>
            <select
              value={draft.cycle}
              // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the options are FIXED_CYCLES
              onChange={(e) => set({ cycle: e.target.value as FixedCycle })}
            >
              {FIXED_CYCLES.map((c) => (
                <option key={c} value={c}>
                  {cycles[c]}
                </option>
              ))}
            </select>
          </label>
        )}

        {curriculum && (
          <div className="row">
            <label className="field">
              <span>{t.startAt}</span>
              <select value={draft.section} onChange={(e) => set({ section: e.target.value, unitInSection: '1' })}>
                {curriculum.sections.map((x) => (
                  <option key={x.name} value={x.name}>
                    {sectionName(curriculumOf(draft.material), x.name, locale)}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>{t.whereUpTo}</span>
              <select value={draft.unitInSection} onChange={(e) => set({ unitInSection: e.target.value })}>
                {curriculum.units
                  .slice(sectionStart - 1, sectionStart - 1 + sectionCount)
                  .map((u, i) => (
                    <option key={u.ref} value={String(i + 1)}>
                      {locale === 'he' ? u.refHe : u.ref}
                    </option>
                  ))}
              </select>
            </label>
            <label className="field">
              <span>{t.perSession}</span>
              <input
                type="number"
                min={1}
                max={100}
                value={draft.unitsPerSession}
                onChange={(e) => set({ unitsPerSession: e.target.value })}
              />
            </label>
          </div>
        )}
        {curriculum && (
          <label className="choice">
            <input type="checkbox" checked={draft.onlySection} onChange={(e) => set({ onlySection: e.target.checked })} />{' '}
            {draft.material === 'tanakh' ? t.onlyBook : draft.material === 'rambam' || draft.material === 'shulchanArukh' ? t.onlyPart : t.onlySection}
          </label>
        )}

        {draft.material === 'units' && !draft.judaism && (
          <div className="days" role="group" aria-label={t.unitSuggestions}>
            {[t.unitPage, t.unitChapter, t.unitLesson, t.unitTopic, t.unitExercise, t.unitEpisode].map((name) => (
              <button type="button" key={name} className="day-toggle" aria-pressed={draft.unitLabel === name} onClick={() => set({ unitLabel: name })}>
                {name}
              </button>
            ))}
          </div>
        )}
        {draft.material === 'units' && (
          <div className="row">
            <label className="field">
              <span>{t.unitLabel}</span>
              <input
                value={draft.unitLabel}
                maxLength={40}
                placeholder={draft.judaism ? t.unitLabelHint : t.unitLabelHintGeneral}
                onChange={(e) => set({ unitLabel: e.target.value })}
              />
            </label>
            <label className="field">
              <span>{t.startUnit}</span>
              <input type="number" min={1} value={draft.startUnit} onChange={(e) => set({ startUnit: e.target.value })} />
            </label>
            <label className="field">
              <span>{t.perSession}</span>
              <input
                type="number"
                min={1}
                max={100}
                value={draft.unitsPerSession}
                onChange={(e) => set({ unitsPerSession: e.target.value })}
              />
            </label>
            <label className="field">
              <span>{t.totalUnits}</span>
              <input type="number" min={1} value={draft.totalUnits} onChange={(e) => set({ totalUnits: e.target.value })} />
            </label>
          </div>
        )}

        {draft.material === 'units' && (draft.totalUnits.trim() || draft.goal === 'exam' || draft.finishBy) && (
          <label className="field narrow">
            <span>{draft.goal === 'exam' ? t.examDate : t.finishBy}</span>
            <input type="date" min={draft.startDate} value={draft.finishBy} onChange={(e) => set({ finishBy: e.target.value })} />
            {typeof finishPace(draft) === 'number' && <small className="muted">{t.paceHint(finishPace(draft) ?? 0)}</small>}
          </label>
        )}

        <fieldset className="field">
          <legend>{t.when}</legend>
          <div className="presets" role="group" aria-label={t.when}>
            {whens.map(([k, label]) => (
              <button type="button" key={k} className="preset" aria-pressed={draft.when === k} onClick={() => set({ when: k })}>
                {label}
              </button>
            ))}
          </div>
        </fieldset>

        {draft.when === 'weekly' && (
          <div className="days" role="group" aria-label={t.whenWeekly}>
            {dayNames.map((name, i) => (
              <button
                type="button"
                // oxlint-disable-next-line react/no-array-index-key -- a fixed list of weekdays; the index is the weekday number
                key={i}
                className="day-toggle"
                aria-pressed={draft.daysOfWeek.includes(i)}
                onClick={() => set({ daysOfWeek: toggle(draft.daysOfWeek, i) })}
              >
                {name}
              </button>
            ))}
          </div>
        )}
        {draft.when === 'monthly' && (
          <label className="field narrow">
            <span>{t.monthOf}</span>
            <select
              value={draft.monthCalendar}
              // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the two options below are the two calendars
              onChange={(e) => set({ monthCalendar: e.target.value as Draft['monthCalendar'] })}
            >
              <option value="gregorian">{t.monthGregorian}</option>
              <option value="hebrew">{t.monthHebrew}</option>
            </select>
          </label>
        )}
        {draft.when === 'monthly' && (
          <div className="days month-days" role="group" aria-label={t.whenMonthly}>
            {Array.from({ length: draft.monthCalendar === 'hebrew' ? 30 : 31 }, (_, i) => i + 1).map((d) => (
              <button
                type="button"
                key={d}
                className="day-toggle"
                aria-pressed={draft.daysOfMonth.includes(d)}
                onClick={() => set({ daysOfMonth: toggle(draft.daysOfMonth, d) })}
              >
                {draft.monthCalendar === 'hebrew' && locale === 'he' ? gematriya(d) : d}
              </button>
            ))}
          </div>
        )}
        {flexible && (
          <label className="field narrow">
            <span>{draft.when === 'perWeek' ? t.timesPerWeek : t.timesPerMonth}</span>
            <input
              type="number"
              min={1}
              max={draft.when === 'perWeek' ? 7 : 31}
              value={draft.times}
              onChange={(e) => set({ times: e.target.value })}
            />
          </label>
        )}

        {draft.material !== 'cycle' && (
          <label className="field narrow">
            <span>{t.startDate}</span>
            <input type="date" required value={draft.startDate} onChange={(e) => set({ startDate: e.target.value })} />
          </label>
        )}

        <label className="field narrow">
          <span>{t.minutesPerSession}</span>
          <input type="number" min={1} max={600} value={draft.sessionMinutes} onChange={(e) => set({ sessionMinutes: e.target.value })} />
        </label>

        <label className="field">
          <span>{t.timeOfDay}</span>
          <select value={draft.timed ? 'fixed' : 'any'} onChange={(e) => set({ timed: e.target.value === 'fixed' })}>
            <option value="any">{t.timeAny}</option>
            <option value="fixed">{t.timeFixed}</option>
          </select>
        </label>
        {draft.timed && (
          <>
            <div className="row times">
              <label className="field">
                <span>{t.timeFrom}</span>
                <input type="time" required value={draft.timeStart} onChange={(e) => set({ timeStart: e.target.value })} />
              </label>
              <label className="field">
                <span>{t.timeTo}</span>
                <input type="time" value={draft.timeEnd} onChange={(e) => set({ timeEnd: e.target.value })} />
              </label>
            </div>
            <label className="choice">
              <input type="checkbox" checked={draft.remindAtStart} onChange={(e) => set({ remindAtStart: e.target.checked })} />{' '}
              {t.remindAtStart}
            </label>
          </>
        )}

        {sequential && !flexible && (
          <fieldset className="field">
            <legend>{t.pacing}</legend>
            <div className="choices column">
              <label>
                <input type="radio" checked={draft.advance === 'completion'} onChange={() => set({ advance: 'completion' })} />{' '}
                {t.paceCompletion}
              </label>
              <label>
                <input type="radio" checked={draft.advance === 'calendar'} onChange={() => set({ advance: 'calendar' })} />{' '}
                {t.paceCalendar}
              </label>
            </div>
          </fieldset>
        )}

        {hasBuiltin ? (
          <label className="choice">
            <input type="checkbox" checked={draft.builtinLink} onChange={(e) => set({ builtinLink: e.target.checked })} />{' '}
            {t.linkBuiltinGeneric}
          </label>
        ) : (
          <label className="field">
            <span>{t.linkTemplate}</span>
            <input
              type="url"
              dir="ltr"
              value={draft.urlTemplate}
              placeholder="https://"
              onChange={(e) => set({ urlTemplate: e.target.value })}
            />
            <LinkVariableButtons variables={LINK_VARIABLES} onAdd={(token) => set({ urlTemplate: draft.urlTemplate + token })} />
          </label>
        )}

        <fieldset className="field">
          <legend>{t.extraLinks}</legend>
          {draft.extraLinks.map((l, i) => (
            <div className="extra-link" key={l.key}>
              <input
                value={l.label}
                maxLength={40}
                placeholder={t.linkName}
                aria-label={t.linkName}
                onChange={(e) => set({ extraLinks: draft.extraLinks.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)) })}
              />
              <input
                type="url"
                dir="ltr"
                value={l.urlTemplate}
                placeholder="https://"
                aria-label={t.linkUrl}
                onChange={(e) =>
                  set({ extraLinks: draft.extraLinks.map((x, j) => (j === i ? { ...x, urlTemplate: e.target.value } : x)) })
                }
              />
              <LinkVariableButtons
                variables={[...LINK_VARIABLES, 'ref']}
                onAdd={(token) => set({ extraLinks: draft.extraLinks.map((x, j) => (j === i ? { ...x, urlTemplate: x.urlTemplate + token } : x)) })}
              />
              <button type="button" className="btn" onClick={() => set({ extraLinks: draft.extraLinks.filter((_, j) => j !== i) })}>
                {t.remove}
              </button>
            </div>
          ))}
          {draft.extraLinks.length < 5 && (
            <button type="button" className="btn" onClick={() => set({ extraLinks: [...draft.extraLinks, { key: crypto.randomUUID(), label: '', urlTemplate: '' }] })}>
              {t.addLink}
            </button>
          )}
          <small className="muted">{t.extraLinksHint}</small>
        </fieldset>

        <label className="field">
          <span>{t.notes}</span>
          <textarea rows={2} maxLength={500} value={draft.notes} onChange={(e) => set({ notes: e.target.value })} />
        </label>

        <fieldset className="field">
          <legend>{t.reminders}</legend>
          {draft.reminders.map((r, i) => (
            <div className="reminder" key={r.id}>
              <input
                type="time"
                required
                value={r.time}
                aria-label={t.reminders}
                onChange={(e) =>
                  set({ reminders: draft.reminders.map((x, j) => (j === i ? { ...x, time: e.target.value } : x)) })
                }
              />
              <label>
                <input
                  type="checkbox"
                  checked={r.onlyIfNotDone}
                  onChange={(e) =>
                    set({ reminders: draft.reminders.map((x, j) => (j === i ? { ...x, onlyIfNotDone: e.target.checked } : x)) })
                  }
                />{' '}
                {t.onlyIfNotDone}
              </label>
              <WeekdayPicker
                selected={r.days ?? []}
                onChange={(days) => set({ reminders: draft.reminders.map((x, j) => (j === i ? withDays(x, days) : x)) })}
              />
              <button type="button" className="btn" onClick={() => set({ reminders: draft.reminders.filter((_, j) => j !== i) })}>
                {t.remove}
              </button>
            </div>
          ))}
          {draft.reminders.length < 10 && (
            <button
              type="button"
              className="btn"
              onClick={() =>
                set({
                  reminders: [...draft.reminders, { id: `r_${crypto.randomUUID().slice(0, 8)}`, time: '20:00', onlyIfNotDone: true }],
                })
              }
            >
              {t.addReminder}
            </button>
          )}
        </fieldset>

        {error && <p className="error" role="alert">{error}</p>}

        <div className="actions">
          <button type="submit" className="btn primary">
            {t.save}
          </button>
          <button type="button" className="btn" onClick={() => { setDraft(null); onCancel?.(); }}>
            {t.cancel}
          </button>
          {draft.id && (
            <button type="button" className="btn danger" onClick={() => void remove()}>
              {t.delete}
            </button>
          )}
        </div>
      </form>
    );
  }

  return (
    <section className="stack">
      <div className="list-head">
        <div className="title-with-chip">
          <h2>{t.navTracks}</h2>
          {tracks.length > 0 && <span className="chip">{t.activeTracks(tracks.length)}</span>}
        </div>
        <button className="btn primary" onClick={() => setPicking(true)}>
          {t.newTrack}
        </button>
      </div>
      {duplicateCount > 0 && (
        <div className="notice" role="status">
          <p>{t.duplicatesFound(duplicateCount)}</p>
          <button className="btn primary" onClick={() => void mergeDuplicates()}>
            {t.mergeDuplicates}
          </button>
          {mergeError && <p className="error" role="alert">{mergeError}</p>}
        </div>
      )}
      {undoable && (
        <p className="muted" role="status">
          {t.trackDeleted(undoable.title)}{' '}
          <button
            className="session-link"
            onClick={() => {
              void repo.restoreTrack(undoable.id);
              setUndoable(null);
            }}
          >
            {t.undo}
          </button>
        </p>
      )}
      {tracks.length === 0 ? (
        <div className="card">
          <p className="empty">{t.noTracksYet}</p>
        </div>
      ) : (
        <ul className="track-list">
          {tracks.map((tr) => {
            const current = repo.session(tr, todayIso);
            const times = tr.reminders.map((r) => r.time).sort().join(', ');
            return (
              <li key={tr.id} style={{ '--track': tr.color }}>
                <div className="track-text">
                  <span className="chip schedule-chip">{describeSchedule(tr.schedule, t, cycles, locale)}</span>
                  <span className="session-title">{tr.title}</span>
                  {current && (
                    <span className="current-unit">
                      <span className="eyebrow">{t.currentUnit}</span>
                      <span className="unit">{(locale === 'he' && current.labelHe) || current.label}</span>
                    </span>
                  )}
                  {times && <span className="chip">{t.reminderChip(times)}</span>}
                  {tr.sessionMinutes && <span className="chip">{t.minutesChip(tr.sessionMinutes)}</span>}
                  {tr.goal && <span className="chip">{t.goalCountdown(tr.goal.kind, diffDays(tr.goal.date, todayIso))}</span>}
                  {tr.notes && <span className="muted small">{tr.notes}</span>}
                </div>
                <button className="more-btn" aria-label={`${t.edit}: ${tr.title}`} onClick={() => setDraft(withJudaism(toDraft(tr)))}>
                  <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M4 20h4L19 9l-4-4L4 16v4zM13.5 6.5l4 4" />
                  </svg>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

const LINK_VARIABLES = ['date', 'sessionIndex', 'firstUnit', 'lastUnit'] as const;
type LinkVariable = (typeof LINK_VARIABLES)[number] | 'ref';

/** Buttons that add what changes from day to day to a link, so nobody types the braces. */
function LinkVariableButtons({ variables, onAdd }: { variables: readonly LinkVariable[]; onAdd: (token: string) => void }) {
  const { t } = useLocale();
  const label: Record<LinkVariable, string> = {
    date: t.linkVarDate,
    sessionIndex: t.linkVarSession,
    firstUnit: t.linkVarFirstUnit,
    lastUnit: t.linkVarLastUnit,
    ref: t.linkVarRef,
  };
  return (
    <div className="actions tight" role="group" aria-label={t.linkVarsTitle}>
      <small className="muted">{t.linkVarsTitle}</small>
      {variables.map((v) => (
        <button key={v} type="button" className="session-link" onClick={() => onAdd(`{${v}}`)}>
          {label[v]}
        </button>
      ))}
    </div>
  );
}
