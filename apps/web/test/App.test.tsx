// @vitest-environment happy-dom
import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { App } from '../src/App';
import { renderWith, testServices } from './services';

/** Let a lazily loaded screen appear, inside act so React applies it; React holds back a Suspense reveal for up to 300 ms. */
const settle = () => act(async () => new Promise((resolve) => setTimeout(resolve, 400)));

/** The visible name of the tab marked current; the Settings tab is an icon, named by its label. */
function currentTab(): string | null {
  const tab = document.querySelector('[aria-current="page"]');
  return tab?.textContent || tab?.getAttribute('aria-label') || null;
}

describe('App', () => {
  // The screens App loads on demand: compiled once up front, so a test does not wait on the first load.
  beforeAll(async () => {
    await Promise.all([import('../src/views/SettingsView'), import('../src/views/GroupsView'), import('../src/views/TracksView')]);
  });
  beforeEach(() => history.replaceState(null, '', '/'));
  afterEach(cleanup);

  it('offers a link that skips the tabs to the main content, for keyboard and screen-reader users', async () => {
    renderWith(await testServices(), <App />);

    const skip = screen.getByRole('link', { name: 'Skip to main content' });

    expect(skip.getAttribute('href')).toBe('#main');
    expect(document.getElementById('main')?.tagName).toBe('MAIN');
  });

  it.each([
    ['normal', '100%'],
    ['large', '125%'],
    ['larger', '150%'],
  ])('scales all text to the saved %s text size', async (size, expected) => {
    const services = await testServices();
    await services.repo.setSetting('textSize', size);

    renderWith(services, <App />);

    expect(document.documentElement.style.fontSize).toBe(expected);
  });

  it.each([
    ['en', 'ltr', 'Calendar'],
    ['he', 'rtl', 'לוח'],
    ['fr', 'ltr', 'Calendrier'],
  ])('shows the %s interface in its own language and direction', async (locale, dir, calendarTab) => {
    const services = await testServices();
    await services.repo.setSetting('locale', locale);

    renderWith(services, <App />);

    expect(document.documentElement.lang).toBe(locale);
    expect(document.documentElement.dir).toBe(dir);
    expect(currentTab()).toBe(calendarTab);
  });

  it('opens the Groups tab for an invitation link opened in a tab that already shows the app', async () => {
    renderWith(await testServices(), <App />);
    expect(currentTab()).toBe('Calendar');

    await act(async () => {
      location.hash = '#join=abcdefghij12';
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    });

    expect(currentTab()).toBe('Groups');
  });

  it('stays on the current tab when the language changes while an invitation is pending', async () => {
    history.replaceState(null, '', '/#join=abcdefghij12');
    renderWith(await testServices(), <App />);
    await settle(); // happy-dom fires a late hashchange for the URL set above
    fireEvent.click(screen.getByRole('button', { name: 'Settings' }));
    await settle(); // the Settings screen loads on demand
    fireEvent.click(screen.getByRole('button', { name: 'עברית' }));
    await settle();

    expect(screen.getByRole('button', { name: 'English' })).toBeTruthy(); // the language did change
    expect(currentTab()).toBe('הגדרות');
  });

  it('warns when this browser will not keep the data', async () => {
    renderWith(await testServices({ persistent: false }), <App />);
    expect(screen.getByRole('alert').textContent).toContain('lost when the page closes');
  });
});
