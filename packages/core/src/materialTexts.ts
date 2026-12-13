import { MATERIAL_TEXTS as SEFARIA_TEXTS } from './materialsData';
import type { MaterialText } from './materials';
import { READING_TEXT } from './readingData';

/** Every text known by its structure: the Jewish ones generated from Sefaria, and the classic books. */
export const MATERIAL_TEXTS: readonly MaterialText[] = [...SEFARIA_TEXTS, READING_TEXT];
