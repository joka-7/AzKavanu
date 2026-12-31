import { describe, expect, it } from 'vitest';
import { SHARED_REVIEW_ORDER, dayBook, dayRef, dayStates, sessionOn, type FixedCycle, type Schedule, type StudyTrack } from '../src';

const track = (schedule: Schedule, more: Partial<StudyTrack> = {}): StudyTrack => ({ id: 't', title: 'T', color: '#27408b', schedule, link: { provider: 'builtin' }, reminders: [], archived: false, deleted: false, hlc: '', ...more });
const cycle = (name: FixedCycle) => track({ kind: 'fixedCycle', cycle: name });
const walk = (curriculum: 'custom' | 'talmud' | 'mishnah', startUnit: number, unitsPerSession: number, more: Partial<StudyTrack> = {}) =>
  track({ kind: 'sequential', curriculum, startUnit, unitsPerSession, startDate: '2027-01-24', recurrence: { type: 'daily' }, unitLabel: 'Lesson', totalUnits: curriculum === 'custom' ? 40 : undefined, advance: 'calendar' }, more);
/** A day's short form in Hebrew and in English, and its book in both. */
function short(t: StudyTrack, date: string) {
  const session = sessionOn(t, date);
  if (!session) throw new Error(`No session on ${date}`);
  return [dayRef(t, session, 'he'), dayRef(t, session, 'en'), dayBook(t, session, 'he'), dayBook(t, session, 'en')];
}

describe('dayRef', () => {
  it.each<[FixedCycle, string, (string | undefined)[]]>([
    ['dafYomi', '2027-01-26', ['ד', '4', 'כריתות', 'Keritot']],
    ['dirshuAmudYomi', '2026-01-01', ['פד.', '84a', 'פסחים', 'Pesachim']],
    ['mishnaYomi', '2027-01-26', ['ה:א–ב', '5:1–2', 'פרה', 'Parah']],
    ['mishnaYomi', '2027-01-30', ['ה:ט–ו:א', '5:9–6:1', 'פרה', 'Parah']],
    ['mishnaYomi', '2026-02-14', ['ז:ו, א:א', '7:6, 1:1', 'תמורה', 'Temurah']],
    ['kitzurShulchanAruch', '2026-01-02', ['מ:יד–סוף', '40:14–end', undefined, undefined]],
    ['rambam3', '2026-01-03', ['טז, א–ב', '16, 1–2', 'הלכות טוען ונטען', 'Plaintiff and Defendant']],
    ['dirshuDafHalacha', '2026-01-02', ['שמט:ה–שנג:ג', '349:5–353:3', 'משנה ברורה', 'Mishnah Berurah']],
    ['chofetzChaim', '2026-01-02', ['ז:ג–ד', '7:3–4', 'הלכות רכילות', 'Hilchos Rechilus']],
    ['tanakhYomi', '2026-01-01', ['ו', '6', 'מלכים', 'Kings']],
    ['929', '2026-01-01', ['מ', '40', 'שמות', 'Exodus']],
    ['psalms', '2026-01-01', ['סו–סח', '66–68', 'תהלים', 'Psalms']],
    ['parasha', '2026-01-01', ['ויחי', 'Vayechi', undefined, undefined]],
    ['seferHaMitzvot', '2026-01-09', ['315', '315', undefined, undefined]],
  ])('shortens %s on %s', (name, date, expected) => {
    expect(short(cycle(name), date)).toEqual(expected);
  });

  it('says the end of a chapter in French too', () => {
    const t = cycle('kitzurShulchanAruch');
    const session = sessionOn(t, '2026-01-02');
    expect(session && dayRef(t, session, 'fr')).toBe('40:14–fin');
  });

  it('has nothing short for a chapter that has only a name', () => {
    expect(short(cycle('tanyaYomi'), '2026-05-20')).toEqual([undefined, undefined, undefined, undefined]);
  });

  it('shortens texts studied at a pace of one’s own', () => {
    expect(short(walk('talmud', 1, 3), '2027-01-24')).toEqual(['ב–ד', '2–4', 'ברכות', 'Berachot']);
    expect(short(walk('mishnah', 1, 3), '2027-01-24')).toEqual(['א:א–ג', '1:1–3', 'ברכות', 'Berakhot']);
  });

  it('gives a lesson its number in the list, whatever its name', () => {
    const steps = Array.from({ length: 40 }, (_, i) => ({ title: `Lesson with a long name, 3 of ${i}` }));
    expect(short(walk('custom', 1, 1, { steps }), '2027-01-26')).toEqual(['3', '3', undefined, undefined]);
    expect(short(walk('custom', 1, 3), '2027-01-25')).toEqual(['4–6', '4–6', undefined, undefined]);
  });

  it('shortens every run of a day of the Talmud with reviews', () => {
    const t = track({ kind: 'talmudReviews', startDate: '2026-12-31', order: SHARED_REVIEW_ORDER });
    expect(short(t, '2027-01-17')).toEqual(['מב–מה', '42–45', 'סנהדרין', 'Sanhedrin']);
    expect(short(t, '2027-04-16')).toEqual(['קיב–קיג, פב–פו', '112–113, 82–86', 'סנהדרין', 'Sanhedrin']);
  });
});

describe('dayStates', () => {
  it('says what any day was, however long ago, and nothing of a day ahead', () => {
    const state = dayStates({ kind: 'fixedCycle', cycle: 'dafYomi' }, ['2024-01-01', '2027-01-24'], '2027-01-26');
    expect(['2023-12-31', '2024-01-01', '2024-01-02', '2027-01-25', '2027-01-26', '2027-01-27'].map(state)).toEqual(['off', 'done', 'missed', 'missed', 'due', 'off']);
  });
});
