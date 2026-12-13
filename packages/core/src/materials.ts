import { getCurriculum } from './curricula';
import type { CurriculumId } from './model';
import { MATERIAL_TEXTS } from './materialTexts';

export { MATERIAL_TEXTS };

export interface MaterialSection {
  en: string;
  he: string;
  fr?: string;
  /** Number of units (chapters, or simanim) in the section. */
  count: number;
}

/** A text the app knows only by its structure: names and how many units each section holds, never the words. */
export interface MaterialText {
  id: Exclude<CurriculumId, 'custom' | 'talmud' | 'mishnah'>;
  en: string;
  he: string;
  fr: string;
  unit: 'chapter' | 'siman';
  sections: readonly MaterialSection[];
}

/** What a search result starts: a whole text, or a text from one of its sections. */
export interface MaterialRef {
  curriculum: Exclude<CurriculumId, 'custom'>;
  /** Section name as `getCurriculum` lists it (English). */
  section?: string;
}

export interface SearchEntry<T> {
  value: T;
  names: readonly string[];
}

const ALIASES: Record<string, readonly string[]> = {
  talmud: ['Talmud Bavli', 'Babylonian Talmud', 'Gemara', 'Shas', 'תלמוד בבלי', 'תלמוד', 'גמרא', 'ש״ס', 'Talmud de Babylone'],
  mishnah: ['Mishnah', 'Mishna', 'משנה', 'Michna'],
  yerushalmi: ['Talmud Yerushalmi', 'Jerusalem Talmud', 'Yerushalmi', 'ירושלמי', 'תלמוד ירושלמי'],
  tanakh: ['Tanakh', 'Bible', 'תנך', 'תנ״ך', 'מקרא', 'Torah', 'Prophets', 'Writings'],
  rambam: ['Rambam', 'Maimonides', 'Mishneh Torah', 'רמב״ם', 'משנה תורה', 'הלכות', 'Halacha', 'Halakhot'],
  books: ['Books', 'Novels', 'Reading', 'Literature', 'ספרים', 'ספרות', 'קריאה', 'רומנים', 'Livres', 'Romans', 'Lecture'],
  shulchanArukh: ['Shulchan Aruch', 'Shulchan Arukh', 'שולחן ערוך', 'שלחן ערוך', 'שו״ע', 'Halacha'],
};

const FINAL = new Map([['ך', 'כ'], ['ם', 'מ'], ['ן', 'נ'], ['ף', 'פ'], ['ץ', 'צ']]);

/** Lower case, no accents or vowel marks, no quotes, final letters as ordinary ones, common spelling variants folded, words split by single spaces. */
function normalize(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[\u0300-\u036f\u0591-\u05c7]/g, '')
    .toLowerCase()
    .replace(/[ךםןףץ]/g, (c) => FINAL.get(c) ?? c)
    .replace(/['"’׳״]/g, '')
    // Transliterations of the same name differ in a few predictable ways (Baba/Bava, Berachot/Berakhot, Metzia/Metsia, Kama/Kamma).
    .replace(/kh|ch/g, 'h')
    .replace(/tz/g, 'ts')
    .replace(/[vw]/g, 'b')
    .replace(/([a-z])\1+/g, '$1')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

/**
 * Entries whose names contain every typed word as the start of one of their words, best first: a name
 * that begins with what was typed ranks above one that only contains it. Order among equals is kept.
 */
export function searchEntries<T>(query: string, entries: readonly SearchEntry<T>[], limit = 12): SearchEntry<T>[] {
  const q = normalize(query);
  if (!q) return [];
  const words = q.split(' ');
  const ranked: { entry: SearchEntry<T>; rank: number; index: number }[] = [];
  entries.forEach((entry, index) => {
    let best = Infinity;
    for (const name of entry.names) {
      const n = normalize(name);
      const nameWords = n.split(' ');
      if (!words.every((w) => nameWords.some((nw) => nw.startsWith(w)))) continue;
      best = Math.min(best, n.startsWith(q) ? 0 : 1);
    }
    if (best < Infinity) ranked.push({ entry, rank: best, index });
  });
  ranked.sort((a, b) => a.rank - b.rank || a.index - b.index);
  return ranked.slice(0, limit).map((r) => r.entry);
}

/** Every text, and every section of every text, that a person can start from. */
export function materialEntries(): SearchEntry<MaterialRef>[] {
  const entries: SearchEntry<MaterialRef>[] = [];
  const add = (curriculum: MaterialRef['curriculum'], names: readonly (string | undefined)[], section?: string) =>
    entries.push({ value: section === undefined ? { curriculum } : { curriculum, section }, names: names.filter((n): n is string => !!n) });

  for (const id of ['talmud', 'mishnah'] as const) {
    add(id, ALIASES[id] ?? []);
    for (const s of getCurriculum(id)?.sections ?? []) add(id, [s.name, s.nameHe], s.name);
  }
  for (const t of MATERIAL_TEXTS) {
    add(t.id, [t.en, t.he, t.fr, ...(ALIASES[t.id] ?? [])]);
    for (const s of t.sections) add(t.id, [s.en, s.he, s.fr], s.en);
  }
  return entries;
}
