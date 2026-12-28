import { isRealDate, type ISODate } from './dates';

/** Where the user's own study apps live. Change here if either moves to another address. */
export const APP_BASE = {
  shasRadar: 'https://shas-radar.vercel.app',
  otVaOt: 'https://ot-va-ot.vercel.app',
  helechVaRuach: 'https://helech-va-ruach.vercel.app',
  kachMispar: 'https://kach-mispar.vercel.app/',
} as const;

export interface MishnahPoint {
  readonly chapter: number;
  readonly mishnah: number;
}

/** The page that explains the author's study apps and links to each of them (apps/hub). */
export const HUB_URL = 'https://joka-7-apps.vercel.app';

export type AppRef =
  | {
      kind: 'talmud';
      /** Hebrew tractate name as the Talmud app spells it. */
      tractate: string;
      daf: number;
      amud: 'a' | 'b';
      /** The last daf of a session that covers several, in the same tractate. */
      toDaf?: number;
      /** The day is `amud` alone (Amud Yomi), so "done" there must not mark the whole daf. */
      oneSide?: true;
    }
  | {
      kind: 'mishnah';
      /** Hebrew tractate name as the Talmud app spells it for the Mishnah, with its "משנה " prefix. */
      tractate: string;
      chapter: number;
      /** The first mishna of the day within `chapter`; without it the whole chapter is meant. */
      mishnah?: number;
      /** The last mishna of the day, when it is not `mishnah` alone. */
      to?: MishnahPoint;
    }
  | { kind: 'tanakh'; /** Hebrew book name as the Tanakh app spells it. */ book: string; chapter: number }
  /** The Tanakh app's weekly-portion page, which splits the portion into seven days. */
  | { kind: 'week' }
  | { kind: 'study'; /** The cycle's id in Helech va-Ruach (`/api/daily/cycles`). */ cycle: string; date: ISODate };

export interface AppLink {
  app: 'shasRadar' | 'otVaOt' | 'helechVaRuach';
  url: string;
}

/** The 37 tractates of the Babylonian Talmud that Shas Radar contains. */
export const SHAS_TRACTATES: ReadonlySet<string> = new Set([
  'ברכות', 'שבת', 'עירובין', 'פסחים', 'ראש השנה', 'יומא', 'סוכה', 'ביצה', 'תענית', 'מגילה', 'מועד קטן', 'חגיגה',
  'יבמות', 'כתובות', 'נדרים', 'נזיר', 'סוטה', 'גיטין', 'קידושין', 'בבא קמא', 'בבא מציעא', 'בבא בתרא', 'סנהדרין',
  'מכות', 'שבועות', 'עבודה זרה', 'הוריות', 'זבחים', 'מנחות', 'חולין', 'בכורות', 'ערכין', 'תמורה', 'כריתות', 'מעילה',
  'תמיד', 'נדה',
]);

/** The 63 tractates of the Mishnah that the Talmud app contains, as it spells them (without the "משנה " it puts in front). */
const MISHNAH_TRACTATES: ReadonlySet<string> = new Set([
  'ברכות', 'פאה', 'דמאי', 'כלאים', 'שביעית', 'תרומות', 'מעשרות', 'מעשר שני', 'חלה', 'ערלה', 'ביכורים', 'שבת',
  'עירובין', 'פסחים', 'שקלים', 'יומא', 'סוכה', 'ביצה', 'ראש השנה', 'תענית', 'מגילה', 'מועד קטן', 'חגיגה', 'יבמות',
  'כתובות', 'נדרים', 'נזיר', 'סוטה', 'גיטין', 'קידושין', 'בבא קמא', 'בבא מציעא', 'בבא בתרא', 'סנהדרין', 'מכות',
  'שבועות', 'עדיות', 'עבודה זרה', 'אבות', 'הוריות', 'זבחים', 'מנחות', 'חולין', 'בכורות', 'ערכין', 'תמורה', 'כריתות',
  'מעילה', 'תמיד', 'מדות', 'קינים', 'כלים', 'אהלות', 'נגעים', 'פרה', 'טהרות', 'מקואות', 'נדה', 'מכשירין', 'זבים',
  'טבול יום', 'ידים', 'עוקצים',
]);

/** Where the calendar library's Hebrew spelling differs from the Talmud app's, once vowel marks are removed. */
const MISHNAH_SPELLING: Record<string, string> = { 'מקוואות': 'מקואות' };

/** Calendar-library (English) book names → the Hebrew names the Tanakh app uses. */
const TANAKH_BOOKS: Record<string, string> = {
  Genesis: 'בראשית', Exodus: 'שמות', Leviticus: 'ויקרא', Numbers: 'במדבר', Deuteronomy: 'דברים',
  Joshua: 'יהושע', Judges: 'שופטים', 'I Samuel': 'שמואל א', 'II Samuel': 'שמואל ב', 'I Kings': 'מלכים א', 'II Kings': 'מלכים ב',
  Isaiah: 'ישעיהו', Jeremiah: 'ירמיהו', Ezekiel: 'יחזקאל', Hosea: 'הושע', Joel: 'יואל', Amos: 'עמוס', Obadiah: 'עובדיה',
  Jonah: 'יונה', Micah: 'מיכה', Nachum: 'נחום', Nahum: 'נחום', Habakkuk: 'חבקוק', Zephaniah: 'צפניה', Haggai: 'חגי',
  Zechariah: 'זכריה', Malachi: 'מלאכי', Psalms: 'תהילים', Proverbs: 'משלי', Job: 'איוב', 'Song of Songs': 'שיר השירים',
  Ruth: 'רות', Lamentations: 'איכה', Ecclesiastes: 'קהלת', Esther: 'אסתר', Daniel: 'דניאל', Ezra: 'עזרא', Nehemiah: 'נחמיה',
  'I Chronicles': 'דברי הימים א', 'II Chronicles': 'דברי הימים ב',
};

/** First chapter of each weekly portion (for a combined portion, the first of the two). */
const PARASHA_START: Record<string, [string, number]> = {
  Bereshit: ['Genesis', 1], Noach: ['Genesis', 6], 'Lech-Lecha': ['Genesis', 12], Vayera: ['Genesis', 18],
  'Chayei Sara': ['Genesis', 23], Toldot: ['Genesis', 25], Vayetzei: ['Genesis', 28], Vayishlach: ['Genesis', 32],
  Vayeshev: ['Genesis', 37], Miketz: ['Genesis', 41], Vayigash: ['Genesis', 44], Vayechi: ['Genesis', 47],
  Shemot: ['Exodus', 1], Vaera: ['Exodus', 6], Bo: ['Exodus', 10], Beshalach: ['Exodus', 13], Yitro: ['Exodus', 18],
  Mishpatim: ['Exodus', 21], Terumah: ['Exodus', 25], Tetzaveh: ['Exodus', 27], 'Ki Tisa': ['Exodus', 30],
  Vayakhel: ['Exodus', 35], Pekudei: ['Exodus', 38],
  Vayikra: ['Leviticus', 1], Tzav: ['Leviticus', 6], Shmini: ['Leviticus', 9], Tazria: ['Leviticus', 12],
  Metzora: ['Leviticus', 14], 'Achrei Mot': ['Leviticus', 16], Kedoshim: ['Leviticus', 19], Emor: ['Leviticus', 21],
  Behar: ['Leviticus', 25], Bechukotai: ['Leviticus', 26],
  Bamidbar: ['Numbers', 1], Nasso: ['Numbers', 4], "Beha'alotcha": ['Numbers', 8], "Sh'lach": ['Numbers', 13],
  Korach: ['Numbers', 16], Chukat: ['Numbers', 19], Balak: ['Numbers', 22], Pinchas: ['Numbers', 25],
  Matot: ['Numbers', 30], Masei: ['Numbers', 33],
  Devarim: ['Deuteronomy', 1], Vaetchanan: ['Deuteronomy', 3], Eikev: ['Deuteronomy', 7], "Re'eh": ['Deuteronomy', 11],
  Shoftim: ['Deuteronomy', 16], 'Ki Teitzei': ['Deuteronomy', 21], 'Ki Tavo': ['Deuteronomy', 26],
  Nitzavim: ['Deuteronomy', 29], Vayeilech: ['Deuteronomy', 31], "Ha'azinu": ['Deuteronomy', 32],
  'Vezot Haberakhah': ['Deuteronomy', 33],
};

export function talmudRef(hebrewTractate: string, daf: number, amud: 'a' | 'b' = 'a', toDaf?: number): AppRef | null {
  if (!SHAS_TRACTATES.has(hebrewTractate) || !Number.isInteger(daf) || daf < 2) return null;
  const base = { kind: 'talmud', tractate: hebrewTractate, daf, amud } as const;
  return toDaf !== undefined && Number.isInteger(toDaf) && toDaf > daf ? { ...base, toDaf } : base;
}

export function mishnahRef(hebrewTractate: string, chapter: number, mishnah?: number, to?: MishnahPoint): AppRef | null {
  const plain = hebrewTractate.replace(/[\u0591-\u05C7]/g, ''); // the library adds vowel marks to a few names
  const name = MISHNAH_SPELLING[plain] ?? plain;
  if (!MISHNAH_TRACTATES.has(name) || !Number.isInteger(chapter) || chapter < 1) return null;
  const base = { kind: 'mishnah', tractate: `משנה ${name}`, chapter } as const;
  if (mishnah === undefined || !Number.isInteger(mishnah) || mishnah < 1) return base;
  return to ? { ...base, mishnah, to } : { ...base, mishnah };
}

/** One side of a daf, as in Amud Yomi. */
export function amudRef(hebrewTractate: string, daf: number, amud: 'a' | 'b'): AppRef | null {
  const ref = talmudRef(hebrewTractate, daf, amud);
  return ref?.kind === 'talmud' ? { ...ref, oneSide: true } : null;
}

/** Where the day's mishnayot are in one tractate: "chapter:mishna" of the first and of the last. A day
 * that runs on into the next tractate is marked to the end of this one. */
export function mishnahDayRef(hebrewTractate: string, firstRef: string, lastRef: string, sameTractate: boolean): AppRef | null {
  const point = (ref: string): MishnahPoint | null => {
    const found = /^(\d+):(\d+)$/.exec(ref);
    return found ? { chapter: Number(found[1]), mishnah: Number(found[2]) } : null;
  };
  const first = point(firstRef);
  const last = point(lastRef);
  if (!first || !last) return mishnahRef(hebrewTractate, parseInt(firstRef, 10));
  if (!sameTractate) return mishnahRef(hebrewTractate, first.chapter, first.mishnah, { chapter: 999, mishnah: 999 });
  const alone = last.chapter === first.chapter && last.mishnah === first.mishnah;
  return mishnahRef(hebrewTractate, first.chapter, first.mishnah, alone ? undefined : last);
}

export function tanakhRef(englishBook: string, chapter: number): AppRef | null {
  const book = TANAKH_BOOKS[englishBook];
  return book && Number.isInteger(chapter) && chapter >= 1 ? { kind: 'tanakh', book, chapter } : null;
}

/** The daily cycles of Helech va-Ruach, by the calendar library's name for each. */
const HELECH_CYCLES: ReadonlyMap<string, string> = new Map([
  ['rambam1', 'rambam-1'],
  ['rambam3', 'rambam-3'],
  ['kitzurShulchanAruch', 'kitzur-shulchan-arukh'],
  ['arukhHaShulchanYomi', 'arukh-hashulchan'],
  ['shemiratHaLashon', 'shemirat-halashon'],
  ['chofetzChaim', 'chafetz-chaim'],
  ['seferHaMitzvot', 'sefer-hamitzvot'],
  ['dirshuDafHalacha', 'dirshu-daf-halacha'],
]);

export function studyRef(calendarCycle: string, date: ISODate): AppRef | null {
  const cycle = HELECH_CYCLES.get(calendarCycle);
  return cycle ? { kind: 'study', cycle, date } : null;
}

/** The week's page, not one chapter: the Tanakh app already shows the current portion by day. */
export function parashaRef(parasha: string): AppRef | null {
  return parasha in PARASHA_START ? { kind: 'week' } : null;
}

export function hasParashaStart(parasha: string): boolean {
  return parasha in PARASHA_START;
}

/** Which day of which track a link was followed from, so the app can send "done" back. */
export interface LinkOrigin {
  trackId: string;
  date: ISODate;
}

/**
 * Links that open the day's page directly in the user's own apps. With an `origin`, the link
 * carries it (`?kavanu=<track>&day=<date>`) and the app offers a button that returns here.
 */
/** `/<mishna>` or `/<mishna>-<chapter>:<mishna>`: what narrows the page to the day's mishnayot. */
function mishnahSuffix(ref: Extract<AppRef, { kind: 'mishnah' }>): string {
  if (ref.mishnah === undefined) return '';
  return `/${ref.mishnah}${ref.to ? `-${ref.to.chapter}:${ref.to.mishnah}` : ''}`;
}

export function resolveAppLinks(session: { appRef?: AppRef | undefined }, origin?: LinkOrigin): AppLink[] {
  const ref = session.appRef;
  if (!ref) return [];
  const from = origin ? `?kavanu=${encodeURIComponent(origin.trackId)}&day=${origin.date}` : '';
  switch (ref.kind) {
    case 'talmud':
      return [{ app: 'shasRadar', url: `${APP_BASE.shasRadar}/${from}${from && ref.oneSide ? '&side=1' : ''}#/daf/${encodeURIComponent(ref.tractate)}/${ref.daf}/${ref.amud}${ref.toDaf ? `-${ref.toDaf}` : ''}` }];
    case 'mishnah':
      return [{ app: 'shasRadar', url: `${APP_BASE.shasRadar}/${from}#/mishnah/${encodeURIComponent(ref.tractate)}/${ref.chapter}${mishnahSuffix(ref)}` }];
    case 'tanakh':
      return [{ app: 'otVaOt', url: `${APP_BASE.otVaOt}/${from}#/read/${encodeURIComponent(ref.book)}/${ref.chapter}` }];
    case 'week':
      return [{ app: 'otVaOt', url: `${APP_BASE.otVaOt}/${from}#/week` }];
    case 'study':
      return [{ app: 'helechVaRuach', url: `${APP_BASE.helechVaRuach}/${from}#/daily/${encodeURIComponent(ref.cycle)}/${ref.date}` }];
  }
}

/** What the apps send back: `#done=<track>&day=<date>`, read when Az Kavanu opens. */
export function parseDoneHash(hash: string): LinkOrigin | null {
  const match = /^#done=([^&]{1,100})&day=(\d{4}-\d{2}-\d{2})$/.exec(hash);
  const [, track, date] = match ?? [];
  if (!track || !date || !isRealDate(date)) return null;
  try {
    return { trackId: decodeURIComponent(track), date };
  } catch {
    return null; // a malformed %-escape
  }
}
