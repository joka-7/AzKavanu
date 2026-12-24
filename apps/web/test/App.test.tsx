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

  it('makes the tab the visitor opens a history entry, so Back can return to the one before', async () => {
    renderWith(await testServices(), <App />);
    expect(history.state).toEqual({ kavanuTab: 'calendar' });

    fireEvent.click(screen.getByRole('button', { name: 'Tracks' }));
    await settle(); // the Tracks screen loads on demand

    expect(history.state).toEqual({ kavanuTab: 'tracks' });
    expect(currentTab()).toBe('Tracks');
  });

  it.each([
    ['an entry made for the Tracks tab', { kavanuTab: 'tracks' }, 'Tracks'],
    ['an entry that names no tab', null, 'Calendar'],
    ['an entry that names a tab there is not', { kavanuTab: 'nowhere' }, 'Calendar'],
  ])('shows the tab of the history entry Back arrives at: %s', async (_name, state, expected) => {
    renderWith(await testServices(), <App />);
    await settle();

    await act(async () => {
      window.dispatchEvent(new PopStateEvent('popstate', { state }));
    });
    await settle();

    expect(currentTab()).toBe(expected);
  });

  it('shows the five tabs, with no switch above them', async () => {
    renderWith(await testServices(), <App />);

    expect(within(screen.getByRole('navigation')).getAllByRole('button').map((b) => b.textContent)).toEqual(['Calendar', 'Tracks', 'Progress', 'Groups', 'Meetings']);
    expect(screen.queryByRole('button', { name: 'Meet' })).toBeNull();
  });

  describe('a meeting link from LetsTalk', () => {
    const link = '/#meeting=1&name=Study%20evening&start=2026-11-20T19:30&tz=UTC&dur=90';

    it('fills the new-meeting form on the Meetings tab, is cleared from the address, and does not come back once left', async () => {
      history.replaceState(null, '', link);
      renderWith(await connectedServices(), <App />);
      await settle();

      expect(currentTab()).toBe('Meetings');
      expect(location.hash).toBe('');
      expect(screen.getByLabelText<HTMLInputElement>('Meeting name').value).toBe('Study evening');

      fireEvent.click(screen.getByRole('button', { name: 'Calendar' }));
      await settle();
      fireEvent.click(screen.getByRole('button', { name: 'Meetings' }));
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
