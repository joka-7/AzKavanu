// @vitest-environment happy-dom
import { act, cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { App } from '../src/App';
import { introSteps } from '../src/Introduction';
import { strings } from '../src/i18n';
import { renderWith, testServices } from './services';

const intro = () => screen.queryByRole('dialog', { name: 'How the app works' });
const press = async (name: string) => {
  const box = intro();
  if (!box) throw new Error('The introduction is not open');
  await act(async () => void fireEvent.click(within(box).getByRole('button', { name })));
};

describe('the introduction', () => {
  beforeEach(() => {
    history.replaceState(null, '', '/');
    localStorage.clear();
  });
  afterEach(cleanup);

  it.each(['en', 'he', 'fr'] as const)('has a line in %s for each step', (locale) => {
    for (const hasTracks of [true, false]) expect(strings[locale].introLines).toHaveLength(introSteps(hasTracks).length);
    for (const line of strings[locale].introLines) expect(line.trim()).not.toBe('');
  });

  it('opens on the first visit only, and goes forward, back and to the end', async () => {
    const services = await testServices();
    const { unmount } = renderWith(services, <App />);
    expect(intro()?.textContent).toContain('1 of 5');
    expect(within(intro()!).queryByRole('button', { name: 'Previous' })).toBeNull();

    await press('Next');
    expect(intro()?.textContent).toContain('2 of 5');
    await press('Previous');
    expect(intro()?.textContent).toContain('1 of 5');
    for (let step = 1; step < 5; step++) await press('Next');
    await press('Done');
    expect(intro()).toBeNull();
    expect(screen.getByRole('button', { name: 'Calendar' }).getAttribute('aria-current')).toBe('page');

    unmount();
    renderWith(services, <App />);
    expect(intro()).toBeNull();
  });

  it('does not come by itself to someone who has seen the tour it replaced, or who arrived by a link', async () => {
    localStorage.setItem('azk.tourSeen', '1');
    const { unmount } = renderWith(await testServices(), <App />);
    expect(intro()).toBeNull();
    unmount();

    localStorage.clear();
    history.replaceState(null, '', '/?from=elsewhere');
    renderWith(await testServices(), <App />);
    expect(intro()).toBeNull();
  });

  it('keeps the app from answering while it is open', async () => {
    renderWith(await testServices(), <App />);
    const shell = document.querySelector('.shell');
    expect(shell?.hasAttribute('inert')).toBe(true);
    await press('Close');
    expect(shell?.hasAttribute('inert')).toBe(false);
  });

  it('closes on Escape', async () => {
    renderWith(await testServices(), <App />);
    await act(async () => void fireEvent.keyDown(intro()!, { key: 'Escape' }));
    expect(intro()).toBeNull();
  });
});
