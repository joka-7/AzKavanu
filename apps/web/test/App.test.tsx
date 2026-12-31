// @vitest-environment happy-dom
import { act, cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { App } from '../src/App';
import { GroupManager, MemoryGroupFiles, MemoryStore, Repository, WebCryptoSigner } from '@kavanu/core';
import { SyncController } from '../src/services';
import { answerConfirm, renderWith, testServices } from './services';

/** Drive connected with group access, and groups kept in memory instead of Drive. */
class ConnectedSync extends SyncController {
  override get connected(): boolean {
    return true;
  }
  override hasGroupAccess(): boolean {
    return true;
  }
}

async function connectedServices() {
  const store = new MemoryStore();
  const repo = new Repository(store, 'dev_dana');
  await repo.load();
  const sync = new ConnectedSync(repo, store, null);
  sync.groups = new GroupManager(repo, store, new MemoryGroupFiles(), new WebCryptoSigner(store), () => '2026-11-12');
  return testServices({ repo, sync });
}

/** Let a lazily loaded screen appear, inside act so React applies it; React holds back a Suspense reveal for up to 300 ms. */
const settle = () => act(async () => new Promise((resolve) => setTimeout(resolve, 400)));

/** The visible name of the tab marked current; the Settings tab is an icon, named by its label. */
function currentTab(): string | null {
  const tab = document.querySelector('[aria-current="page"]');
  return tab?.textContent || tab?.getAttribute('aria-label') || null;
}

/** The screen picked in the switch at the top of a section that has two. */
function currentScreen(): string | null {
  return document.querySelector('.screen-switch [aria-pressed="true"] span')?.textContent ?? null;
}

describe('App', () => {
  // The screens App loads on demand: compiled once up front, so a test does not wait on the first load.
  beforeAll(async () => {
    await Promise.all([import('../src/views/SettingsView'), import('../src/views/GroupsView'), import('../src/views/TracksView')]);
  });
  beforeEach(() => {
    history.replaceState(null, '', '/');
    localStorage.clear();
    localStorage.setItem('azk.tourSeen', '1');
  });
  afterEach(cleanup);

  it('offers a link that skips the tabs to the main content, for keyboard and screen-reader users', async () => {
    renderWith(await testServices(), <App />);

    const skip = screen.getByRole('link', { name: 'Skip to main content' });

    expect(skip.getAttribute('href')).toBe('#main');
    expect(document.getElementById('main')?.tagName).toBe('MAIN');
  });

  it.each([
    ['small', '90%'],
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

  it('opens the chooser of a new track from the first screen, and the list itself on a later visit', async () => {
    renderWith(await testServices(), <App />);
    fireEvent.click(await screen.findByRole('button', { name: 'Add your first track' }));
    expect(await screen.findByRole('searchbox')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Calendar' }));
    fireEvent.click(screen.getByRole('button', { name: 'My study' }));
    expect(await screen.findByRole('button', { name: 'New track' })).toBeTruthy();
    expect(screen.queryByRole('searchbox')).toBeNull();
  });

  it('opens Study groups for an invitation link opened in a tab that already shows the app', async () => {
    renderWith(await testServices(), <App />);
    expect(currentTab()).toBe('Calendar');

    await act(async () => {
      location.hash = '#join=abcdefghij12';
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    });

    expect(currentTab()).toBe('Together');
    expect(currentScreen()).toBe('Study groups');

    // Leaving and coming back finds the invitation still waiting, not the meetings.
    fireEvent.click(screen.getByRole('button', { name: 'Calendar' }));
    fireEvent.click(screen.getByRole('button', { name: 'Together' }));
    expect(currentScreen()).toBe('Study groups');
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

  it('makes the tab the visitor opens a history entry, so Back can return to the one before', async () => {
    renderWith(await testServices(), <App />);
    expect(history.state).toEqual({ kavanuTab: 'calendar' });

    fireEvent.click(screen.getByRole('button', { name: 'My study' }));
    await settle(); // the Tracks screen loads on demand

    expect(history.state).toEqual({ kavanuTab: 'tracks' });
    expect(currentTab()).toBe('My study');
    expect(currentScreen()).toBe('Tracks');
  });

  it.each([
    ['an entry made for the Tracks tab', { kavanuTab: 'tracks' }, 'My study', 'Tracks'],
    ['an entry made for the Progress screen', { kavanuTab: 'progress' }, 'My study', 'Progress'],
    ['an entry that names no tab', null, 'Calendar', null],
    ['an entry that names a tab there is not', { kavanuTab: 'nowhere' }, 'Calendar', null],
  ])('shows the tab of the history entry Back arrives at: %s', async (_name, state, expected, expectedScreen) => {
    renderWith(await testServices(), <App />);
    await settle();

    await act(async () => {
      window.dispatchEvent(new PopStateEvent('popstate', { state }));
    });
    await settle();

    expect(currentTab()).toBe(expected);
    expect(currentScreen()).toBe(expectedScreen);
  });

  it('shows three tabs, and no switch above the calendar', async () => {
    renderWith(await testServices(), <App />);

    expect(within(screen.getByRole('navigation')).getAllByRole('button').map((b) => b.textContent)).toEqual(['Calendar', 'My study', 'Together']);
    expect(currentScreen()).toBeNull();
    expect(screen.getByRole('main').className).toBe('main');
  });

  it.each([
    ['My study', ['Tracks', 'Progress']],
    ['Together', ['Meetings', 'Study groups']],
  ])('%s opens its first screen and switches to the other, which is a history entry too', async (tab, [first, second]) => {
    renderWith(await testServices(), <App />);
    fireEvent.click(screen.getByRole('button', { name: tab }));
    await settle();
    expect(currentScreen()).toBe(first);
    expect(screen.getByRole('main').className).toBe('main sided');

    fireEvent.click(within(screen.getByRole('group', { name: tab })).getByRole('button', { name: second! }));
    await settle();
    expect(currentScreen()).toBe(second);
    expect(currentTab()).toBe(tab);
    // The page takes the second side's colour with it.
    expect(screen.getByRole('main').className).toBe('main sided second-side');

    // The section's own tab does not throw the person back to its first screen.
    fireEvent.click(screen.getByRole('button', { name: tab }));
    expect(currentScreen()).toBe(second);
  });

  it('opens the screen a link names, and names the screen moved to in the address', async () => {
    history.replaceState(null, '', '/#settings');
    renderWith(await testServices(), <App />);
    await settle();
    const opened = currentTab();

    fireEvent.click(screen.getByRole('button', { name: 'My study' }));

    expect([opened, location.hash]).toEqual(['Settings', '#tracks']);
  });

  it('puts the day being looked at in the address', async () => {
    history.replaceState(null, '', '/#calendar/2026-01-05');
    renderWith(await testServices(), <App />);

    fireEvent.click(screen.getByRole('button', { name: 'Next day' }));

    expect(location.hash).toBe('#calendar/2026-01-06');
  });

  describe('a link that fills in a meeting', () => {
    const link = '/#meeting=1&name=Study%20evening&start=2026-11-20T19:30&tz=UTC&dur=90';

    it('fills the new-meeting form on the Meetings screen, is cleared from the address, and does not come back once left', async () => {
      history.replaceState(null, '', link);
      renderWith(await connectedServices(), <App />);
      await settle();

      expect(currentTab()).toBe('Together');
      expect(currentScreen()).toBe('Meetings');
      expect(location.hash).toBe('#meetings');
      expect(screen.getByLabelText<HTMLInputElement>('Meeting name').value).toBe('Study evening');

      fireEvent.click(screen.getByRole('button', { name: 'Calendar' }));
      await settle();
      fireEvent.click(screen.getByRole('button', { name: 'Together' }));
      await settle();

      expect(screen.queryByLabelText('Meeting name')).toBeNull();
      expect(screen.getByRole('button', { name: 'New meeting' })).toBeTruthy();
    });

    it('is ignored when it does not validate', async () => {
      history.replaceState(null, '', link.replace('11-20', '02-31'));
      renderWith(await testServices(), <App />);
      await settle();

      expect(currentTab()).toBe('Calendar');
    });
  });

  it('asks in the app before a done link marks a track, and marks it only when agreed', async () => {
    const services = await testServices();
    const track = await services.repo.saveTrack({ title: 'Daf Yomi', color: '#27408b', schedule: { kind: 'fixedCycle', cycle: 'dafYomi' }, link: { provider: 'builtin' }, reminders: [], archived: false });
    history.replaceState(null, '', `/#done=${track.id}&day=2026-03-05`);
    renderWith(services, <App />);
    await settle();

    await answerConfirm(true);
    await settle();

    expect(services.repo.isDone(track.id, '2026-03-05')).toBe(true);
  });

  it('warns when this browser will not keep the data', async () => {
    renderWith(await testServices({ persistent: false }), <App />);
    expect(screen.getByRole('alert').textContent).toContain('lost when the page closes');
  });
});
