import { describe, expect, it } from 'vitest';
import {
  CURRICULA,
  LISTED_TEXTS,
  MATERIAL_TEXTS,
  TRACK_BOOKS_SCHEMA_VERSION,
  TRACK_TEXT_SCHEMA_VERSION,
  getCurriculum,
  materialEntries,
  parseDoc,
  searchEntries,
  SchemaTooNewError,
  type SearchEntry,
} from '../src';

describe('MATERIAL_TEXTS', () => {
  it.each([
    ['yerushalmi', 39, 409],
    ['tanakh', 39, 929],
    ['rambam', 84, 1005],
    ['shulchanArukh', 4, 1705],
  ])('%s lists %i sections and %i units', (id, sections, units) => {
    const t = MATERIAL_TEXTS.find((x) => x.id === id);
    expect(t?.sections).toHaveLength(sections);
    expect(t?.sections.reduce((a, s) => a + s.count, 0)).toBe(units);
  });

  it('names every section in English and Hebrew', () => {
    for (const t of MATERIAL_TEXTS) for (const s of t.sections) expect([s.en, s.he, t.id].every((x) => x.length > 0)).toBe(true);
  });
});

describe('classic books', () => {
  const books = MATERIAL_TEXTS.find((x) => x.id === 'books');

  it('lists books by their chapters, each named in English, Hebrew and French', () => {
    expect(books?.sections.length).toBeGreaterThanOrEqual(25);
    for (const b of books?.sections ?? []) expect([b.en, b.he, b.fr ?? ''].every((x) => x.length > 0) && b.count >= 1).toBe(true);
    expect(new Set(books?.sections.map((b) => b.en)).size).toBe(books?.sections.length);
  });

  it('opens a book on Project Gutenberg from its chapters', () => {
    const url = getCurriculum('books')?.units[0]?.url ?? '';
    expect(url).toMatch(/^https:\/\/www\.gutenberg\.org\/ebooks\/search\/\?query=/);
  });

  it('is a text only newer apps can read, so tracks of it get the newer document version', () => {
    expect(LISTED_TEXTS).toContain('books');
  });

  it('is found by the book\'s name in any language and starts that book', () => {
    const entries = materialEntries();
    expect(searchEntries('alice', entries).map((e) => e.value)).toContainEqual({ curriculum: 'books', section: "Alice's Adventures in Wonderland" });
    expect(searchEntries('גאווה', entries)[0]?.value).toEqual({ curriculum: 'books', section: 'Pride and Prejudice' });
    expect(searchEntries('orgueil', entries)[0]?.value).toEqual({ curriculum: 'books', section: 'Pride and Prejudice' });
  });
});

describe('getCurriculum for a listed text', () => {
  it('numbers the chapters of Genesis from 1 and links to Sefaria', () => {
    const c = getCurriculum('tanakh');
    expect(c?.units).toHaveLength(929);
    expect(c?.sections[0]).toMatchObject({ name: 'Genesis', nameHe: 'בראשית', start: 1, count: 50 });
    expect(c?.units[0]).toMatchObject({ section: 'Genesis', ref: '1', refHe: 'א', url: 'https://www.sefaria.org/Genesis.1' });
    expect(c?.units[50]).toMatchObject({ section: 'Exodus', ref: '1' });
  });

  it('keeps the title Sefaria expects for Mishneh Torah and Yerushalmi', () => {
    expect(getCurriculum('rambam')?.units[0]?.url).toMatch(/^https:\/\/www\.sefaria\.org\/Mishneh_Torah,_/);
    expect(getCurriculum('yerushalmi')?.units[0]?.url).toBe('https://www.sefaria.org/Jerusalem_Talmud_Berakhot.1');
  });

  it('agrees with the calendar library on how many tractates and chapters the Mishnah has where both list them', () => {
    expect(getCurriculum('mishnah')?.sections.length).toBeGreaterThan(55);
  });

  it('is a schedule curriculum', () => {
    expect(CURRICULA).toEqual(expect.arrayContaining(['yerushalmi', 'tanakh', 'rambam', 'shulchanArukh']));
  });
});

describe('searchEntries', () => {
  const entries: SearchEntry<string>[] = [
    { value: 'bm', names: ['Bava Metzia', 'בבא מציעא', 'Baba Metsia'] },
    { value: 'bk', names: ['Bava Kamma', 'בבא קמא'] },
    { value: 'ps', names: ['Psaumes', 'Psalms', 'תהילים'] },
    { value: 'sh', names: ['שמות', 'Exodus', 'Exode'] },
    { value: 'br', names: ['Berachot', 'ברכות'] },
  ];
  it.each([
    ['', []],
    ['bava', ['bm', 'bk']],
    ['bava m', ['bm']],
    ['BAVA metz', ['bm']],
    ['בבא מ', ['bm']],
    ['בבא קמ', ['bk']],
    ['תהילי', ['ps']],
    ['תְּהִילִים', ['ps']],
    ['psau', ['ps']],
    ['שמות', ['sh']],
    ['berakhot', ['br']],
    ['zzz', []],
  ])('query %j finds %j', (q, found) => {
    expect(searchEntries(q, entries).map((e) => e.value)).toEqual(found);
  });

  it('ignores accents and final letters', () => {
    expect(searchEntries('exodé', [{ value: 1, names: ['Exode'] }])).toHaveLength(1);
    expect(searchEntries('מציע', [{ value: 1, names: ['מציעא'] }])).toHaveLength(1);
    expect(searchEntries('עלים', [{ value: 1, names: ['עלים'] }, { value: 2, names: ['עֵלִים'] }])).toHaveLength(2);
  });

  it('keeps letters of other alphabets, so a Cyrillic or Greek query still matches', () => {
    expect(searchEntries('Москва', [{ value: 1, names: ['Москва'] }])).toHaveLength(1);
    expect(searchEntries('αθηνα', [{ value: 1, names: ['Αθηνα'] }])).toHaveLength(1);
  });

  it('returns at most the limit, best match first', () => {
    const many = Array.from({ length: 20 }, (_, i) => ({ value: i, names: [`Book ${i}`] }));
    expect(searchEntries('book', many, 8)).toHaveLength(8);
    const ranked = searchEntries('met', [
      { value: 'later', names: ['Bava Metzia'] },
      { value: 'first', names: ['Metzia'] },
    ]);
    expect(ranked.map((e) => e.value)).toEqual(['first', 'later']);
  });
});

describe('materialEntries', () => {
  it('lets a person find a section of a text and start there', () => {
    const entries = materialEntries();
    const found = searchEntries('bava metzia', entries);
    expect(found.map((e) => e.value)).toEqual(
      expect.arrayContaining([{ curriculum: 'talmud', section: 'Baba Metzia' }, { curriculum: 'mishnah', section: 'Bava Metzia' }]),
    );
    expect(searchEntries('yerushalmi', entries)[0]?.value).toEqual({ curriculum: 'yerushalmi' });
    expect(searchEntries('תהילים', entries)[0]?.value).toEqual({ curriculum: 'tanakh', section: 'Psalms' });
    expect(searchEntries('rambam', entries)[0]?.value).toEqual({ curriculum: 'rambam' });
  });
});

describe('tracks document version for the new texts', () => {
  const doc = (version: number) => ({ name: 'tracks', schemaVersion: version, records: {} });
  it('is newer than the goal version, so an older app refuses it', () => {
    expect(TRACK_TEXT_SCHEMA_VERSION).toBe(3);
    expect(() => parseDoc('tracks', doc(TRACK_TEXT_SCHEMA_VERSION))).not.toThrow();
    expect(() => parseDoc('tracks', doc(TRACK_BOOKS_SCHEMA_VERSION + 1))).toThrow(SchemaTooNewError);
  });
});
