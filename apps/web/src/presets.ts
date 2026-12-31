import type { CurriculumId, FixedCycle } from '@kavanu/core';
import type { strings } from './i18n';

type T = (typeof strings)['en'];

/** `reviews` is the Talmud with built-in reviews, which has a schedule of its own. */
export type Material = 'cycle' | 'reviews' | Exclude<CurriculumId, 'custom'> | 'units' | 'none';
export type When = 'daily' | 'weekly' | 'monthly' | 'perWeek' | 'perMonth';

/** Starting values for the track form; everything stays editable afterwards. */
export interface Preset {
  key: string;
  /** Either an established cycle (named from the cycle table) or a label from the strings. */
  cycle?: FixedCycle;
  label?: (t: T) => string;
  material: Material;
  when?: When;
  times?: number;
  daysOfWeek?: number[];
  unitLabel?: (t: T) => string;
  totalUnits?: number;
  urlTemplate?: string;
  /** What the finish-by date means for this preset; an exam has a fixed date, anything else a hoped-for one. */
  goal?: 'exam';
}

const cycle = (c: FixedCycle, extra: Partial<Preset> = {}): Preset => ({ key: c, cycle: c, material: 'cycle', when: 'daily', ...extra });

interface PresetGroup {
  title: (t: T) => string;
  presets: Preset[];
}

/** Top-level fields. A category with `groups` shows them as tabs so only one list is visible at a time. */
export interface Category {
  key: string;
  title: (t: T) => string;
  groups?: PresetGroup[];
  presets?: Preset[];
}

const named = (key: string, label: (t: T) => string, extra: Partial<Preset> = {}): Preset => ({
  key,
  label,
  material: 'none',
  when: 'perWeek',
  times: 2,
  ...extra,
});

const JUDAISM: PresetGroup[] = [
  {
    title: (t) => t.catTalmud,
    presets: [
      cycle('dafYomi'),
      { key: 'reviews', label: (t) => t.pReviews, material: 'reviews', when: 'daily' },
      { key: 'talmudOwn', label: (t) => t.pTalmudOwn, material: 'talmud', when: 'perWeek', times: 2 },
      cycle('dirshuAmudYomi'),
      cycle('dafWeekly'),
      cycle('yerushalmi-vilna'),
    ],
  },
  {
    title: (t) => t.catMishnah,
    presets: [
      cycle('mishnaYomi'),
      { key: 'mishnahOwn', label: (t) => t.pMishnahOwn, material: 'mishnah', when: 'perWeek', times: 2 },
      cycle('perekYomi'),
    ],
  },
  {
    title: (t) => t.catHalacha,
    presets: [
      cycle('dirshuDafHalacha'),
      cycle('kitzurShulchanAruch'),
      {
        key: 'kitzurOwn',
        label: (t) => t.pKitzurOwn,
        material: 'units',
        when: 'perWeek',
        times: 2,
        unitLabel: (t) => t.unitSiman,
        totalUnits: 221,
        urlTemplate: 'https://www.sefaria.org/Kitzur_Shulchan_Arukh.{firstUnit}?lang=bi',
      },
      {
        key: 'mbOwn',
        label: (t) => t.pMishnahBeruraOwn,
        material: 'units',
        when: 'perWeek',
        times: 2,
        unitLabel: (t) => t.unitSiman,
        totalUnits: 697,
        urlTemplate: 'https://www.sefaria.org/Mishnah_Berurah.{firstUnit}?lang=bi',
      },
      { key: 'rambamOwn', label: (t) => t.pRambamOwn, material: 'rambam', when: 'perWeek', times: 2 },
      { key: 'shulchanArukhOwn', label: (t) => t.pShulchanArukhOwn, material: 'shulchanArukh', when: 'perWeek', times: 2 },
      cycle('arukhHaShulchanYomi'),
      cycle('rambam1'),
      cycle('rambam3'),
      cycle('seferHaMitzvot'),
    ],
  },
  {
    title: (t) => t.catTanakh,
    presets: [cycle('parasha', { when: 'perWeek', times: 1 }), named('shnayimMikra', (t) => t.pShnayimMikra, { when: 'daily', urlTemplate: 'https://ot-va-ot.vercel.app/#/week' }), cycle('nachYomi'), cycle('929'), cycle('tanakhYomi'), cycle('psalms')],
  },
  {
    title: (t) => t.catMussar,
    presets: [cycle('chofetzChaim'), cycle('shemiratHaLashon'), cycle('tanyaYomi')],
  },
];

const LANGUAGES: PresetGroup[] = [
  {
    title: (t) => t.grpLearnLanguage,
    presets: [
      named('english', (t) => t.pEnglish, { times: 3 }),
      named('hebrew', (t) => t.pHebrew, { times: 3 }),
      named('arabic', (t) => t.pArabic, { times: 3 }),
      named('spanish', (t) => t.pSpanish, { times: 3 }),
      named('french', (t) => t.pFrench, { times: 3 }),
      named('russian', (t) => t.pRussian, { times: 3 }),
      named('german', (t) => t.pGerman, { times: 3 }),
      named('language', (t) => t.pOtherLanguage, { times: 3 }),
    ],
  },
  {
    title: (t) => t.grpLanguagePractice,
    presets: [
      named('vocabulary', (t) => t.pVocabulary, { material: 'units', when: 'daily', unitLabel: (t) => t.unitWordList }),
      named('listening', (t) => t.pListening, { when: 'daily' }),
      named('conversation', (t) => t.pConversation, { times: 1 }),
      named('writing', (t) => t.pWriting, { times: 2 }),
    ],
  },
];

export const CATEGORIES: Category[] = [
  { key: 'judaism', title: (t) => t.catJudaism, groups: JUDAISM },
  { key: 'languages', title: (t) => t.catLanguages, groups: LANGUAGES },
  {
    key: 'studies',
    title: (t) => t.catStudies,
    presets: [
      named('exam', (t) => t.pExam, { material: 'units', when: 'weekly', daysOfWeek: [0, 1, 2, 3, 4], unitLabel: (t) => t.unitTopic, goal: 'exam' }),
      named('course', (t) => t.pCourse, { material: 'units', unitLabel: (t) => t.unitLesson }),
      named('problems', (t) => t.pProblems, { material: 'units', unitLabel: (t) => t.unitExercise, when: 'weekly', daysOfWeek: [0, 1, 2, 3, 4] }),
      named('thesis', (t) => t.pThesis, { times: 3 }),
      named('homework', (t) => t.pHomework, { when: 'weekly', daysOfWeek: [0, 1, 2, 3, 4] }),
    ],
  },
  {
    key: 'reading',
    title: (t) => t.catReading,
    presets: [
      named('book', (t) => t.pBook, { material: 'units', unitLabel: (t) => t.unitChapter }),
      named('bookPages', (t) => t.pBookPages, { material: 'units', unitLabel: (t) => t.unitPage, when: 'daily' }),
      named('articles', (t) => t.pArticles, { when: 'daily' }),
      named('audiobook', (t) => t.pAudiobook, { material: 'units', unitLabel: (t) => t.unitChapter }),
      named('podcast', (t) => t.pPodcast, { material: 'units', unitLabel: (t) => t.unitEpisode }),
    ],
  },
  {
    key: 'skills',
    title: (t) => t.catSkills,
    presets: [
      named('instrument', (t) => t.pInstrument, { when: 'daily' }),
      named('coding', (t) => t.pCoding, { times: 3 }),
      named('drawing', (t) => t.pDrawing, { times: 3 }),
      named('exercise', (t) => t.pExercise, { times: 3 }),
      named('mindfulness', (t) => t.pMindfulness, { when: 'daily' }),
    ],
  },
  { key: 'other', title: (t) => t.catOther, presets: [named('custom', (t) => t.pCustom, { when: 'daily' })] },
];

export function curriculumOf(material: Material): CurriculumId {
  return material === 'cycle' || material === 'reviews' || material === 'units' || material === 'none' ? 'custom' : material;
}
