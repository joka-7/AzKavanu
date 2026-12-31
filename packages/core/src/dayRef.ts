// A day's material in a few characters, for a day of a month grid: "ה:א–ב" where the label says "פרה 5:1-2".
import { getCurriculum, hebrewNumber } from './curricula';
import type { StudyTrack } from './model';
import { walkOn, type Session } from './schedule';

type RefLocale = 'he' | 'en' | 'fr';

/** How the calendar library's "E", the end of a chapter, reads. */
const END: Record<RefLocale, string> = { he: 'סוף', en: 'end', fr: 'fin' };

/** A Hebrew name without its vowel marks. */
const plain = (text: string): string => text.replaceAll('\u05BE', ' ').replaceAll(/[\u0591-\u05C7]/g, '');

/** A number in the reader's script, with its side for half a daf: "84b", or "פד:" as printed editions mark it. */
function number(text: string, locale: RefLocale): string {
  if (text === 'E') return END[locale];
  if (locale !== 'he') return text;
  const side = /[ab]$/.exec(text)?.[0];
  return `${hebrewNumber(parseInt(text, 10))}${side === 'a' ? '.' : side === 'b' ? ':' : ''}`;
}

// A chapter or daf, perhaps with a verse, and where the run of them ends: "5", "84a", "5:1-2", "13.7-13.8", "40:14-E".
const REF = /(?:^|\s)(?:Shmita:)?(\d+[ab]?)(?:[:.](\d+))?(?:[-–](\d+[ab]?|E)(?:[:.](\d+|E))?)?/;

/** The first reference in a piece of an English label, or undefined when it holds none. */
function refIn(piece: string, locale: RefLocale): string | undefined {
  const [, chapter, verse, last, lastVerse] = REF.exec(piece) ?? [];
  if (chapter === undefined) return undefined;
  const say = (text: string) => number(text, locale);
  const from = verse === undefined ? say(chapter) : `${say(chapter)}:${say(verse)}`;
  if (last === undefined) return from;
  if (lastVerse === undefined || last === chapter) return `${from}–${say(lastVerse ?? last)}`;
  return `${from}–${say(last)}:${say(lastVerse)}`;
}

/** A label's parts: the runs of a day of reviews, two books on one day, or the two tracks of the Kitzur in Adar II. */
const pieces = (label: string): string[] => label.replaceAll(/ \([^()]*\)/g, '').split(/, | \/ | – (?=\D)|-(?=[A-Z][a-z])/);

/**
 * The day's material in short, without the name of its book. A lesson of the learner's own list is its number there,
 * since its name is too long for a day. Undefined when nothing short says it, as for a chapter that has only a name.
 */
export function dayRef(track: Pick<StudyTrack, 'schedule'>, session: Session, locale: RefLocale): string | undefined {
  const s = track.schedule;
  if (s.kind === 'freeform') return session.sessionIndex === undefined ? undefined : String(session.sessionIndex);
  if (s.kind === 'sequential' && walkOn(s, session.date)?.curriculum === 'custom') {
    const { firstUnit, lastUnit } = session;
    if (firstUnit === undefined) return undefined;
    return lastUnit === undefined || lastUnit === firstUnit ? String(firstUnit) : `${firstUnit}–${lastUnit}`;
  }
  if (s.kind === 'fixedCycle' && s.cycle === 'parasha') return plain((locale === 'he' && session.labelHe) || session.label).replace(/^(?:Parashat|פרשת) /, '');
  // A day of Sefer HaMitzvot can list a dozen commandments; its place in the cycle is what fits.
  if (s.kind === 'fixedCycle' && s.cycle === 'seferHaMitzvot') return /^Day (\d+)/.exec(session.label)?.[1];
  const refs = pieces(session.label).flatMap((piece) => refIn(piece, locale) ?? []);
  return refs.length > 0 ? refs.join(', ') : undefined;
}

/** The book the day's material is in, in the reader's language, or undefined where the material has none. */
export function dayBook(track: Pick<StudyTrack, 'schedule'>, session: Session, locale: RefLocale): string | undefined {
  const s = track.schedule;
  const curriculum = s.kind === 'talmudReviews' ? 'talmud' : s.kind === 'sequential' ? walkOn(s, session.date)?.curriculum : undefined;
  if (curriculum !== undefined) {
    const unit = getCurriculum(curriculum)?.units[(session.firstUnit ?? 0) - 1];
    return locale === 'he' ? unit?.sectionHe : unit?.section;
  }
  if (s.kind !== 'fixedCycle' || s.cycle === 'seferHaMitzvot' || s.cycle === 'parasha') return undefined;
  const [first = ''] = pieces(session.label);
  if (locale !== 'he') {
    const [label = ''] = session.label.split(' / ');
    return label.slice(0, REF.exec(label)?.index ?? 0).replace(/^(?:Chazarah|Kitzur Shulchan Arukh) ?/, '').replace(/ Seder$/, '').trim() || undefined;
  }
  if (refIn(first, locale) === undefined && refIn(session.label, locale) === undefined) return undefined;
  const [he = ''] = plain(session.labelHe ?? '').replaceAll(/ \([^()]*\)/g, '').split(' / ');
  const name = /^(.*?) (?:(?:דף|פרק|ס׳) |\d)/.exec(he)?.[1] ?? he.slice(0, Math.max(0, he.lastIndexOf(' ')));
  return name.replace(/^חזרה /, '').trim() || undefined;
}
