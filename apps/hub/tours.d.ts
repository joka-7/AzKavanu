export interface Slide {
  readonly he: string;
  readonly en: string;
  readonly fr: string;
  /** The path of an icon shown in place of a screenshot, where the screen cannot be shown. */
  readonly icon?: string;
}

export const TOURS: Readonly<Record<string, { readonly folder: string; readonly languages: readonly string[]; readonly slides: readonly Slide[] }>>;
