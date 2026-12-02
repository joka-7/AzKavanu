import { APP_BASE, HUB_URL } from '@kavanu/core';
import { describe, expect, it } from 'vitest';
// The page's script imports its screens, so a linter that follows imports sees a module with no default export.
// oxlint-disable-next-line import/default
import hub from '../../hub/hub.js?raw';

describe('the page of the author’s apps (apps/hub)', () => {
  it.each(Object.entries(APP_BASE))('links to %s at the address Az Kavanu links to', (_name, address) => {
    expect(hub).toContain(`url: '${address}'`);
  });

  it('links to Az Kavanu itself at the address the apps send people back to', () => {
    expect(hub).toContain("url: 'https://kavanu-yahad.vercel.app'");
  });

  it('is the page the settings link to, at a Vercel address of its own', () => {
    expect(HUB_URL).toMatch(/^https:\/\/[a-z0-9-]+\.vercel\.app$/);
  });

  it('describes every app it links to in all three languages', () => {
    const apps = [...hub.matchAll(/\{ id: '(\w+)'/g)].map((found) => found[1]);
    expect(apps).toHaveLength(5);
    for (const app of apps) {
      expect(hub.match(new RegExp(`\\b${app}: \\[`, 'g'))).toHaveLength(3);
    }
  });
});

describe('the screens shown for each app on the page of the apps', async () => {
  const { TOURS } = await import('../../hub/tours.js');
  const images = import.meta.glob('../../hub/tour/*/*.webp');

  it.each(Object.entries(TOURS))('%s has a screenshot and a line in all three languages for each screen', (_app, tour) => {
    expect(tour.slides.length).toBeGreaterThan(0);
    tour.slides.forEach((slide, index) => {
      if (!slide.icon) expect(Object.keys(images)).toContain(`../../hub/tour/${tour.folder}/${index + 1}.webp`);
      for (const locale of ['he', 'en', 'fr'] as const) expect(slide[locale].trim()).not.toBe('');
    });
  });

  it('is offered for every app that has one, by a button that opens the dialog', () => {
    expect(hub).toContain("import { TOURS } from './tours.js'");
    expect(hub).toContain('tour.showModal()');
  });
});
