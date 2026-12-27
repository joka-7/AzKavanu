import { describe, expect, it } from 'vitest';
import { strings } from '../src/i18n';
import { TOUR_SCREENSHOTS, TOUR_SLIDES } from '../src/TourDialog';

describe('the tour of the app', () => {
  const images = import.meta.glob('../public/tour/*/*.webp');

  it.each(['en', 'he', 'fr'] as const)('has a line in %s for each screen', (locale) => {
    expect(strings[locale].tourSlides).toHaveLength(TOUR_SLIDES);
    for (const line of strings[locale].tourSlides) expect(line.trim()).not.toBe('');
  });

  it.each(['en', 'he', 'fr'] as const)('has a %s screenshot for each screen but the last, which an icon stands for', (locale) => {
    for (let n = 1; n <= TOUR_SCREENSHOTS; n++) expect(Object.keys(images)).toContain(`../public/tour/${locale}/${n}.webp`);
  });
});
