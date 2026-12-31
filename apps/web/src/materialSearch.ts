import {
  FIXED_CYCLES,
  MATERIAL_TEXTS,
  getCurriculum,
  materialEntries,
  reviewVolumes,
  searchEntries,
  type CurriculumId,
  type FixedCycle,
  type MaterialRef,
  type SearchEntry,
} from '@kavanu/core';
import { cycleNames, strings } from './i18n';

type T = (typeof strings)['en'];

/** What a person can start from the search box on the new-track screen. */
export type Pick = { kind: 'cycle'; cycle: FixedCycle } | { kind: 'reviews' } | { kind: 'text'; ref: MaterialRef };

export interface Suggestion {
  pick: Pick;
  label: string;
}

/** The name of a whole text in the interface language. */
export function textName(id: CurriculumId, locale: string, t: T): string {
  if (id === 'talmud') return t.catTalmud;
  if (id === 'mishnah') return t.catMishnah;
  const text = MATERIAL_TEXTS.find((x) => x.id === id);
  if (!text) return '';
  return locale === 'he' ? text.he : locale === 'fr' ? text.fr : text.en;
}

/** The name of one section (tractate, book, part) in the interface language. */
export function sectionName(curriculum: CurriculumId, section: string, locale: string): string {
  if (locale === 'he') return getCurriculum(curriculum)?.sections.find((s) => s.name === section)?.nameHe ?? section;
  if (locale === 'fr') return MATERIAL_TEXTS.find((x) => x.id === curriculum)?.sections.find((s) => s.en === section)?.fr ?? section;
  return section;
}

/** The tractates studied together with this one in the order with reviews, itself first or among them. */
export function volumeName(tractate: string, locale: string): string {
  const sections = reviewVolumes().find((v) => v.sections.some((x) => x.name === tractate))?.sections ?? [];
  return sections.map((x) => sectionName('talmud', x.name, locale)).join(', ') || tractate;
}

function refLabel(ref: MaterialRef, locale: string, t: T): string {
  const text = textName(ref.curriculum, locale, t);
  return ref.section === undefined ? text : `${sectionName(ref.curriculum, ref.section, locale)} · ${text}`;
}

// Built once: the Talmud and Mishnah lists take a moment to compute.
let entries: SearchEntry<Pick>[] | null = null;
function allEntries(): SearchEntry<Pick>[] {
  entries ??= [
    ...FIXED_CYCLES.map((cycle): SearchEntry<Pick> => ({
      value: { kind: 'cycle', cycle },
      names: [cycleNames.en[cycle], cycleNames.he[cycle], cycleNames.fr[cycle]],
    })),
    { value: { kind: 'reviews' }, names: [strings.en.pReviews, strings.he.pReviews, strings.fr.pReviews] },
    ...materialEntries().map((e): SearchEntry<Pick> => ({ value: { kind: 'text', ref: e.value }, names: e.names })),
  ];
  return entries;
}

function pickLabel(pick: Pick, locale: string, t: T): string {
  switch (pick.kind) {
    case 'cycle':
      return cycleNames[locale === 'he' || locale === 'fr' ? locale : 'en'][pick.cycle];
    case 'reviews':
      return t.pReviews;
    case 'text':
      return refLabel(pick.ref, locale, t);
  }
}

export function suggestionsFor(query: string, locale: string, t: T): Suggestion[] {
  return searchEntries(query, allEntries()).map(({ value }) => ({
    pick: value,
    label: pickLabel(value, locale, t),
  }));
}
