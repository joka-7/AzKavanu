// @vitest-environment happy-dom
import { GroupManager, MemoryGroupFiles, MemoryStore, Repository, SHARED_REVIEW_ORDER, WebCryptoSigner, type TrackInput } from '@kavanu/core';
import { act, cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setDeviceLocale } from '../../src/deviceLanguage';
import { SyncController } from '../../src/services';
import { CalendarView } from '../../src/views/CalendarView';
import { renderWith, testServices } from '../services';

const daf: TrackInput = { title: 'Daf Yomi', color: '#27408b', schedule: { kind: 'fixedCycle', cycle: 'dafYomi' }, link: { provider: 'builtin' }, reminders: [], archived: false };

async function renderCalendar(locale: 'en' | 'he' | 'fr' = 'en') {
  const services = await testServices();
  await setDeviceLocale(services.repo, locale);
  await services.repo.setSetting('calendar', 'gregorian');
  renderWith(services, <CalendarView onAddTrack={() => {}} onOpenMeetings={() => {}} />);
  return services;
}

const grid = () => screen.getByRole('grid');
const cell = (name: RegExp) => within(grid()).getByRole('gridcell', { name });
const press = (target: Element, key: string) => act(async () => void fireEvent.keyDown(target, { key }));

describe('CalendarView', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 10, 12, 12)); // Thursday 12 November 2026
    localStorage.clear();
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it('writes the Hebrew date in French without English ordinals', async () => {
    await renderCalendar('fr');

    const label = cell(/\s12 novembre 2026/).textContent ?? '';

    expect(label).toMatch(/, 2 Kislev 5787, /);
  });

  describe('the Talmud with reviews', () => {
    async function openDay(date: string, locale: 'en' | 'he' = 'en') {
      const services = await testServices();
      await setDeviceLocale(services.repo, locale);
      const schedule = { kind: 'talmudReviews' as const, startDate: '2026-12-31', order: SHARED_REVIEW_ORDER };
      const { id } = await services.repo.saveTrack({ title: 'Gemara', color: '#27408b', schedule, link: { provider: 'builtin' }, reminders: [], archived: false });
      renderWith(services, <CalendarView onAddTrack={() => {}} onOpenMeetings={() => {}} initialDate={date} />);
      const session = document.querySelector<HTMLElement>('.session');
      if (!session) throw new Error('No session on that day');
      return { repo: services.repo, id, session, parts: [...session.querySelectorAll('.session-parts li')].map((li) => [...li.children].map((x) => x.textContent)) };
    }

    it.each([
      ['2026-12-31', [['Review of the previous daf', '50'], ['The new daf', '51'], ['Review of the new daf', '51']]],
      ['2027-01-18', [['Review of the previous dapim', '42–45'], ['4 dapim to review today', '46–49']]],
    ])('lists what to go over on %s, in order', async (date, expected) => {
      expect((await openDay(date)).parts).toEqual(expected);
    });

    it.each([
      ['2027-01-01', /same dapim are reviewed again/],
      ['2027-01-22', /The rest of the week’s dapim/],
      ['2027-04-16', /the new dapim again and the rest/],
    ])('says on Friday %s what Shabbat goes over', async (date, note) => {
      expect(within((await openDay(date)).session).getByText(note)).toBeTruthy();
    });

    it('marks the days of review, and only them', async () => {
      const marked: string[] = [];
      // An ordinary day and Friday, a day of a review week, and the last daf of a tractate with the day and the Friday after it.
      for (const date of ['2026-12-31', '2027-01-01', '2027-01-18', '2027-04-12', '2027-04-13', '2027-04-16']) {
        if (within((await openDay(date)).session).queryByText('Days of review')) marked.push(date);
        cleanup();
      }

      expect(marked).toEqual(['2027-01-18', '2027-04-13', '2027-04-16']);
    });

    it('marks the whole day done with one tap', async () => {
      const { repo, id } = await openDay('2026-12-31');

      await act(async () => void fireEvent.click(screen.getByRole('button', { name: /: Gemara$/, pressed: false })));

      expect(repo.isDone(id, '2026-12-31')).toBe(true);
    });

    it('reads in Hebrew', async () => {
      expect((await openDay('2026-12-31', 'he')).parts).toEqual([['חזרה על הדף הקודם', 'נ׳'], ['הדף החדש', 'נ״א'], ['חזרה על הדף החדש', 'נ״א']]);
    });
  });

  it('starts on the day it is given, not on today', async () => {
    const services = await testServices();
    await services.repo.setSetting('calendar', 'gregorian');
    await services.repo.saveTrack(daf);

    renderWith(services, <CalendarView onAddTrack={() => {}} onOpenMeetings={() => {}} initialDate="2026-11-03" />);

    expect(within(grid()).getByRole('gridcell', { selected: true }).textContent).toMatch(/Tuesday, 3 November 2026/);
  });

  it('opens a study app that returns here in the same tab, and other sites in a new one', async () => {
    const services = await testServices();
    await services.repo.saveTrack(daf);

    renderWith(services, <CalendarView onAddTrack={() => {}} onOpenMeetings={() => {}} />);

    expect(screen.getByRole('link', { name: 'Open in Shas Radar' }).getAttribute('target')).toBeNull();
    expect(screen.getByRole('link', { name: 'Open in Sefaria' }).getAttribute('target')).toBe('_blank');
  });

  describe('when the day changes while the page stays open', () => {
    const nextMorning = () =>
      act(async () => {
        vi.setSystemTime(new Date(2026, 10, 13, 8));
        document.dispatchEvent(new Event('visibilitychange'));
      });

    it('moves on to the new day, so Done is saved to it', async () => {
      const services = await testServices();
      await services.repo.setSetting('calendar', 'gregorian');
      const track = await services.repo.saveTrack(daf);
      renderWith(services, <CalendarView onAddTrack={() => {}} onOpenMeetings={() => {}} />);

      await nextMorning();
      await act(async () => void fireEvent.click(screen.getByRole('button', { name: 'Mark as done: Daf Yomi' })));

      expect(screen.getByText('Today · Friday')).toBeTruthy();
      expect(services.repo.isDone(track.id, '2026-11-13')).toBe(true);
      expect(services.repo.isDone(track.id, '2026-11-12')).toBe(false);
    });

    it('stays on another day the person chose', async () => {
      await renderCalendar();
      fireEvent.click(cell(/Tuesday, 3 November 2026/));

      await nextMorning();

      expect(within(grid()).getByRole('gridcell', { selected: true }).textContent).toMatch(/Tuesday, 3 November 2026/);
    });
  });

  it('builds the month grid from rows: a header row of weekdays, then one row per week', async () => {
    await renderCalendar();

    const rows = within(grid()).getAllByRole('row');

    expect(within(rows[0]!).getAllByRole('columnheader')).toHaveLength(7);
    expect(rows.slice(1).every((row) => within(row).getAllByRole('gridcell').length === 7)).toBe(true);
    expect(rows.slice(1)).toHaveLength(5); // 1 Nov 2026 is a Sunday; the 30th starts the fifth week
  });

  it.each([
    ['a day with a study names its weekday, both dates and how much is done', true, /^Thursday, 12 November 2026, \d+\w+ of \w+, 5787, 0 of 1 done$/],
    ['a day with nothing scheduled says so', false, /^Thursday, 12 November 2026, \d+\w+ of \w+, 5787, nothing scheduled$/],
  ])('%s', async (_, withTrack, expected) => {
    const services = await testServices();
    await services.repo.setSetting('calendar', 'gregorian');
    if (withTrack) await services.repo.saveTrack(daf);

    renderWith(services, <CalendarView onAddTrack={() => {}} onOpenMeetings={() => {}} />);

    expect(within(grid()).getAllByRole('gridcell', { name: expected })).toHaveLength(1);
  });

  it('marks today as the current date and the chosen day as selected, without toggle-button state', async () => {
    await renderCalendar();

    const today = cell(/\s12 November 2026/);

    expect(today.getAttribute('aria-current')).toBe('date');
    expect(today.getAttribute('aria-selected')).toBe('true');
    expect(today.hasAttribute('aria-pressed')).toBe(false);
    expect(cell(/\s13 November 2026/).getAttribute('aria-selected')).toBe('false');
  });

  it('is one tab stop: only the chosen day can be reached with Tab', async () => {
    await renderCalendar();

    const tabbable = within(grid()).getAllByRole('gridcell').filter((c) => c.tabIndex === 0);

    expect(tabbable).toEqual([cell(/\s12 November 2026/)]);
  });

  it.each([
    ['en', 'ArrowRight', /\s13 November 2026/],
    ['en', 'ArrowLeft', /\s11 November 2026/],
    ['en', 'ArrowDown', /\s19 November 2026/],
    ['en', 'ArrowUp', /\s5 November 2026/],
    ['en', 'Home', /\s8 November 2026/],
    ['en', 'End', /\s14 November 2026/],
    ['he', 'ArrowLeft', /\s13 בנובמבר 2026/],
    ['he', 'ArrowRight', /\s11 בנובמבר 2026/],
  ] as const)('in %s, %s moves the chosen day and the focus', async (locale, key, expected) => {
    await renderCalendar(locale);
    const start = within(grid()).getAllByRole('gridcell').find((c) => c.tabIndex === 0)!;

    await press(start, key);

    const target = cell(expected);
    expect(target.getAttribute('aria-selected')).toBe('true');
    expect(document.activeElement).toBe(target);
    expect(target.tabIndex).toBe(0);
  });

  it.each([
    ['PageDown', 'December 2026', /\s12 December 2026/],
    ['PageUp', 'October 2026', /\s12 October 2026/],
  ])('%s moves to the same day of the next or previous month', async (key, title, expected) => {
    await renderCalendar();

    await press(cell(/\s12 November 2026/), key);

    expect(screen.getByRole('heading', { name: title })).toBeTruthy();
    expect(document.activeElement).toBe(cell(expected));
  });

  it('leaves focus where it is when a key does not move the chosen day', async () => {
    await renderCalendar();
    await press(cell(/\s12 November 2026/), 'End'); // Saturday 14
    await press(document.activeElement!, 'End'); // already the end of the week
    const next = screen.getByRole('button', { name: 'Next day' });
    next.focus();

    await act(async () => void fireEvent.click(next));

    expect(cell(/\s15 November 2026/).getAttribute('aria-selected')).toBe('true');
    expect(document.activeElement).toBe(next);
  });

  it.each(['altKey', 'ctrlKey', 'metaKey'] as const)('leaves an arrow with %s to the browser', async (modifier) => {
    await renderCalendar();
    const start = cell(/\s12 November 2026/);

    let handledByBrowser = false;
    await act(async () => {
      handledByBrowser = fireEvent.keyDown(start, { key: 'ArrowLeft', [modifier]: true });
    });

    expect(handledByBrowser).toBe(true);
    expect(start.getAttribute('aria-selected')).toBe('true');
  });

  it('follows an arrow past the last week into the next month', async () => {
    await renderCalendar();
    await press(cell(/\s12 November 2026/), 'PageDown'); // 12 December
    for (let i = 0; i < 3; i++) await press(document.activeElement!, 'ArrowDown'); // 2 January 2027

    expect(screen.getByRole('heading', { name: 'January 2027' })).toBeTruthy();
    expect(document.activeElement).toBe(cell(/\s2 January 2027/));
  });

  it('keeps a note on the day, shown under its study', async () => {
    const services = await renderCalendar();
    await act(() => services.repo.saveTrack(daf));
    const track = services.repo.tracks()[0]!;
    fireEvent.click(screen.getByRole('button', { name: 'More: Daf Yomi' }));
    fireEvent.click(screen.getByRole('button', { name: 'Note for this day' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Note for this day' }), { target: { value: 'Ask about Rashi' } });

    await act(async () => void fireEvent.click(screen.getByRole('button', { name: 'Save' })));

    expect(services.repo.progress(track.id, '2026-11-12')).toMatchObject({ note: 'Ask about Rashi', done: false });
    expect(screen.getByText('Ask about Rashi')).toBeTruthy();
    expect(screen.queryByRole('textbox')).toBeNull();
  });

  it('counts a day as open only from when the track was in use', async () => {
    const services = await renderCalendar();
    await act(() => services.repo.saveTrack(daf));

    expect(cell(/11 November 2026/).textContent).toContain('nothing scheduled');
    expect(cell(/12 November 2026/).textContent).toContain('0 of 1');
  });

  it('says when the tractate ends, and that it is finished once its last day is done', async () => {
    const services = await renderCalendar();
    await act(() => services.repo.saveTrack({ ...daf, title: 'Berachot', schedule: { kind: 'sequential', startDate: '2026-11-12', curriculum: 'talmud', unitLabel: '', startUnit: 62, unitsPerSession: 1, recurrence: { type: 'daily' }, advance: 'calendar' } }));
    expect(screen.getByText('Berachot ends on 13 November')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Next day' }));
    await act(async () => void fireEvent.click(screen.getByRole('button', { name: 'Mark as done: Berachot' })));

    expect(screen.getByText('You finished Berachot!')).toBeTruthy();
  });

  describe('the month of one track', () => {
    const mishnah: TrackInput = { ...daf, title: 'Mishnah', schedule: { kind: 'fixedCycle', cycle: 'mishnaYomi' } };
    /** What is written on a day, apart from its number. */
    const written = (name: RegExp) => [...cell(name).querySelectorAll('.day-ref > span')].map((x) => x.textContent);

    async function renderTwo() {
      const services = await renderCalendar();
      await act(async () => {
        const track = await services.repo.saveTrack(daf);
        await services.repo.setDone(track.id, '2026-11-10', true);
        await services.repo.saveTrack(mishnah);
      });
      return services;
    }
    const show = (name: string) => fireEvent.click(within(screen.getByRole('group', { name: 'What the month shows' })).getByRole('button', { name }));

    it('shows every track as a dot until one is chosen', async () => {
      await renderTwo();

      expect(screen.getByRole('button', { name: 'All' }).getAttribute('aria-pressed')).toBe('true');
      expect(cell(/12 November 2026/).querySelectorAll('.dot')).toHaveLength(2);
      expect(document.querySelector('.day-ref')).toBeNull();
    });

    it('writes the chosen track’s material on each day, and leaves the day’s study as it was', async () => {
      await renderTwo();
      const studies = document.querySelectorAll('.session').length;

      show('Daf Yomi');

      expect(written(/12 November 2026/)).toEqual(['55']);
      expect(cell(/10 November 2026/).textContent).toContain('Bechorot 53, Done');
      expect(cell(/11 November 2026/).textContent).toContain('Bechorot 54, Missed');
      expect(cell(/Monday, 9 November 2026/).textContent).toContain('nothing scheduled'); // before the track was in use
      expect([...document.querySelectorAll('.day-ref.filled')].map((x) => x.textContent)).toEqual(['53']);
      expect(document.querySelector('.month-legend')?.textContent).toMatch(/^Bechorot, Ar\w+, the daf of each day/);
      expect(document.querySelectorAll('.session')).toHaveLength(studies);

      show('Mishnah');
      expect(written(/12 November 2026/)[0]).toMatch(/^\d+:\d+–/);

      show('All');
      expect(cell(/12 November 2026/).querySelectorAll('.dot')).toHaveLength(2);
    });

    it('keeps a dot for a day that has no short text', async () => {
      vi.setSystemTime(new Date(2026, 4, 20, 12));
      const services = await renderCalendar();
      await act(async () => {
        const track = await services.repo.saveTrack({ ...daf, title: 'Tanya', schedule: { kind: 'fixedCycle', cycle: 'tanyaYomi' } });
        await services.repo.setDone(track.id, '2026-05-20', true);
      });

      show('Tanya');

      expect(written(/20 May 2026/)).toEqual([]);
      expect(cell(/20 May 2026/).querySelectorAll('.dot.filled')).toHaveLength(1);
    });

    it('puts the buttons of many tracks away, but never the chosen one', async () => {
      const services = await renderCalendar();
      await act(async () => {
        for (let i = 1; i <= 7; i++) await services.repo.saveTrack({ ...daf, title: `Track ${i}` });
      });
      const names = () => within(screen.getByRole('group', { name: 'What the month shows' })).getAllByRole('button').map((x) => x.textContent);
      expect(names()).toEqual(['All', 'Track 1', 'Track 2', 'Track 3', 'Track 4', '3 more']);

      show('3 more');
      show('Track 7');
      show('Fewer');

      expect(names()).toEqual(['All', 'Track 1', 'Track 2', 'Track 3', 'Track 4', 'Track 7', '2 more']);
    });
  });

  describe('what is done with others', () => {
    async function renderWithGroups() {
      const store = new MemoryStore();
      const repo = new Repository(store, 'dev_dana');
      await repo.load();
      await repo.setSetting('calendar', 'gregorian');
      const sync = new SyncController(repo, store, null);
      const groups = new GroupManager(repo, store, new MemoryGroupFiles(), new WebCryptoSigner(store), () => '2026-11-12');
      sync.groups = groups;
      const onOpenMeetings = vi.fn();
      renderWith(await testServices({ repo, sync }), <CalendarView onAddTrack={() => {}} onOpenMeetings={onOpenMeetings} />);
      return { repo, groups, onOpenMeetings };
    }
    const evening = { name: 'Study evening', displayName: 'Dana', startsAt: '2026-11-17T19:30', timeZone: new Intl.DateTimeFormat().resolvedOptions().timeZone, durationMinutes: 90, where: "Dana's place" };

    it('marks the day of a meeting in the month, and lists the meeting on that day only', async () => {
      const { groups, onOpenMeetings } = await renderWithGroups();
      await act(async () => {
        await groups.createMeeting(evening);
      });
      expect(screen.queryByText('Study evening')).toBeNull();

      fireEvent.click(cell(/\s17 November 2026, .*5787, 1 meeting$/));

      expect(screen.getByText('Study evening')).toBeTruthy();
      expect(screen.getByText("Dana's place")).toBeTruthy();
      expect(screen.getByText(/^(19:30|7:30\sPM)$/)).toBeTruthy();
      fireEvent.click(screen.getByRole('button', { name: 'Go to the meeting: Study evening' }));
      expect(onOpenMeetings).toHaveBeenCalledOnce();
    });

    it('opens the call of an online meeting from the day', async () => {
      const { groups } = await renderWithGroups();
      await act(async () => {
        await groups.createMeeting({ ...evening, startsAt: '2026-11-12T19:30', where: 'https://meet.example/abc' });
      });

      expect(screen.getByRole('link', { name: 'Join the meeting' }).getAttribute('href')).toBe('https://meet.example/abc');
    });

    it('names the group on the study of its track, and on no other', async () => {
      const { repo, groups } = await renderWithGroups();
      const track = await repo.saveTrack(daf);
      await repo.saveTrack({ ...daf, title: 'Alone' });
      await act(async () => {
        await groups.createGroup({ name: 'Morning group', displayName: 'Dana', trackId: track.id });
      });

      const named = screen.getAllByText(/Morning group/).map((chip) => chip.closest('li')?.textContent);

      expect(named).toHaveLength(1);
      expect(named[0]).toContain('Daf Yomi');
    });
  });
});
