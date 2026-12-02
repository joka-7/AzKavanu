export interface Slide {
  readonly he: string;
  readonly en: string;
  readonly fr: string;
}

export const TOURS: Readonly<Record<string, { readonly folder: string; readonly slides: readonly Slide[] }>>;
