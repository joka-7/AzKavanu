// @vitest-environment happy-dom
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { EventPanel } from '../../src/views/EventPanel';
import { renderWith, setTime, testServices } from '../services';

const saved = vi.hoisted(() => ({ files: [] as string[] }));
vi.mock('../../src/download', () => ({
  saveFile: (content: string) => void saved.files.push(content),
  openFile: (content: string) => void saved.files.push(content),
}));

/** The calendar file the "File for another calendar" button hands over, with line folding undone. */
function calendarFile(): string {
  fireEvent.click(screen.getByRole('button', { name: 'File for another calendar' }));
  return (saved.files.at(-1) ?? '').replace(/\r?\n /g, '');
}

describe('EventPanel', () => {
  afterEach(() => {
    cleanup();
    saved.files.length = 0;
  });

  it('offers Google Calendar first in a browser, and a file for another calendar after it', async () => {
    const services = await testServices();
    const track = await services.repo.saveTrack({
      title: 'Daf Yomi',
      color: '#27408b',
      schedule: { kind: 'fixedCycle', cycle: 'dafYomi' },
      link: { provider: 'builtin' },
      reminders: [],
      archived: false,
    });
    renderWith(services, <EventPanel repo={services.repo} track={track} date="2026-11-12" onClose={() => {}} />);

    const google = screen.getByRole('link', { name: 'Open in Google Calendar' });
    expect(google.getAttribute('href')).toContain('calendar.google.com');
    expect(google.className).toContain('primary');
    expect(screen.getByRole('button', { name: 'File for another calendar' }).className).not.toContain('primary');
    expect(screen.getByText(/In Google Calendar the alert comes by your settings there/)).toBeTruthy();
  });

  async function open() {
    const services = await testServices();
    const track = await services.repo.saveTrack({
      title: 'Daf Yomi',
      color: '#27408b',
      schedule: { kind: 'fixedCycle', cycle: 'dafYomi' },
      link: { provider: 'builtin' },
      reminders: [],
      archived: false,
    });
    renderWith(services, <EventPanel repo={services.repo} track={track} date="2026-11-12" onClose={() => {}} />);
  }

  it('gives every saved hour a Google link of its own, on its days', async () => {
    const services = await testServices();
    const at = (time: string, days?: number[]) => ({ id: time, time, onlyIfNotDone: true, ...(days ? { days } : {}) });
    const track = await services.repo.saveTrack({ title: 'Mishna', color: '#27408b', schedule: { kind: 'freeform', startDate: '2026-11-01', recurrence: { type: 'daily' } }, link: { provider: 'none' }, reminders: [at('07:00'), at('20:00'), at('14:00', [5])], archived: false });
    renderWith(services, <EventPanel repo={services.repo} track={track} date="2026-11-12" onClose={() => {}} />);

    const links = screen.getAllByRole<HTMLAnchorElement>('link', { name: /Open in Google Calendar/ }).map((a) => [a.textContent?.slice(-5), new URL(a.href).searchParams.get('recur')?.split('BYDAY=')[1]]);
    expect(links).toEqual([
      ['07:00', 'SU,MO,TU,WE,TH,SA'],
      ['14:00', 'FR'],
      ['20:00', 'SU,MO,TU,WE,TH,SA'],
    ]);
  });

  it('puts a changed hour in place of the saved one, not beside it', async () => {
    const services = await testServices();
    const track = await services.repo.saveTrack({ title: 'Mishna', color: '#27408b', schedule: { kind: 'freeform', startDate: '2026-11-01', recurrence: { type: 'daily' } }, link: { provider: 'none' }, reminders: [{ id: 'r', time: '20:00', onlyIfNotDone: true }], archived: false });
    renderWith(services, <EventPanel repo={services.repo} track={track} date="2026-11-12" onClose={() => {}} />);
    setTime('Start', '21:00');

    expect(calendarFile().match(/DTSTART:\d+T\d{4}/g)).toEqual(['DTSTART:20261112T2100']);
  });

  it('repeats every N weeks on the chosen days', async () => {
    await open();
    fireEvent.click(screen.getByRole('button', { name: 'Every week' }));
    fireEvent.change(screen.getByRole('spinbutton', { name: /Every/ }), { target: { value: '2' } });

    expect(calendarFile()).toContain('FREQ=WEEKLY;INTERVAL=2');
  });

  it('asks for a start and a length, never an end time', async () => {
    await open();
    expect(screen.queryByText(/End \(optional\)/)).toBeNull();
    expect(screen.getByRole('spinbutton', { name: /Length/ })).toBeTruthy();
  });

  it('makes the event as long as the length typed', async () => {
    await open();
    fireEvent.change(screen.getByRole('spinbutton', { name: /Length/ }), { target: { value: '45' } });
    expect(calendarFile()).toMatch(/DTSTART:20261112T2000\d*[\s\S]*DTEND:20261112T2045/);
  });

  it('puts a day with its own time into an event of its own, starting on that day', async () => {
    await open();
    fireEvent.click(screen.getByRole('button', { name: 'Every week' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'A different time on some days' }));
    // 2026-11-12 is a Thursday, the day "every week" starts on; add Sunday.
    fireEvent.click(screen.getByRole('button', { name: 'Sun' }));
    setTime('Sun', '09:30');

    const events = calendarFile().split('BEGIN:VEVENT').slice(1);
    expect(events).toHaveLength(2);
    const sunday = events.find((l) => l.includes('T0930')) ?? '';
    const others = events.find((l) => l.includes('T2000')) ?? '';
    expect(sunday).toContain('BYDAY=SU');
    expect(sunday).toContain('20261115T0930');
    expect(others).toContain('BYDAY=TH');
    expect(others).toContain('20261112T2000');
  });

  it('writes the call link of a group into the event, so the calendar can open it', async () => {
    const services = await testServices();
    const track = await services.repo.saveTrack({ title: 'Daf Yomi', color: '#27408b', schedule: { kind: 'fixedCycle', cycle: 'dafYomi' }, link: { provider: 'builtin' }, reminders: [], archived: false });
    renderWith(services, <EventPanel repo={services.repo} track={track} date="2026-11-12" callLink="https://zoom.us/j/123" onClose={() => {}} />);

    expect(calendarFile()).toContain('https://zoom.us/j/123');
  });

  it('makes the event as long as the track\'s session length', async () => {
    const services = await testServices();
    const track = await services.repo.saveTrack({
      title: 'Spanish',
      color: '#27408b',
      schedule: { kind: 'freeform', startDate: '2026-11-01', recurrence: { type: 'daily' } },
      link: { provider: 'none' },
      reminders: [],
      sessionMinutes: 20,
      archived: false,
    });
    renderWith(services, <EventPanel repo={services.repo} track={track} date="2026-11-12" onClose={() => {}} />);

    expect(calendarFile()).toMatch(/DTSTART:20261112T2000\d*[\s\S]*DTEND:20261112T2020/);
  });
});
