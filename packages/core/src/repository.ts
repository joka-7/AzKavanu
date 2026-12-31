/* oxlint-disable typescript/no-unsafe-type-assertion -- the documents hold Stamped records. parseDoc fixes each
   document's record shape when it is loaded or merged and every write goes through a typed put(), so the typed
   views below (tracks, progress, settings, memberships) only name what the schema already guaranteed. */
import { emptyDoc, hasFutureStamp, mergeDocs, withoutFutureStamps, type RecordDoc, type Stamped } from './crdt';
import { yearOf, type ISODate } from './dates';
import { HlcClock, formatHlc } from './hlc';
import {
  LOCKED_KEYS_SCHEMA_VERSION,
  SCHEMA_VERSION,
  TRACK_EARLIER_SCHEMA_VERSION,
  TRACK_GOAL_SCHEMA_VERSION,
  TRACK_REVIEWS_SCHEMA_VERSION,
  TRACK_STEPS_SCHEMA_VERSION,
  TRACK_TEXT_SCHEMA_VERSION,
  docKind,
  parseDoc,
  progressDocName,
  progressKey,
  trackSchema,
  type Membership,
  type PrivateKeyRecord,
  type ProgressRecord,
  type ReminderRule,
  type StudyTrack,
  type StudyTrackInput,
  followsListedText,
} from './model';
import type { LocalStorePort } from './ports';
import { safe } from './links';
import { sessionOn, type ScheduleContext, type Session } from './schedule';

const DOC_PREFIX = 'doc:';
const DIRTY_KEY = 'meta:dirty';
const ADOPTED_PREFIX = 'adopted:';

/** An export file that cannot be imported; nothing was changed. */
export class ImportError extends Error {}

/** The progress schema's limit on a day's link (`progressSchema.link`). */
export const MAX_LINK_LENGTH = 2000;

export type UnstampedKey = PrivateKeyRecord extends infer R ? (R extends PrivateKeyRecord ? Omit<R, 'hlc'> : never) : never;

export type TrackInput = Omit<StudyTrackInput, 'hlc' | 'deleted' | 'id'> & { id?: string | undefined };

/**
 * The local replica. The UI reads and writes only this; the sync engine
 * reconciles it with Drive in the background.
 */
export class Repository {
  private docs = new Map<string, RecordDoc>();
  private dirty = new Set<string>();
  private listeners = new Set<() => void>();
  private persistedListeners = new Set<() => void>();
  /** Documents whose stored copy failed validation, with why. They are never written over. */
  private unreadableByName = new Map<string, Error>();
  private revision = 0;
  private doneIndex: Map<string, ISODate[]> | null = null;
  readonly clock: HlcClock;

  constructor(
    private readonly store: LocalStorePort,
    readonly deviceId: string,
    private readonly wall: () => number = Date.now,
  ) {
    this.clock = new HlcClock(deviceId, wall);
  }

  async load(): Promise<void> {
    await this.refresh();
  }

  /**
   * Reads what is stored now and merges it into what this instance holds. Two instances of the app (the
   * installed one and a browser tab) share one store, and each only learns of the other's saves here.
   */
  async refresh(): Promise<void> {
    let changed = false;
    for (const key of await this.store.keys()) {
      if (!key.startsWith(DOC_PREFIX)) continue;
      const name = key.slice(DOC_PREFIX.length);
      try {
        const doc = parseDoc(name, await this.store.get(key));
        if (this.unreadableByName.delete(name)) changed = true;
        const { merged, localChanged } = mergeDocs(this.getDoc(name), doc);
        if (localChanged) changed = true;
        this.docs.set(name, merged);
        this.observe(doc);
      } catch (err) {
        if (!this.unreadableByName.has(name)) {
          console.warn(`Leaving unreadable local document ${name} untouched`, err);
          changed = true;
        }
        this.unreadableByName.set(name, err instanceof Error ? err : new Error(String(err)));
      }
    }
    const dirty = dirtyNames(await this.store.get(DIRTY_KEY));
    if (dirty.size !== this.dirty.size || [...dirty].some((name) => !this.dirty.has(name))) changed = true;
    this.dirty = dirty;
    // Only a real change is announced: a listener that starts a sync would otherwise start one after another.
    if (changed) this.emit();
  }

  /** Local documents that could not be read, with why; saving to one is refused rather than replacing it. */
  unreadableDocs(): [string, Error][] {
    return [...this.unreadableByName];
  }

  unreadable(name: string): Error | undefined {
    return this.unreadableByName.get(name);
  }

  /** Called after this instance saved a document to the store, so other instances can be told to refresh. */
  onPersisted = (listener: () => void): (() => void) => {
    this.persistedListeners.add(listener);
    return () => this.persistedListeners.delete(listener);
  };

  // ---- reads -------------------------------------------------------------

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  /** Changes on every mutation; suitable as a `useSyncExternalStore` snapshot. */
  getRevision = (): number => this.revision;

  tracks(): StudyTrack[] {
    const records = (this.docs.get('tracks')?.records ?? {}) as Record<string, StudyTrack>;
    return Object.values(records)
      .filter((t) => !t.deleted)
      .sort((a, b) => a.title.localeCompare(b.title));
  }

  track(id: string): StudyTrack | undefined {
    const t = this.docs.get('tracks')?.records[id] as StudyTrack | undefined;
    return t && !t.deleted ? t : undefined;
  }

  progress(trackId: string, date: ISODate): ProgressRecord | undefined {
    return this.docs.get(progressDocName(yearOf(date)))?.records[progressKey(trackId, date)] as ProgressRecord | undefined;
  }

  isDone = (trackId: string, date: ISODate): boolean => this.progress(trackId, date)?.done === true;

  /** Dates each track was completed, ascending. Rebuilt lazily after any change. */
  doneDates(trackId: string): readonly ISODate[] {
    if (!this.doneIndex) {
      const index = new Map<string, ISODate[]>();
      for (const [name, doc] of this.docs) {
        if (docKind(name) !== 'progress') continue;
        for (const [key, rec] of Object.entries(doc.records as Record<string, ProgressRecord>)) {
          if (!rec.done) continue;
          const cut = key.lastIndexOf('|');
          const id = key.slice(0, cut);
          const list = index.get(id) ?? [];
          list.push(key.slice(cut + 1));
          index.set(id, list);
        }
      }
      for (const list of index.values()) list.sort();
      this.doneIndex = index;
    }
    return this.doneIndex.get(trackId) ?? [];
  }

  /** Everything the schedule engine needs to resolve this track's sessions. */
  context = (trackId: string): ScheduleContext => ({
    doneDates: this.doneDates(trackId),
    israel: this.setting('israel', true),
  });

  session(track: StudyTrack, date: ISODate): Session | null {
    const s = sessionOn(track, date, this.context(track.id));
    const custom = this.progress(track.id, date)?.link;
    return s && custom ? { ...s, customUrl: custom } : s;
  }

  /** Sessions of all active tracks on a date. */
  sessions(date: ISODate): Session[] {
    const out: Session[] = [];
    for (const t of this.tracks()) {
      if (t.archived) continue;
      const s = this.session(t, date);
      if (s) out.push(s);
    }
    return out;
  }

  setting<T>(key: string, fallback: T): T {
    const rec = this.docs.get('settings')?.records[key] as { value: unknown } | undefined;
    return rec === undefined ? fallback : (rec.value as T);
  }

  /** A manifest value as stored; callers narrow it, since another device may have written it. */
  manifestValue(key: string): unknown {
    return (this.docs.get('manifest')?.records[key] as { value: unknown } | undefined)?.value;
  }

  /** The manifest values whose key starts with `prefix`, by the rest of the key. */
  manifestValues(prefix: string): [string, unknown][] {
    return Object.entries(this.docs.get('manifest')?.records ?? {})
      .filter(([key]) => key.startsWith(prefix))
      .map(([key]) => [key.slice(prefix.length), this.manifestValue(key)]);
  }

  /** The day I took this track from a group, which may have begun before; undefined for a track of my own. */
  adoptedOn(trackId: string): ISODate | undefined {
    const date = this.manifestValue(ADOPTED_PREFIX + trackId);
    return typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : undefined;
  }

  async setAdopted(trackId: string, date: ISODate): Promise<void> {
    await this.setManifestValue(ADOPTED_PREFIX + trackId, date);
  }

  /** Group memberships keyed by group id, including ones the user has left. */
  memberships(): Record<string, Membership> {
    return (this.docs.get('groups')?.records ?? {}) as Record<string, Membership>;
  }

  // ---- writes ------------------------------------------------------------

  async saveTrack(input: TrackInput): Promise<StudyTrack> {
    const id = input.id ?? `t_${crypto.randomUUID()}`;
    const track = trackSchema.parse({ ...input, id, deleted: false, hlc: this.clock.tick() });
    const needsGoalVersion = track.sessionMinutes !== undefined || track.goal !== undefined;
    const needsTextVersion = followsListedText(track.schedule);
    const replanned = track.schedule.kind === 'sequential' && (track.schedule.earlier !== undefined || track.schedule.continues !== undefined);
    const version = track.schedule.kind === 'talmudReviews' ? TRACK_REVIEWS_SCHEMA_VERSION : replanned ? TRACK_EARLIER_SCHEMA_VERSION : track.steps !== undefined ? TRACK_STEPS_SCHEMA_VERSION : needsTextVersion ? TRACK_TEXT_SCHEMA_VERSION : needsGoalVersion ? TRACK_GOAL_SCHEMA_VERSION : SCHEMA_VERSION;
    await this.put('tracks', id, track, version);
    return track;
  }

  /**
   * Copies one track's per-day records onto another, for merging duplicates. A day the target
   * already has is kept as it is, except that a day the source finished becomes finished.
   */
  async adoptProgress(fromTrackId: string, toTrackId: string): Promise<void> {
    const prefix = `${fromTrackId}|`;
    for (const [name, doc] of [...this.docs]) {
      if (docKind(name) !== 'progress') continue;
      for (const [key, rec] of Object.entries(doc.records as Record<string, ProgressRecord>)) {
        if (!key.startsWith(prefix)) continue;
        const date = key.slice(prefix.length);
        const mine = this.progress(toTrackId, date);
        const done = (mine?.done ?? false) || rec.done;
        const note = mine?.note ?? rec.note;
        const link = mine?.link ?? rec.link;
        const doneAt = mine?.done ? mine.doneAt : rec.done ? rec.doneAt : mine?.doneAt;
        const unchanged = mine !== undefined && mine.done === done && mine.note === note && mine.link === link;
        if (unchanged) continue;
        const merged: ProgressRecord = {
          done,
          ...(done && doneAt ? { doneAt } : {}),
          ...(note ? { note } : {}),
          ...(link ? { link } : {}),
          hlc: this.clock.tick(),
        };
        await this.put(name, progressKey(toTrackId, date), merged);
      }
    }
  }

  /** Undoes `deleteTrack`: its tombstone is replaced, so the track and its day records show again. */
  async restoreTrack(id: string): Promise<boolean> {
    const existing = this.docs.get('tracks')?.records[id] as StudyTrack | undefined;
    if (!existing?.deleted) return false;
    await this.put('tracks', id, { ...existing, deleted: false, hlc: this.clock.tick() });
    return true;
  }

  async deleteTrack(id: string): Promise<void> {
    const existing = this.docs.get('tracks')?.records[id] as StudyTrack | undefined;
    if (!existing) return;
    // Tombstone rather than remove, so a stale replica cannot resurrect it.
    await this.put('tracks', id, { ...existing, deleted: true, hlc: this.clock.tick() });
  }

  async setDone(trackId: string, date: ISODate, done: boolean): Promise<void> {
    const prev = this.progress(trackId, date);
    const rec: ProgressRecord = {
      ...(prev?.note ? { note: prev.note } : {}),
      ...(prev?.link ? { link: prev.link } : {}),
      done,
      ...(done ? { doneAt: new Date(this.clockNow()).toISOString() } : {}),
      hlc: this.clock.tick(),
    };
    await this.put(progressDocName(yearOf(date)), progressKey(trackId, date), rec);
  }

  /**
   * Marks many past days at once, such as what was learned before the track was added. Days already
   * done are left alone; the ones it marked are returned, so the caller can offer to undo. No `doneAt`:
   * nobody knows when those days were really studied.
   */
  async markLearned(trackId: string, dates: readonly ISODate[], done = true): Promise<ISODate[]> {
    const changing = dates.filter((date) => this.isDone(trackId, date) !== done);
    const byDoc = new Map<string, ISODate[]>();
    for (const date of changing) {
      const name = progressDocName(yearOf(date));
      byDoc.set(name, [...(byDoc.get(name) ?? []), date]);
    }
    for (const [name, days] of byDoc) {
      const added = Object.fromEntries(
        days.map((date) => {
          const { doneAt: _doneAt, ...kept } = this.progress(trackId, date) ?? {};
          return [progressKey(trackId, date), { ...kept, done, hlc: this.clock.tick() }];
        }),
      );
      await this.persist(name, (base) => ({ ...base, records: { ...base.records, ...added } }));
      await this.setDirty(name, true);
    }
    return changing;
  }

  /** The person's own words about one day's session; an empty text removes it. */
  async setDayNote(trackId: string, date: ISODate, text: string): Promise<void> {
    const { note: _note, ...kept } = this.progress(trackId, date) ?? { done: false };
    const note = text.trim();
    await this.put(progressDocName(yearOf(date)), progressKey(trackId, date), { ...kept, ...(note ? { note } : {}), hlc: this.clock.tick() });
  }

  /** Puts a track away with everything it holds, or brings it back. */
  async setArchived(id: string, archived: boolean): Promise<void> {
    const track = this.track(id);
    if (track) await this.saveTrack({ ...track, archived });
  }

  /** Attach (or, with null, remove) a link for one day's session. Only http(s) links are accepted. */
  async setSessionLink(trackId: string, date: ISODate, url: string | null): Promise<void> {
    const prev = this.progress(trackId, date);
    let clean: string | undefined;
    if (url !== null && url.trim()) {
      const typed = url.trim();
      const hasScheme = /^[a-z][a-z0-9+.-]*:/i.test(typed);
      // Some browsers accept spaces in a host name, and any single word is one: neither is an address someone meant.
      const looksLikeAddress = !/\s/.test(typed) && (hasScheme || /^[^/?#]+\.[^/?#]+/.test(typed));
      clean = looksLikeAddress ? (safe(hasScheme ? typed : `https://${typed}`) ?? undefined) : undefined;
      // The stored form is percent-encoded and can outgrow the input; past the schema's limit the
      // whole progress document would fail validation on every other device.
      if (!clean || clean.length > MAX_LINK_LENGTH) throw new Error('Invalid link');
    }
    const rec: ProgressRecord = {
      done: prev?.done ?? false,
      ...(prev?.doneAt ? { doneAt: prev.doneAt } : {}),
      ...(prev?.note ? { note: prev.note } : {}),
      ...(clean ? { link: clean } : {}),
      hlc: this.clock.tick(),
    };
    await this.put(progressDocName(yearOf(date)), progressKey(trackId, date), rec);
  }

  /** Add a reminder to an existing track (it follows the track's own schedule); `days` limits it to those weekdays. */
  async addReminder(trackId: string, time: string, onlyIfNotDone = true, days: readonly number[] = []): Promise<void> {
    const track = this.track(trackId);
    if (!track || track.reminders.length >= 10) return;
    const chosen = [...new Set(days)].sort((a, b) => a - b);
    const sameDays = (r: ReminderRule) => (r.days ?? []).join() === chosen.join();
    if (track.reminders.some((r) => r.time === time && r.onlyIfNotDone === onlyIfNotDone && sameDays(r))) return;
    await this.saveTrack({
      ...track,
      reminders: [
        ...track.reminders,
        { id: `r_${crypto.randomUUID().slice(0, 8)}`, time, onlyIfNotDone, ...(chosen.length ? { days: chosen } : {}) },
      ],
    });
  }

  async setSetting(key: string, value: unknown): Promise<void> {
    await this.put('settings', key, { value, hlc: this.clock.tick() });
  }

  /**
   * Store a first-run default where nothing is stored. It is stamped with the oldest possible time, so a
   * value another device already holds (or later gets) always wins when the two sync: a new device
   * must not undo a language or setting someone chose on an older one.
   */
  async seedSetting(key: string, value: unknown): Promise<void> {
    if (this.getDoc('settings').records[key] !== undefined) return;
    await this.put('settings', key, { value, hlc: formatHlc(0, 0, this.deviceId) });
  }

  async saveMembership(groupId: string, m: Omit<Membership, 'hlc'>): Promise<void> {
    await this.put('groups', groupId, { ...m, hlc: this.clock.tick() });
  }

  /** The person's group keys; read through `RepositoryKeyBackup`. */
  keyRecords(): Record<string, PrivateKeyRecord> {
    return (this.docs.get('keys')?.records ?? {}) as Record<string, PrivateKeyRecord>;
  }

  async saveKeyRecord(id: string, record: UnstampedKey): Promise<void> {
    await this.saveKeyRecords({ [id]: record });
  }

  /** Save several keys at once: a passphrase change must never be stored for only some of them. */
  async saveKeyRecords(records: Record<string, UnstampedKey>): Promise<void> {
    const stamped = Object.fromEntries(Object.entries(records).map(([id, record]) => [id, { ...record, hlc: this.clock.tick() }]));
    const version = Object.values(records).some((r) => r.kind === 'lock' || r.kind === 'lockedSign') ? LOCKED_KEYS_SCHEMA_VERSION : SCHEMA_VERSION;
    await this.persist('keys', (base) => ({ schemaVersion: Math.max(base.schemaVersion, version), records: { ...base.records, ...stamped } }));
    await this.setDirty('keys', true);
  }

  async setManifestValue(key: string, value: unknown): Promise<void> {
    await this.put('manifest', key, { value, hlc: this.clock.tick() });
  }

  // ---- sync engine surface -----------------------------------------------

  docNames(): string[] {
    return [...this.docs.keys()];
  }

  getDoc(name: string): RecordDoc {
    return this.docs.get(name) ?? emptyDoc(SCHEMA_VERSION);
  }

  isDirty(name: string): boolean {
    return this.dirty.has(name);
  }

  async setDirty(name: string, dirty: boolean): Promise<void> {
    let next = this.dirty;
    // From what is stored, not from this instance's memory: another instance may have marked documents too.
    await this.store.update(DIRTY_KEY, (raw) => {
      next = dirtyNames(raw);
      if (dirty) next.add(name);
      else next.delete(name);
      return [...next];
    });
    this.dirty = next;
  }

  /** Replace a document with the result of merging in remote state. */
  async applyMerged(name: string, doc: RecordDoc): Promise<void> {
    await this.persist(name, (stored) => mergeDocs(stored, doc).merged);
  }

  /**
   * Merge remote state in and stamp anew, as of now, whatever a device with a wrong clock stamped ahead.
   * Only when the person says this device's clock is right: with a slow one it would date good records back.
   */
  async applyRestamped(name: string, remote: RecordDoc | undefined): Promise<void> {
    this.clock.settle();
    await this.persist(name, (stored) => withoutFutureStamps(remote ? mergeDocs(stored, remote).merged : stored, this.wall(), () => this.clock.tick()));
    await this.setDirty(name, true);
  }

  /** Everything but the group keys, for user-initiated export: the file is not encrypted and gets sent around. */
  exportAll(): Record<string, RecordDoc> {
    return Object.fromEntries([...this.docs].filter(([name]) => name !== 'keys'));
  }

  /**
   * Merge a file made by `exportAll` back in. The file is untrusted: every document is validated
   * before any is applied, so a bad file changes nothing. Merged documents are marked for upload.
   */
  async importAll(raw: unknown, now: number = Date.now()): Promise<{ changed: number }> {
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new ImportError('Not an Az Kavanu export');
    const docs: [string, RecordDoc][] = [];
    for (const [name, value] of Object.entries(raw)) {
      if (!docKind(name) || name === 'keys') throw new ImportError(`Unknown document: ${name}`);
      try {
        docs.push([name, parseDoc(name, value)]);
      } catch (err) {
        throw new ImportError(`Document ${name} is not valid`, { cause: err });
      }
    }
    for (const [name, doc] of docs) {
      if (hasFutureStamp(doc, now)) throw new ImportError(`Document ${name} has a timestamp in the future`);
    }
    let changed = 0;
    for (const [name, doc] of docs) {
      const { merged, localChanged } = mergeDocs(this.getDoc(name), doc);
      if (!localChanged) continue;
      await this.applyMerged(name, merged);
      await this.setDirty(name, true);
      changed++;
    }
    return { changed };
  }

  async clearAll(): Promise<void> {
    for (const key of await this.store.keys()) await this.store.delete(key);
    this.docs.clear();
    this.dirty.clear();
    this.unreadableByName.clear();
    this.emit();
  }

  // ---- internals ---------------------------------------------------------

  private clockNow(): number {
    return Date.now();
  }

  private observe(doc: RecordDoc): void {
    for (const rec of Object.values(doc.records)) this.clock.observe(rec.hlc);
  }

  private async put(name: string, key: string, record: Stamped & Record<string, unknown>, minVersion = SCHEMA_VERSION): Promise<void> {
    await this.persist(name, (base) => ({ schemaVersion: Math.max(base.schemaVersion, minVersion), records: { ...base.records, [key]: record } }));
    await this.setDirty(name, true);
  }

  /**
   * Saves a document built from what is stored now merged with what this instance holds, so a copy that
   * is behind never erases another instance's saves. A document that cannot be read is not replaced.
   */
  private async persist(name: string, build: (merged: RecordDoc) => RecordDoc): Promise<void> {
    if (!docKind(name)) throw new Error(`Unknown document: ${name}`);
    const unreadable = this.unreadableByName.get(name);
    if (unreadable) throw unreadable;
    const saved: { doc?: RecordDoc } = {};
    await this.store.update(DOC_PREFIX + name, (raw) => {
      const stored = raw === undefined ? emptyDoc(SCHEMA_VERSION) : parseDoc(name, raw);
      saved.doc = build(mergeDocs(this.getDoc(name), stored).merged);
      return saved.doc;
    });
    if (!saved.doc) throw new Error(`The store did not save ${name}`);
    this.observe(saved.doc);
    this.docs.set(name, saved.doc);
    this.emit();
    for (const l of this.persistedListeners) l();
  }

  private emit(): void {
    this.doneIndex = null;
    this.revision++;
    for (const l of this.listeners) l();
  }
}

/** The document names a stored list holds; anything that is not a name is dropped, as the next sync compares every document with Drive anyway. */
function dirtyNames(raw: unknown): Set<string> {
  return new Set(Array.isArray(raw) ? raw.filter((name): name is string => typeof name === 'string') : []);
}
