// @vitest-environment happy-dom
import type { TrackInput } from '@kavanu/core';
import { act, cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ProgressView } from '../../src/views/ProgressView';
import { renderWith, testServices } from '../services';

const daf: TrackInput = { title: 'Daf Yomi', color: '#27408b', schedule: { kind: 'fixedCycle', cycle: 'dafYomi' }, link: { provider: 'builtin' }, reminders: [], archived: false };

describe('ProgressView', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 10, 12, 12));
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it('says there is nothing to show without a track', async () => {
    renderWith(await testServices(), <ProgressView onOpenDay={() => {}} />);
    expect(screen.getByText('No study tracks yet.')).toBeTruthy();
  });

  it('lists every track in an overview with its streak and how many days it missed', async () => {
    const services = await testServices();
    const track = await services.repo.saveTrack(daf);
    for (const date of ['2026-11-12', '2026-11-11', '2026-11-09']) await services.repo.setDone(track.id, date, true);

    renderWith(services, <ProgressView onOpenDay={() => {}} />);

    expect(screen.getByRole('button', { name: /Daf Yomi/ }).textContent).toMatch(/2-day streak.*1 missed/);
    expect(screen.queryByRole('group', { name: /in the last year/ })).toBeNull();
  });

  it('explains the squares, and mentions missed days only when there are some', async () => {
    const services = await testServices();
    const track = await services.repo.saveTrack(daf);
    await services.repo.setDone(track.id, '2026-11-12', true);

    renderWith(services, <ProgressView onOpenDay={() => {}} />);
    expect(screen.getByText('Each square is a day, green = done')).toBeTruthy();
    expect(screen.getByRole('img', { name: 'Daf Yomi: 1 day done, 0 missed, in the last 30 days' }).textContent).toBe('Today');

    await act(async () => {
      await services.repo.setDone(track.id, '2026-11-10', true);
    });
    expect(screen.getByText('Each square is a day, green = done, red outline = missed')).toBeTruthy();
    expect(screen.getByRole('img', { name: 'Daf Yomi: 2 days done, 1 missed, in the last 30 days' })).toBeTruthy();
  });

  it('marks the card of a track with its colour, in the overview and when opened', async () => {
    const services = await testServices();
    await services.repo.saveTrack(daf);

    renderWith(services, <ProgressView onOpenDay={() => {}} />);
    const row = screen.getByRole('button', { name: /Daf Yomi/ });
    expect(row.style.getPropertyValue('--track')).toBe(daf.color);

    fireEvent.click(row);
    expect(screen.getByRole('heading', { name: 'Daf Yomi' }).closest('section')?.style.getPropertyValue('--track')).toBe(daf.color);
  });

  describe('the month', () => {
    async function openMonth(onOpenDay: (date: string) => void = () => {}) {
      const services = await testServices();
      await services.repo.setSetting('calendar', 'gregorian');
      const track = await services.repo.saveTrack(daf);
      for (const date of ['2026-11-11', '2026-11-09']) await services.repo.setDone(track.id, date, true);
      renderWith(services, <ProgressView onOpenDay={onOpenDay} />);
      fireEvent.click(screen.getByRole('button', { name: 'Month' }));
    }
    const cell = (name: RegExp) => screen.getByRole('gridcell', { name });

    it('is a switch away from the cards, which come first', async () => {
      await openMonth();
      expect(screen.getByRole('grid', { name: 'November 2026' })).toBeTruthy();
      expect(document.querySelector('.track-row')).toBeNull();
      expect(screen.getByText('What you studied on each day.')).toBeTruthy();

      fireEvent.click(screen.getByRole('button', { name: 'By track' }));

      expect(document.querySelectorAll('.track-row')).toHaveLength(1);
      expect(screen.getByText('The last 30 days of every track.')).toBeTruthy();
      expect(screen.queryByRole('grid')).toBeNull();
    });

    it('colours the days of one track as its squares are, with what was studied', async () => {
      await openMonth();
      fireEvent.click(screen.getByRole('button', { name: 'Daf Yomi' }));

      const day = (name: RegExp) => [cell(name).className.match(/square-\w+/)?.[0], cell(name).querySelector('.day-ref')?.textContent];
      expect(day(/Monday, 9 November 2026/)).toEqual(['square-done', '52']);
      expect(day(/10 November 2026/)).toEqual(['square-missed', '53']);
      expect(day(/12 November 2026/)).toEqual(['square-due', '55']);
      expect(day(/13 November 2026/)).toEqual([undefined, undefined]);
    });

    it('says in full what a tapped day held, and opens it', async () => {
      const onOpenDay = vi.fn();
      await openMonth(onOpenDay);
      fireEvent.click(cell(/10 November 2026/));
      expect(screen.getByRole('status').textContent).toContain('0 of 1');

      fireEvent.click(screen.getByRole('button', { name: 'Daf Yomi' }));

      expect(screen.getByRole('status').textContent).toContain('Missed · Bechorot 53');
      fireEvent.click(within(screen.getByRole('status')).getByRole('button', { name: 'Open this day' }));
      expect(onOpenDay).toHaveBeenCalledWith('2026-11-10');
    });
  });

  it('opens a track to show its year and lets a missed day be marked done from the list', async () => {
    const services = await testServices();
    const track = await services.repo.saveTrack(daf);
    for (const date of ['2026-11-12', '2026-11-11', '2026-11-09']) await services.repo.setDone(track.id, date, true);

    renderWith(services, <ProgressView onOpenDay={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: /Daf Yomi/ }));
    expect(screen.getByRole('group', { name: 'Daf Yomi: 3 days done, 1 missed, in the last year' })).toBeTruthy();
    expect(screen.getByText('1 day missed in the last two weeks')).toBeTruthy();

    await act(async () => void fireEvent.click(screen.getByRole('button', { name: 'Mark Daf Yomi as done (2026-11-10)' })));

    expect(screen.getByText(/^4-day streak/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Mark Daf Yomi as done (2026-11-10)' })).toBeNull();
  });

  async function openDaf(onOpenDay: (date: string) => void) {
    const services = await testServices();
    await services.repo.setSetting('calendar', 'gregorian');
    const track = await services.repo.saveTrack(daf);
    for (const date of ['2026-11-12', '2026-11-11', '2026-11-09']) await services.repo.setDone(track.id, date, true);
    renderWith(services, <ProgressView onOpenDay={onOpenDay} />);
    fireEvent.click(screen.getByRole('button', { name: /Daf Yomi/ }));
  }

  it('opens a missed day on the day page from the catch-up list', async () => {
    const onOpenDay = vi.fn();
    await openDaf(onOpenDay);

    fireEvent.click(screen.getByRole('button', { name: 'Open this day (2026-11-10)' }));

    expect(onOpenDay).toHaveBeenCalledWith('2026-11-10');
  });

  it('tells what a tapped square of the year was, and opens that day', async () => {
    const onOpenDay = vi.fn();
    await openDaf(onOpenDay);

    fireEvent.click(within(screen.getByRole('group', { name: /in the last year/ })).getByRole('button', { name: 'Tue 10 Nov: Missed' }));

    const info = screen.getByRole('status');
    expect(info.textContent).toContain('Tue 10 Nov');
    expect(info.textContent).toContain('Missed');
    fireEvent.click(within(info).getByRole('button', { name: 'Open this day' }));
    expect(onOpenDay).toHaveBeenCalledWith('2026-11-10');
  });

  it('names each month of the Hebrew year with the year in letters, not as 5787', async () => {
    const services = await testServices();
    await services.repo.setSetting('locale', 'he');
    await services.repo.setSetting('calendar', 'hebrew');
    await services.repo.saveTrack(daf);

    renderWith(services, <ProgressView onOpenDay={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: /Daf Yomi/ }));

    const names = Array.from(document.querySelectorAll('.hm-month-name')).map((e) => e.textContent ?? '');
    expect(names).toContain('כסלו תשפ״ז');
    expect(names.some((n) => /\d/.test(n))).toBe(false);
  });

  it('writes a missed day of the Hebrew calendar in letters, not as a number', async () => {
    const services = await testServices();
    await services.repo.setSetting('locale', 'he');
    await services.repo.setSetting('calendar', 'hebrew');
    const track = await services.repo.saveTrack(daf);
    for (const date of ['2026-11-12', '2026-11-11', '2026-11-09']) await services.repo.setDone(track.id, date, true);

    renderWith(services, <ProgressView onOpenDay={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: /Daf Yomi/ }));

    expect(screen.getByText('יום ג׳ ל׳ חשון')).toBeTruthy();
  });

  it('marks a whole week done at once and goes back to the overview', async () => {
    const services = await testServices();
    const track = await services.repo.saveTrack(daf);
    await services.repo.setDone(track.id, '2026-11-12', true);
    await services.repo.setDone(track.id, '2026-11-01', true);

    renderWith(services, <ProgressView onOpenDay={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: /Daf Yomi/ }));
    expect(screen.getAllByRole('button', { name: /^Mark Daf Yomi as done for the week of/ })).toHaveLength(2);
    for (let weeks = 2; weeks > 0; weeks--) {
      await act(async () => void fireEvent.click(screen.getAllByRole('button', { name: /^Mark Daf Yomi as done for the week of/ })[0]!));
    }

    expect(screen.getByText('Nothing missed in the last two weeks.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'All tracks' }));
    expect(screen.getByRole('button', { name: /Daf Yomi/ })).toBeTruthy();
  });

  it('shows days by Hebrew month once the Hebrew calendar is chosen', async () => {
    const services = await testServices();
    await services.repo.saveTrack(daf);
    await services.repo.setSetting('calendar', 'hebrew');

    renderWith(services, <ProgressView onOpenDay={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: /Daf Yomi/ }));

    expect(screen.queryByRole('button', { name: 'Hebrew' })).toBeNull(); // chosen in the settings and on the calendar, not here
    expect(screen.getByText(/Kislev 5787/)).toBeTruthy();
  });

  it('offers no catch-up days for a track with nothing done yet', async () => {
    const services = await testServices();
    await services.repo.saveTrack(daf);

    renderWith(services, <ProgressView onOpenDay={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: /Daf Yomi/ }));

    expect(screen.getByText('Nothing missed in the last two weeks.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Mark Daf Yomi as done/ })).toBeNull();
  });

  it('shows how long until a track\'s goal date, in the overview and in the track', async () => {
    const services = await testServices();
    await services.repo.saveTrack({ ...daf, goal: { date: '2026-11-20', kind: 'exam' } });

    renderWith(services, <ProgressView onOpenDay={() => {}} />);
    expect(screen.getByText('Exam in 8 days')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /Daf Yomi/ }));
    expect(screen.getByText('Exam in 8 days')).toBeTruthy();
  });

  it.each([
    { hebrewDates: true, week: /^Week of .*\(.*Cheshvan\)/, finish: / 2026 \(8th of Kislev, 5787\)/ },
    { hebrewDates: false, week: /^Week of [^(]*$/, finish: / ends on 18 November 2026(?! \()/ },
  ])('writes Hebrew dates beside Gregorian ones as set: $hebrewDates', async ({ hebrewDates, week, finish }) => {
    const services = await testServices();
    await services.repo.setSetting('hebrewDates', hebrewDates);
    const track = await services.repo.saveTrack(daf);
    await services.repo.setDone(track.id, '2026-11-05', true);
    renderWith(services, <ProgressView onOpenDay={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: /Daf Yomi/ }));

    expect(document.body.textContent).toMatch(finish);
    expect(screen.getAllByText(week).length).toBeGreaterThan(0);
  });
});
