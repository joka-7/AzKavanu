import { describe, expect, it } from 'vitest';
import { MemoryStore, Repository, SHARED_REVIEW_ORDER, TRACK_REVIEWS_SCHEMA_VERSION, addDays, dayOfWeek, occurrence, parseDoc, reviewVolumes, sectionFinish, sessionOn, sundayFrom, trackProgress, type Schedule, type StudyTrack } from '../src';
import { reviewDays, type ReviewDay } from '../src/talmudReviews';

const track = (schedule: Schedule) => ({ id: 't', title: 'T', color: '#27408b', schedule, link: { provider: 'builtin' }, reminders: [], archived: false, deleted: false, hlc: '' }) as StudyTrack;
const shared: Schedule = { kind: 'talmudReviews', startDate: '2026-12-31', order: SHARED_REVIEW_ORDER };
const from = (tractate: string, date = '2027-01-03'): Schedule => ({ kind: 'talmudReviews', startDate: date, order: { date, tractate } });

const numbers = (day: ReviewDay): number[] => day.dapim.flatMap((r) => Array.from({ length: r.to - r.from + 1 }, (_, i) => r.from + i));
const upTo = (n: number): number[] => Array.from({ length: n }, (_, i) => i + 1);
const sizes = (days: readonly ReviewDay[]): number[] => days.map((d) => numbers(d).length);
/** The day in words: what is gone over, in the order it is studied. */
const parts = (schedule: Schedule, date: string) => sessionOn(track(schedule), date)?.parts?.map((p) => `${p.role} ${p.label}`);

describe('reviewDays', () => {
  it('teaches 20 dapim over four weeks and reviews them in the fifth', () => {
    const days = reviewDays(40);

    expect(days.slice(0, 7).map(numbers)).toEqual([[1], [2], [3], [4], [5], upTo(5), upTo(5)]);
    expect(sizes(days.slice(28, 35))).toEqual([4, 4, 4, 4, 4, 10, 10]);
    expect(days[28]?.previous).toEqual({ from: 20, to: 20 });
    expect(days[29]?.previous).toEqual({ from: 1, to: 4 });
    expect(days[35]).toMatchObject({ role: 'new', dapim: [{ from: 21, to: 21 }], previous: { from: 17, to: 20 } });
  });

  // Dapim left after the full blocks → how many each review weekday takes, together with the 20 before them.
  it.each([
    [1, [3, 3, 3, 2, 2, 2, 2, 2, 2]],
    [2, [3, 3, 3, 3, 3, 3, 2, 2]],
    [3, [4, 4, 3, 3, 3, 3, 3]],
    [4, [4, 4, 4, 4, 4, 4]],
    [5, [3, 3, 3, 3, 3, 2, 2, 2, 2, 2]],
    [6, [3, 3, 3, 3, 3, 3, 3, 3, 2]],
    [7, [4, 4, 4, 3, 3, 3, 3, 3]],
    [8, [4, 4, 4, 4, 4, 4, 4]],
    [9, [3, 3, 3, 3, 3, 3, 3, 2, 2, 2, 2]],
    [10, [3, 3, 3, 3, 3, 3, 3, 3, 3, 3]],
    [11, [3, 3, 3, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2]],
    [12, [3, 3, 3, 3, 3, 3, 2, 2, 2, 2, 2, 2, 2]],
    [13, [3, 3, 3, 3, 3, 3, 3, 3, 3, 2, 2, 2]],
    [14, [4, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3]],
    [15, [4, 4, 4, 4, 4, 3, 3, 3, 3, 3]],
    [16, [3, 3, 3, 3, 3, 3, 3, 3, 2, 2, 2, 2, 2, 2]],
    [17, [3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 2, 2]],
    [18, [4, 4, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3]],
    [19, [4, 4, 4, 4, 4, 4, 3, 3, 3, 3, 3]],
    [20, [4, 4, 4, 4, 4]],
  ])('closes a tractate with %i dapim left', (left, expected) => {
    // One full block, the 20 the ending joins (or, for 20 left, follows), and what is left.
    const count = 40 + left;
    const days = reviewDays(count);
    const lastNew = days.map((d) => d.role).lastIndexOf('new');

    expect(sizes(days.slice(lastNew).filter((d) => d.role === 'review'))).toEqual(expected);
    expect(days.filter((d) => d.role === 'new').flatMap(numbers)).toEqual(upTo(count));
    expect(days.filter((d) => d.role === 'review').flatMap(numbers)).toEqual(upTo(count));
    expect(days).toHaveLength(Math.ceil(days.length / 7) * 7);
    const firstReview = days[lastNew + 1]?.role === 'week' ? days[lastNew + 3] : days[lastNew + 1];
    expect(firstReview).toMatchObject({ role: 'review', previous: { from: count, to: count } });
  });

  it.each(upTo(20))('gives every weekend of an ending of %i the dapim of its own week', (left) => {
    const days = reviewDays(40 + left);

    for (let i = 0; i < days.length; i += 7) {
      const week = days.slice(i, i + 7);
      const learned = week.slice(0, 5).flatMap(numbers);
      const [friday = [], shabbat = []] = week.slice(5).map(numbers);
      if (week[0]?.reviewing) {
        const fresh = week.filter((d) => d.role === 'new').flatMap(numbers);
        const reviewed = week.filter((d) => d.role === 'review').flatMap(numbers);
        const half = Math.ceil(reviewed.length / 2);
        expect([friday, shabbat]).toEqual([
          [...fresh, ...reviewed.slice(0, half)],
          [...fresh, ...reviewed.slice(half)],
        ]);
      } else {
        expect([friday, shabbat]).toEqual([learned, learned]);
      }
    }
  });
});

describe('reviewVolumes', () => {
  it('joins a tractate shorter than 20 dapim to the one before it', () => {
    const joined = reviewVolumes().filter((v) => v.sections.length > 1).map((v) => v.sections.map((s) => s.name));

    expect(joined).toEqual([['Avodah Zarah', 'Horayot'], ['Meilah', 'Kinnim', 'Tamid', 'Midot']]);
    expect(reviewVolumes().reduce((n, v) => n + v.count, 0)).toBe(2711);
  });
});

describe('the shared order', () => {
  it.each([
    ['a weekday', '2026-12-31', 'Sanhedrin 51', ['previous 50', 'new 51', 'again 51']],
    ['Friday', '2027-01-01', 'Sanhedrin 47–51', ['week 47–51']],
    ['Shabbat', '2027-01-02', 'Sanhedrin 47–51', ['week 47–51']],
    ['the first day of a review week', '2027-01-17', 'Sanhedrin 42–45', ['previous 61', 'review 42–45']],
    ['a review day', '2027-01-18', 'Sanhedrin 46–49', ['previous 42–45', 'review 46–49']],
    ['the Shabbat of a review week', '2027-01-23', 'Sanhedrin 52–61', ['week 52–61']],
    ['the Sunday after it', '2027-01-24', 'Sanhedrin 62', ['previous 58–61', 'new 62', 'again 62']],
    ['the first of the last 12 dapim, with no review week before them', '2027-03-28', 'Sanhedrin 102', ['previous 101', 'new 102', 'again 102']],
    ['the last daf', '2027-04-12', 'Sanhedrin 113', ['previous 112', 'new 113', 'again 113']],
    ['the next day', '2027-04-13', 'Sanhedrin 82–84', ['previous 113', 'review 82–84']],
    ['the Friday of the ending week', '2027-04-16', 'Sanhedrin 112–113, 82–86', ['week 112–113, 82–86']],
    ['its Shabbat', '2027-04-17', 'Sanhedrin 112–113, 87–90', ['week 112–113, 87–90']],
    ['the last weekday of review', '2027-04-29', 'Sanhedrin 112–113', ['previous 110–111', 'review 112–113']],
    ['the last Shabbat', '2027-05-01', 'Sanhedrin 109–113', ['week 109–113']],
    ['the first day of the next tractate', '2027-05-02', 'Makkot 2', ['previous Sanhedrin 112–113', 'new 2', 'again 2']],
  ])('on %s', (_name, date, label, expected) => {
    expect(sessionOn(track(shared), date)?.label).toBe(label);
    expect(parts(shared, date)).toEqual(expected);
  });

  it('spreads the 32 dapim that close Sanhedrin over 13 weekdays', () => {
    const counts = Array.from({ length: 19 }, (_, i) => sessionOn(track(shared), addDays('2027-04-13', i))).map((s) => s?.parts?.at(-1)?.count);

    expect(counts).toEqual([3, 3, 3, 7, 6, 3, 3, 3, 2, 2, 7, 6, 2, 2, 2, 2, 2, 5, 5]);
  });

  it('names the day in Hebrew and links to its first dapim', () => {
    const session = sessionOn(track(shared), '2027-01-18');

    expect(session).toMatchObject({ labelHe: 'סנהדרין מ״ו–מ״ט', reviewing: true, appRef: { kind: 'talmud', tractate: 'סנהדרין', daf: 46, toDaf: 49 } });
    expect(session?.builtinUrl).toContain('Sanhedrin.46a');
    expect(session?.parts?.map((p) => p.labelHe)).toEqual(['מ״ב–מ״ה', 'מ״ו–מ״ט']);
  });

  it('expects nothing before the day it was joined, and does not count the days before as missed', () => {
    expect(occurrence(shared, '2026-12-30')).toBeNull();
    expect(sessionOn(track(shared), '2026-12-30')).toBeNull();
    expect(trackProgress(shared, ['2026-12-31', '2027-01-01'], '2027-01-03')).toMatchObject({ streak: 0, missed: ['2027-01-02'] });
  });

  it('ends the tractate on its last new daf, and has no end in the reviews after it', () => {
    expect(sectionFinish(track(shared), '2026-12-31')).toEqual({ section: 'Sanhedrin', sectionHe: 'סנהדרין', date: '2027-04-12' });
    expect(sectionFinish(track(shared), '2027-04-12')?.date).toBe('2027-04-12');
    expect(sectionFinish(track(shared), '2027-04-13')).toBeNull();
    expect(sectionFinish(track(shared), '2027-05-02')?.section).toBe('Makkot');
  });
});

describe('an order from a chosen date', () => {
  it('starts with a first daf and nothing to go over before it', () => {
    expect(parts(from('Berachot'), '2027-01-03')).toEqual(['new 2', 'again 2']);
    expect(parts(from('Berachot'), '2027-01-04')).toEqual(['previous 2', 'new 3', 'again 3']);
  });

  it('goes through every tractate in order, with a daf on each weekday that is not a review, and then starts again', () => {
    const order = from('Berachot');
    const first = '2027-01-03';
    const total = reviewVolumes().reduce((n, v) => n + reviewDays(v.count).length, 0);
    const learned: string[] = [];
    for (let i = 0; i < total; i++) {
      const date = addDays(first, i);
      const session = sessionOn(track(order), date);
      const role = session?.parts?.at(-1)?.role;
      expect(role === 'week', date).toBe(dayOfWeek(date) >= 5);
      if (role === 'again' && session) learned.push(session.label);
    }

    expect(learned).toHaveLength(2711);
    expect(new Set(learned).size).toBe(2711);
    expect(sessionOn(track(order), addDays(first, total))?.label).toBe('Berachot 2');
  });

  it('names both tractates where a day goes over the end of one and the start of the next', () => {
    const order = from('Avodah Zarah');
    const labels = Array.from({ length: 230 }, (_, i) => sessionOn(track(order), addDays('2027-01-03', i))?.label ?? '');

    expect(labels.some((label) => /^Avodah Zarah \d+ – Horayot \d+$/.test(label))).toBe(true);
    expect(sectionFinish(track(order), '2027-01-03')?.section).toBe('Avodah Zarah');
  });

  it('has no sessions for a tractate it does not know', () => {
    expect(sessionOn(track(from('Nowhere')), '2027-01-03')).toBeNull();
  });

  it.each([
    ['2027-01-03', '2027-01-03'],
    ['2027-01-04', '2027-01-10'],
    ['2027-01-09', '2027-01-10'],
  ])('starts %s on the Sunday %s', (date, sunday) => {
    expect(sundayFrom(date)).toBe(sunday);
  });
});

describe('a saved track', () => {
  it('is written at a version an older app refuses, and only from then on', async () => {
    const repo = new Repository(new MemoryStore(), 'a', () => 1);
    await repo.load();
    const { id: _id, deleted: _deleted, hlc: _hlc, ...input } = track(shared);
    await repo.saveTrack({ ...input, schedule: { kind: 'fixedCycle', cycle: 'dafYomi' } });
    const before = repo.getDoc('tracks').schemaVersion;

    const saved = await repo.saveTrack(input);

    expect(before).toBe(1);
    expect(repo.getDoc('tracks').schemaVersion).toBe(TRACK_REVIEWS_SCHEMA_VERSION);
    expect(parseDoc('tracks', repo.getDoc('tracks')).records[saved.id]).toMatchObject({ schedule: shared });
  });
});
