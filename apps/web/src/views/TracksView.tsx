import {
  isInvalidDataError,
  FIXED_CYCLES,
  diffDays,
  findDuplicateTracks,
  getCurriculum,
  mergeDuplicateTracks,
  changesFrom,
  planToEdit,
  replan,
  reviewVolumes,
  scheduleSchema,
  MAX_LINK_LENGTH,
  safe,
  recurrenceOf,
  trackFromProposal,
  unitsPerSessionToFinish,
  toISODate,
  type FixedCycle,
  type ReminderRule,
  type StudyTrack,
  type TrackInput,
  type TrackProposal,
  type UnsavedTrack,
} from '@kavanu/core';
import { useState } from 'react';
import { useGroups, useLocale, useRepo, useServices } from '../context';
import { useBackLayer } from '../backLayers';
import { useConfirm } from '../confirm';
import { describeSchedule } from '../describe';
import { sectionName, suggestionsFor, textName, type Pick } from '../materialSearch';
import { describeError } from '../errors';
import { ensurePermission } from '../platform/notifications';
import { AiTrackPanel } from './AiTrackPanel';
import { ReminderOrCalendar } from './ReminderOrCalendar';
import { MoreOptionsSummary } from './MoreOptionsSummary';
import { AT_START, SAME_DAY_UNITS, isAtStart, leadMinutes, minutesBefore, minutesBetween, minutesToLead } from '../reminderLead';
import { DateInput } from './DateInput';
import { ReviewsFields, reviewsSchedule, reviewsValue, type ReviewsValue } from './ReviewsFields';
import { LeadPicker } from './LeadPicker';
import { Icon } from './Icon';
import { WeekdayPicker } from './WeekdayPicker';
import { savedHours } from '../savedHours';
import { CATEGORIES, curriculumOf, type Category, type Material, type Preset } from '../presets';
import { TimeField } from './TimeField';
import { WhenFields } from './WhenFields';
import { dayStartsToStore, int, recurrenceFromWhen, whenFromRecurrence, type WhenKind, type WhenValue } from '../when';

const DEFAULT_COLOR = '#27408b';
export const COLORS = ['#3f4eb5', '#256858', '#1d69a6', '#436a3e', '#c05621', '#6f4299', '#b83232', '#8c4d28'];

/** The rule with its weekdays replaced; no days is stored as absent, not as an empty list. */
function withDays({ days: _previous, ...rule }: ReminderRule, days: readonly number[]): ReminderRule {
  return days.length ? { ...rule, days: [...days] } : rule;
}

/** The repeats a track can have. */
const WHENS: readonly WhenKind[] = ['daily', 'weekly', 'monthly', 'perWeek', 'perMonth'];

interface Draft extends WhenValue, ReviewsValue {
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
  /** The last unit to study, where that is not the end of `section`: a part taken in a group can stop anywhere. */
  until: string;
  /** Form only: the day a change to a track already under way takes effect, from which its pace is worked out. */
  changesFrom: string;
  unitLabel: string;
  startUnit: string;
  unitsPerSession: string;
  totalUnits: string;
  /** Form only: a date to get through the units by, which sets how many to take per session. */
  finishBy: string;
  goal: 'finish' | 'exam';
  sessionMinutes: string;
  advance: 'calendar' | 'completion';
  builtinLink: boolean;
  urlTemplate: string;
  notes: string;
  remindAtStart: boolean;
  /** Minutes before the session that its reminder comes. */
  remindLead: number;
  /** Form only, in a browser: open the calendar once the track is saved. */
  addToCalendar: boolean;
  /** `key` exists only in the form, to keep each row's identity while rows are removed. */
  extraLinks: { key: string; label: string; urlTemplate: string }[];
  /** The named units of a track that has its own list of them, such as a learning path. */
  steps: { key: string; title: string; url: string }[];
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
    until: '',
    startDate: toISODate(new Date()),
    reviewsFrom: 'shared',
    reviewsTractate: reviewVolumes()[0]?.sections[0]?.name ?? '',
    joinedOn: '',
    changesFrom: '',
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
    perDay: false,
    dayStarts: {},
    advance: 'completion',
    builtinLink: true,
    urlTemplate: '',
    notes: '',
    timed: false,
    timeStart: '20:00',
    remindAtStart: true,
    remindLead: 0,
    addToCalendar: true,
    extraLinks: [],
    steps: [],
    reminders: [],
  };
}

/** A track already made: Jewish study if it follows a cycle, the Talmud or the Mishnah, or numbered units read from Sefaria. */
function isJudaism(d: Draft): boolean {
  return (d.material !== 'units' && d.material !== 'none') || d.urlTemplate.includes('sefaria.org');
}

/** `doneDates` are those of a saved track: its form shows the unit it is up to now, not the one it began with. */
function toDraft(t: UnsavedTrack & { id?: string }, doneDates: readonly string[] = []): Draft {
  const d = blankDraft(0);
  if (t.id) d.id = t.id;
  d.title = t.title;
  d.color = t.color;
  d.reminders = t.reminders.filter((r) => !isAtStart(r));
  d.timed = !!t.time;
  if (t.time) {
    d.timeStart = t.time.start;
    d.perDay = t.time.dayStarts !== undefined;
    d.dayStarts = { ...t.time.dayStarts };
    const atStart = t.reminders.find(isAtStart);
    d.remindAtStart = atStart !== undefined;
    // A weekday's own reminder carries that day's start in its id.
    if (atStart) d.remindLead = minutesBetween(atStart.time, atStart.id.slice(AT_START.length + 1) || t.time.start);
  }
  d.extraLinks = (t.extraLinks ?? []).map((l) => ({ ...l, key: crypto.randomUUID() }));
  d.steps = (t.steps ?? []).map((s) => ({ key: crypto.randomUUID(), title: s.title, url: s.url ?? '' }));
  d.notes = t.notes ?? '';
  d.sessionMinutes = t.sessionMinutes ? String(t.sessionMinutes) : '';
  if (t.goal) {
    d.finishBy = t.goal.date;
    d.goal = t.goal.kind;
  }
  d.builtinLink = t.link.provider === 'builtin';
  d.urlTemplate = t.link.provider === 'template' ? t.link.urlTemplate : '';

  Object.assign(d, whenFromRecurrence(recurrenceOf(t.schedule)), { when: whenFromRecurrence(recurrenceOf(t.schedule)).when });

  const s = t.schedule;
  if (s.kind === 'fixedCycle') {
    d.material = 'cycle';
    d.cycle = s.cycle;
    return d;
  }
  if (s.kind === 'talmudReviews') return Object.assign(d, { material: 'reviews' }, reviewsValue(s));
  if (s.kind === 'freeform') {
    d.startDate = s.startDate;
    d.material = 'none';
    return d;
  }
  const today = toISODate(new Date());
  const plan = t.id ? planToEdit(s, doneDates, today) : s;
  d.startDate = plan.startDate;
  if (t.id) d.changesFrom = changesFrom(doneDates, today);
  d.advance = s.advance;
  d.unitsPerSession = String(s.unitsPerSession);
  const curriculum = getCurriculum(s.curriculum);
  if (curriculum && s.curriculum !== 'custom') {
    d.material = s.curriculum;
    // A finished track is one past its end; the form stays on the last unit.
    const unit = Math.min(plan.startUnit, s.totalUnits ?? Infinity, curriculum.units.length);
    const section = curriculum.sections.find((x) => unit >= x.start && unit < x.start + x.count);
    d.section = section?.name ?? '';
    d.unitInSection = section ? String(unit - section.start + 1) : '1';
    d.onlySection = !!section && s.totalUnits === section.start + section.count - 1;
    d.until = s.totalUnits !== undefined && !d.onlySection ? String(s.totalUnits) : '';
  } else {
    d.material = 'units';
    d.unitLabel = s.unitLabel;
    d.startUnit = String(Math.min(plan.startUnit, s.totalUnits ?? Infinity));
    d.totalUnits = s.totalUnits ? String(s.totalUnits) : '';
  }
  return d;
}

// Optional fields stay folded away unless the track already uses one of them.
const hasMoreFields = (d: Draft, withReminders: boolean): boolean =>
  Boolean(d.sessionMinutes.trim() || d.urlTemplate.trim() || d.extraLinks.length || d.notes.trim() || (withReminders && d.reminders.length));

/** A number of times a week or month, on no fixed days. */
const isFlexible = (d: Draft): boolean => d.when === 'perWeek' || d.when === 'perMonth';

const withJudaism = (d: Draft): Draft => ({ ...d, judaism: isJudaism(d) });

const toRecurrence = recurrenceFromWhen;

/** The first day a pace is counted from: the start of a track, or the day a change to it takes effect. */
const paceFrom = (d: Draft): string => (d.changesFrom > d.startDate ? d.changesFrom : d.startDate);

/**
 * Units per session that finish the material by the chosen date: undefined when the form has no such
 * goal (it needs numbered units, a total and a date), null when no session falls before that date.
 */
function finishPace(d: Draft): number | null | undefined {
  if (d.material !== 'units' || !d.finishBy || !d.totalUnits.trim()) return undefined;
  const remaining = int(d.totalUnits, 1) - int(d.startUnit, 1) + 1;
  return remaining < 1 ? undefined : unitsPerSessionToFinish(remaining, toRecurrence(d), paceFrom(d), d.finishBy);
}

/**
 * What a browser saves as the reminders of a track, which it neither shows nor offers: the ones it already has, for the
 * person's Android app. Only those tied to the start of the study follow it, when this edit moves it.
 */
function keptReminders(track: StudyTrack | undefined, opened: Draft | null, d: Draft): ReminderRule[] {
  if (!track || !opened || !track.reminders.some(isAtStart)) return [...(track?.reminders ?? [])];
  const moved = JSON.stringify(startsOf(opened)) !== JSON.stringify(startsOf(d));
  return moved ? startsOf(d).concat(d.reminders) : [...track.reminders];
}

/** The reminders tied to the start of the study, as the form has it: none for a study at any time of day. */
const startsOf = (d: Draft): ReminderRule[] => (d.timed && d.remindAtStart ? startReminders(d) : []);

/** One reminder at the usual start, and one per weekday that starts at its own time, so that day is reminded at its own time. */
function startReminders(d: Draft): ReminderRule[] {
  const own = dayStartsToStore(d) ?? {};
  const ownDays = Object.keys(own).map(Number);
  const usual = ownDays.length > 0 ? d.daysOfWeek.filter((x) => !ownDays.includes(x)) : [];
  const byTime = new Map<string, number[]>();
  for (const [day, start] of Object.entries(own)) byTime.set(start, [...(byTime.get(start) ?? []), Number(day)]);
  return [
    ...(ownDays.length === 0 || usual.length > 0 ? [withDays({ id: AT_START, time: minutesBefore(d.timeStart, d.remindLead), onlyIfNotDone: true }, usual)] : []),
    ...[...byTime].map(([start, days]) => withDays({ id: `${AT_START}:${start}`, time: minutesBefore(start, d.remindLead), onlyIfNotDone: true }, days)),
  ];
}

function toInput(d: Draft): TrackInput {
  const recurrence = toRecurrence(d);
  const flexible = recurrence.type === 'flexible';
  const template = d.urlTemplate.trim();
  const hasBuiltin = d.material === 'cycle' || d.material === 'reviews' || curriculumOf(d.material) !== 'custom';
  const extra = d.extraLinks
    .map((l) => ({ label: l.label.trim(), urlTemplate: l.urlTemplate.trim() }))
    .filter((l) => l.label && l.urlTemplate);

  let schedule: TrackInput['schedule'];
  if (d.material === 'cycle') {
    schedule = { kind: 'fixedCycle', cycle: d.cycle, ...(recurrence.type === 'daily' ? {} : { recurrence }) };
  } else if (d.material === 'reviews') {
    schedule = reviewsSchedule(d, toISODate(new Date()));
  } else if (d.material === 'none') {
    schedule = { kind: 'freeform', startDate: d.startDate, recurrence };
  } else {
    const curriculum = getCurriculum(curriculumOf(d.material));
    const section = curriculum?.sections.find((x) => x.name === d.section) ?? curriculum?.sections[0];
    const startUnit = section ? section.start + int(d.unitInSection, 1, section.count) - 1 : int(d.startUnit, 1);
    const until = d.until ? int(d.until, 1) : 0;
    schedule = {
      kind: 'sequential',
      startDate: d.startDate,
      curriculum: curriculumOf(d.material),
      unitLabel: curriculum ? '' : d.unitLabel.trim(),
      startUnit,
      unitsPerSession: int(String(finishPace(d) ?? d.unitsPerSession), 1, 100),
      ...(section
        ? d.onlySection
          ? { totalUnits: section.start + section.count - 1 }
          : until >= startUnit
            ? { totalUnits: until }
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
      ...startsOf(d),
      ...d.reminders,
    ],
    ...(d.notes.trim() ? { notes: d.notes.trim() } : {}),
    ...(d.sessionMinutes.trim() ? { sessionMinutes: int(d.sessionMinutes, 1, 600) } : {}),
    ...(d.material === 'units' && d.finishBy ? { goal: { date: d.finishBy, kind: d.goal } } : {}),
    ...(d.timed ? { time: { start: d.timeStart, ...(dayStartsToStore(d) ? { dayStarts: dayStartsToStore(d) } : {}) } } : {}),
    ...(extra.length ? { extraLinks: extra } : {}),
    ...(d.steps.length ? { steps: d.steps.map((s) => ({ title: s.title.trim(), ...(s.url.trim() ? { url: s.url.trim() } : {}) })) } : {}),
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

/** What a saved track studies after its form was edited: what was studied so far stays as it was. */
function editedSchedule(track: StudyTrack, opened: Draft, edited: TrackInput['schedule'], doneDates: readonly string[]): TrackInput['schedule'] {
  const before = scheduleSchema.parse(toInput(opened).schedule);
  const after = scheduleSchema.parse(edited);
  if (track.schedule.kind !== 'sequential' || before.kind !== 'sequential' || after.kind !== 'sequential') return edited;
  return replan(track.schedule, before, after, doneDates, toISODate(new Date()));
}

interface TracksViewProps {
  /** Start at the chooser of a new track, as when it is opened from a group form or for the first track. */
  startNew?: boolean;
  /** Hand the new track back instead of staying here. */
  onSaved?: (trackId: string) => void;
  onCancel?: () => void;
}

export function TracksView({ startNew = false, onSaved, onCancel }: TracksViewProps = {}) {
  const confirm = useConfirm();
  const { notifier, replanReminders } = useServices();
  const repo = useRepo();
  const groups = useGroups();
  const { locale, t, cycles } = useLocale();
  const tracks = repo.tracks().filter((x) => !x.archived);
  const archived = repo.tracks().filter((x) => x.archived);
  const [picking, setPicking] = useState(startNew);
  /** Within the chooser: describing the track to an AI model instead of choosing it. */
  const [asking, setAsking] = useState(false);
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<Category | null>(null);
  const [groupIndex, setGroupIndex] = useState(0);
  const [draft, setDraft] = useState<Draft | null>(null);
  /** The form as it opened, to tell whether anything was typed in it. */
  const [opened, setOpened] = useState<Draft | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [mergeError, setMergeError] = useState<string | null>(null);
  /** The track just deleted, until the person deletes another or leaves this screen: one tap brings it back. */
  const [calendarFor, setCalendarFor] = useState<StudyTrack | null>(null);
  const [undoable, setUndoable] = useState<{ id: string; title: string } | null>(null);
  const todayIso = toISODate(new Date());
  const duplicateCount = findDuplicateTracks(repo).reduce((n, set) => n + set.extras.length, 0);

  const mergeDuplicates = async () => {
    if (!(await confirm(t.confirmMergeDuplicates))) return;
    setMergeError(null);
    try {
      await mergeDuplicateTracks(repo);
    } catch (err) {
      setMergeError(describeError(err, t));
    }
  };

  const openDraft = (d: Draft) => {
    setDraft(d);
    setOpened(d);
  };
  const closePicker = () => {
    setPicking(false);
    setAsking(false);
    setCategory(null);
    setQuery('');
  };
  // In a sheet the sheet itself answers Back; here it goes one step back, and asks before dropping what was typed.
  useBackLayer(!onCancel && (picking || draft !== null), () => {
    if (picking && asking) return setAsking(false);
    if (picking) return category ? setCategory(null) : closePicker();
    if (JSON.stringify(draft) === JSON.stringify(opened)) return setDraft(null);
    void confirm(t.confirmDropForm, { confirmLabel: t.dropForm }).then((drop) => drop && setDraft(null));
  });

  const set = (patch: Partial<Draft>) => setDraft((d) => (d ? { ...d, ...patch } : d));

  const startFrom = (p: Preset) => {
    const d = blankDraft(tracks.length);
    d.material = p.material;
    d.judaism = category?.key === 'judaism';
    d.defaultTitle = p.key === 'custom' || p.key === 'language' ? '' : (p.label?.(t) ?? (p.cycle ? cycles[p.cycle] : ''));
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
    openDraft(d);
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
    } else if (pick.kind === 'reviews') {
      d.material = 'reviews';
      d.defaultTitle = t.pReviews;
    } else {
      const { curriculum, section } = pick.ref;
      d.material = curriculum;
      d.section = section ?? getCurriculum(curriculum)?.sections[0]?.name ?? '';
      // Someone who looked for one tractate or book means to study that one.
      d.onlySection = section !== undefined;
      d.defaultTitle = section === undefined ? textName(curriculum, locale, t) : sectionName(curriculum, section, locale);
    }
    openDraft(d);
    setPicking(false);
    setCategory(null);
    setQuery('');
  };

  const startFromProposal = (proposal: TrackProposal) => {
    const color = blankDraft(tracks.length).color;
    const d = withJudaism(toDraft(trackFromProposal(proposal, { today: todayIso, color })));
    setDraft({ ...d, remindAtStart: true });
    // Nothing of it is saved yet, so going back asks first, as for a form the person filled in.
    setOpened(null);
    closePicker();
  };

  const startNamed = (name: string) => {
    const d = blankDraft(tracks.length);
    d.title = name;
    openDraft(d);
    setPicking(false);
    setQuery('');
  };

  /** In a browser the calendar does the reminding, so the form of a study at a fixed time offers it; a group form asks about the calendar by itself. */
  const offersCalendar = (d: Draft) => !notifier && !onSaved && d.timed && !isFlexible(d);

  const save = async () => {
    if (!draft) return;
    try {
      if (finishPace(draft) === null) return setError(t.errPace);
      const track = draft.id ? repo.track(draft.id) : undefined;
      const input = notifier ? toInput(draft) : { ...toInput(draft), reminders: keptReminders(track, opened, draft) };
      if (!input.title) return setError(t.errTitleRequired);
      // Asked while the tap still counts as the person's own action; the track is saved whatever they answer.
      if (notifier && input.reminders.length) void ensurePermission(notifier).then(replanReminders);
      const saved = await repo.saveTrack(track && opened ? { ...input, schedule: editedSchedule(track, opened, input.schedule, repo.doneDates(track.id)) } : input);
      setDraft(null);
      setError(null);
      if (offersCalendar(draft) && draft.addToCalendar) setCalendarFor(saved);
      onSaved?.(saved.id);
    } catch (err) {
      // A form value the track schema refuses; the raw validation text means nothing to the reader.
      setError(isInvalidDataError(err) ? t.errTrackInvalid : describeError(err, t));
    }
  };

  const archive = async () => {
    if (!draft?.id) return;
    await repo.setArchived(draft.id, true);
    setDraft(null);
  };

  const remove = async () => {
    if (!draft?.id) return;
    // A group follows a track of each member's; deleting it leaves the group running without new days.
    const id = draft.id;
    const groupNames = (groups?.groups() ?? []).filter((g) => repo.memberships()[g.id]?.trackId === id).map((g) => g.name);
    const taken = groups?.groupsDividedBy(id) ?? [];
    const question = groupNames.length ? t.confirmDeleteGrouped(groupNames.join(', ')) : taken.length ? t.confirmDeleteTaken(taken.join(', ')) : t.confirmDelete;
    if (!(await confirm(question, { confirmLabel: t.delete }))) return;
    await repo.deleteTrack(draft.id);
    setUndoable({ id, title: draft.title });
    setDraft(null);
  };

  if (picking) {
    const presets = category?.groups ? (category.groups[groupIndex]?.presets ?? []) : (category?.presets ?? []);
    return (
      <section className="card">
        <div className="list-head">
          <h2>{asking ? t.aiTitle : category ? category.title(t) : t.chooseCategory}</h2>
          <div className="month-nav">
            {(category || asking) && (
              <button className="btn" onClick={() => (asking ? setAsking(false) : setCategory(null))}>
                {t.back}
              </button>
            )}
            {/* Inside a sheet, the sheet's own Close button does this. */}
            {!onCancel && !asking && (
              <button className="btn" onClick={closePicker}>
                <Icon name="close" />
                {t.cancel}
              </button>
            )}
          </div>
        </div>
        {asking && <AiTrackPanel onProposal={startFromProposal} />}
        {!asking && !category && !query.trim() && (
          <button type="button" className="row-btn ai-entry" onClick={() => setAsking(true)}>
            <Icon name="spark" />
            {t.aiTitle}
          </button>
        )}
        {!asking && !category && (
          <div className="search">
            <label className="field">
              <span>{t.searchLabel}</span>
              <input type="search" value={query} maxLength={120} placeholder={t.searchHint} onChange={(e) => setQuery(e.target.value)} />
            </label>
            {query.trim() && (
              <ul className="suggestions" aria-label={t.suggestions}>
                {suggestionsFor(query, locale, t).map((s) => (
                  <li key={s.pick.kind === 'cycle' ? s.pick.cycle : s.pick.kind === 'reviews' ? 'reviews' : `${s.pick.ref.curriculum}/${s.pick.ref.section ?? ''}`}>
                    <button type="button" className="preset" onClick={() => startFromPick(s.pick)}>
                      {s.label} <small className="muted">{s.pick.kind === 'cycle' ? t.kindCycle : s.pick.kind === 'reviews' ? t.whenDaily : t.kindOwnPace}</small>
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
        {asking || (!category && query.trim()) ? null : !category ? (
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
                  {p.label?.(t) ?? (p.cycle ? cycles[p.cycle] : undefined)}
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
    const flexible = isFlexible(draft);
    /** A new track with its own list of steps: the list says what is studied, so there is no material to choose. */
    const listed = !draft.id && draft.steps.length > 0;
    const sequential = draft.material !== 'cycle' && draft.material !== 'reviews' && draft.material !== 'none';
    const hasBuiltin = draft.material === 'cycle' || draft.material === 'reviews' || !!curriculum;
    const chosenSection = curriculum?.sections.find((x) => x.name === draft.section) ?? curriculum?.sections[0];
    const sectionStart = chosenSection?.start ?? 1;
    const sectionCount = chosenSection?.count ?? 0;
    const untilUnit = draft.until ? curriculum?.units[Number(draft.until) - 1] : undefined;
    const lastUnit = untilUnit && (locale === 'he' ? `${untilUnit.sectionHe} ${untilUnit.refHe}` : `${sectionName(curriculumOf(draft.material), untilUnit.section, locale)} ${untilUnit.ref}`);
    // The Talmud, the Mishnah and the cycles are Jewish study; anything else is numbered units or just counted.
    const materials: [Material, string][] = draft.judaism
      ? [
          ['cycle', t.matCycle],
          ['reviews', t.matReviews],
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
    return (
      <form
        className="card form"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <h2>{draft.id ? t.editTrack : t.newTrack}</h2>
        {opened === null && <div className="notice"><p>{t.aiReview}</p></div>}
        <p className="muted small">{t.requiredNote}</p>

        <section className="form-section">
          <h3>{t.formStudy}</h3>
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

        {!listed && (
        <label className="field">
          <span>{t.material}</span>
          <select
            value={draft.material}
            onChange={(e) => {
              // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the options are the keys of `materials`
              const material = e.target.value as Material;
              const c = getCurriculum(curriculumOf(material));
              set({ material, section: c?.sections[0]?.name ?? '', unitInSection: '1', onlySection: false, until: '', ...(material === 'reviews' ? { when: 'daily' as const } : {}) });
            }}
          >
            {materials.map(([k, label]) => (
              <option key={k} value={k}>
                {label}
              </option>
            ))}
          </select>
        </label>
        )}

        {draft.material === 'reviews' && <ReviewsFields value={draft} onChange={set} today={todayIso} />}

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
              <span>{draft.id ? t.nowIn : t.startAt}</span>
              <select
                value={draft.section}
                onChange={(e) => {
                  const start = curriculum.sections.find((x) => x.name === e.target.value)?.start ?? 1;
                  set({ section: e.target.value, unitInSection: '1', until: Number(draft.until) >= start ? draft.until : '' });
                }}
              >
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
        {curriculum && lastUnit && (
          <label className="choice">
            <input type="checkbox" checked onChange={() => set({ until: '' })} /> {t.onlyUntil(lastUnit)}
          </label>
        )}
        {curriculum && !lastUnit && (
          <label className="choice">
            <input type="checkbox" checked={draft.onlySection} onChange={(e) => set({ onlySection: e.target.checked })} />{' '}
            {draft.material === 'tanakh' ? t.onlyBook : draft.material === 'rambam' || draft.material === 'shulchanArukh' ? t.onlyPart : t.onlySection}
          </label>
        )}

        {draft.steps.length > 0 && (
          <fieldset className="field">
            <legend>{t.steps(draft.steps.length)}</legend>
            {draft.steps.map((s, i) => {
              const setStep = (patch: Partial<Draft['steps'][number]>) => set({ steps: draft.steps.map((x) => (x.key === s.key ? { ...x, ...patch } : x)) });
              const page = safe(s.url.trim());
              return (
                <div className="extra-link" key={s.key}>
                  <input required value={s.title} maxLength={200} aria-label={t.stepName(i + 1)} onChange={(e) => setStep({ title: e.target.value })} />
                  <input type="url" dir="ltr" value={s.url} maxLength={MAX_LINK_LENGTH} placeholder="https://" aria-label={t.stepLink(i + 1)} onChange={(e) => setStep({ url: e.target.value })} />
                  <div className="actions tight">
                    {page && (
                      <a className="btn" href={page} target="_blank" rel="noopener noreferrer" aria-label={t.stepOpen(i + 1)}>
                        <Icon name="link" />
                        {t.stepCheck}
                      </a>
                    )}
                    {/* Days already studied count along the list, so only a new track's list can be shortened. */}
                    {listed && draft.steps.length > 1 && (
                      <button
                        type="button"
                        className="btn"
                        aria-label={t.stepRemove(i + 1)}
                        onClick={() => set({ steps: draft.steps.filter((x) => x.key !== s.key), totalUnits: String(draft.steps.length - 1) })}
                      >
                        <Icon name="trash" />
                        {t.remove}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </fieldset>
        )}

        {draft.material === 'units' && !draft.judaism && !listed && (
          <div className="days" role="group" aria-label={t.unitSuggestions}>
            {[t.unitPage, t.unitChapter, t.unitLesson, t.unitTopic, t.unitExercise, t.unitEpisode].map((name) => (
              <button type="button" key={name} className="day-toggle" aria-pressed={draft.unitLabel === name} onClick={() => set({ unitLabel: name })}>
                {name}
              </button>
            ))}
          </div>
        )}
        {listed && (
          <label className="field narrow">
            <span>{t.perSession}</span>
            <input type="number" min={1} max={100} value={draft.unitsPerSession} onChange={(e) => set({ unitsPerSession: e.target.value })} />
          </label>
        )}
        {draft.material === 'units' && !listed && (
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
              <span>{draft.id ? t.whereUpTo : t.startUnit}</span>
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
            <DateInput min={paceFrom(draft)} value={draft.finishBy} onChange={(e) => set({ finishBy: e.target.value })} />
            {typeof finishPace(draft) === 'number' && <small className="muted">{t.paceHint(finishPace(draft) ?? 0)}</small>}
          </label>
        )}

        </section>

        <section className="form-section">
          <h3>{t.formSchedule}</h3>
        <WhenFields value={draft} onChange={set} kinds={draft.material === 'reviews' ? [] : WHENS} timeOptional hebrewMonths />

        {draft.material !== 'cycle' && draft.material !== 'reviews' && (
          <label className="field narrow">
            <span>{t.startDate}</span>
            <DateInput required value={draft.startDate} onChange={(e) => set({ startDate: e.target.value })} />
          </label>
        )}

        {offersCalendar(draft) && (
          <label className="choice">
            <input type="checkbox" checked={draft.addToCalendar} onChange={(e) => set({ addToCalendar: e.target.checked })} />{' '}
            {t.calendarAfterSave}
          </label>
        )}
        {notifier && draft.timed && !flexible && (
          <label className="choice">
            <input type="checkbox" checked={draft.remindAtStart} onChange={(e) => set({ remindAtStart: e.target.checked })} />{' '}
            {t.remindAtStart}
          </label>
        )}
        {notifier && draft.timed && !flexible && draft.remindAtStart && (
          <>
            <LeadPicker label={t.remindWhen} units={SAME_DAY_UNITS} initial={minutesToLead(draft.remindLead)} onChange={(lead) => set({ remindLead: lead ? leadMinutes(lead) : 0 })} />
            {draft.remindLead > 0 && <p className="muted small" role="status">{t.remindComesAt(minutesBefore(draft.timeStart, draft.remindLead))}</p>}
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

        </section>

        <details className="form-more" ref={(el) => { if (el && !el.dataset.init) { el.dataset.init = "1"; el.open = hasMoreFields(draft, notifier !== null); } }}>
          <MoreOptionsSummary inside={notifier ? t.moreInTrackNative : t.moreInTrack} />
        <label className="field narrow">
          <span>{t.minutesPerSession}</span>
          <input type="number" min={1} max={600} value={draft.sessionMinutes} onChange={(e) => set({ sessionMinutes: e.target.value })} />
        </label>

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
              <button type="button" className="btn" onClick={() => set({ extraLinks: draft.extraLinks.filter((_, j) => j !== i) })}>
                <Icon name="trash" />
                {t.removeExtraLink}
              </button>
            </div>
          ))}
          {draft.extraLinks.length < 5 && (
            <button type="button" className="btn" onClick={() => set({ extraLinks: [...draft.extraLinks, { key: crypto.randomUUID(), label: '', urlTemplate: '' }] })}>
              <Icon name="link" />
              {t.addLink}
            </button>
          )}
          <small className="muted">{t.extraLinksHint}</small>
        </fieldset>

        <label className="field">
          <span>{t.notes}</span>
          <textarea rows={2} maxLength={500} value={draft.notes} onChange={(e) => set({ notes: e.target.value })} />
        </label>

        {notifier && (
          <fieldset className="field">
            <legend>{t.reminders}</legend>
            {draft.reminders.map((r, i) => (
              <div className="reminder" key={r.id}>
                <TimeField
                  label={t.reminders}
                  value={r.time}
                  onChange={(v) => set({ reminders: draft.reminders.map((x, j) => (j === i ? { ...x, time: v } : x)) })}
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
                  <Icon name="trash" />
                  {t.removeReminder}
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
                <Icon name="plus" />
                {t.addReminder}
              </button>
            )}
          </fieldset>
        )}

        </details>

        {error && <p className="error" role="alert">{error}</p>}

        <div className="actions">
          <button type="submit" className="btn primary">
            <Icon name="check" />
            {t.save}
          </button>
          {!onCancel && (
            <button type="button" className="btn" onClick={() => setDraft(null)}>
              <Icon name="close" />
              {t.cancel}
            </button>
          )}
          {draft.id && (
            <button type="button" className="btn" onClick={() => void archive()}>
              {t.archive}
            </button>
          )}
          {draft.id && (
            <button type="button" className="btn danger" onClick={() => void remove()}>
              <Icon name="trash" />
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
        <button className="btn primary" data-intro="new-track" onClick={() => setPicking(true)}>
          <Icon name="plus" />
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
            const times = (notifier ? tr.reminders.map((r) => r.time).sort() : savedHours(tr)).join(', ');
            return (
              <li key={tr.id} style={{ '--track': tr.color }}>
                <div className="track-text">
                  <span className="chip schedule-chip">{describeSchedule(tr.schedule, t, cycles, locale, tr.steps?.length)}</span>
                  <span className="session-title">{tr.title}</span>
                  {current && (
                    <span className="current-unit">
                      <span className="eyebrow">{t.currentUnit}</span>
                      <span className="unit">{(locale === 'he' && current.labelHe) || current.label}</span>
                    </span>
                  )}
                  {notifier && times && <span className="chip">{t.reminderChip(times)}</span>}
                  {tr.sessionMinutes && <span className="chip">{t.minutesChip(tr.sessionMinutes)}</span>}
                  {tr.goal && <span className="chip">{t.goalCountdown(tr.goal.kind, diffDays(tr.goal.date, todayIso))}</span>}
                  {tr.notes && <span className="muted small">{tr.notes}</span>}
                  <button type="button" className="session-link" onClick={() => setCalendarFor(tr)}>
                    <Icon name={notifier ? 'bell' : 'calendar'} />
                    {notifier ? t.remindersAndCalendar : times ? `${t.addToCalendarBtn} · ${times}` : t.addToCalendarBtn}
                  </button>
                </div>
                <button className="more-btn" aria-label={`${t.edit}: ${tr.title}`} onClick={() => openDraft({ ...withJudaism(toDraft(tr, repo.doneDates(tr.id))), addToCalendar: false })}>
                  <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M4 20h4L19 9l-4-4L4 16v4zM13.5 6.5l4 4" />
                  </svg>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {archived.length > 0 && (
        <details className="about">
          <summary>{t.archivedTracks(archived.length)}</summary>
          <p className="muted small">{notifier ? t.archivedHintNative : t.archivedHint}</p>
          <ul className="access-list">
            {archived.map((tr) => (
              <li key={tr.id}>
                <span>{tr.title}</span>
                <button className="btn" aria-label={`${t.unarchive}: ${tr.title}`} onClick={() => void repo.setArchived(tr.id, false)}>
                  {t.unarchive}
                </button>
              </li>
            ))}
          </ul>
        </details>
      )}
      {calendarFor && <ReminderOrCalendar repo={repo} track={calendarFor} date={todayIso} onClose={() => setCalendarFor(null)} />}
    </section>
  );
}
