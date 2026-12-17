// @vitest-environment happy-dom
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { EventPanel } from '../../src/views/EventPanel';
import { renderWith, setTime, testServices } from '../services';

describe('EventPanel', () => {
  afterEach(cleanup);

  it('offers the device\'s own calendar first, and Google Calendar only beside it', async () => {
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

    expect(screen.getByRole('button', { name: 'Open in my calendar app' }).className).toContain('primary');
    expect(screen.getByRole('link', { name: 'Open in Google Calendar' }).getAttribute('href')).toContain('calendar.google.com');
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

  it('repeats every N weeks on the chosen days', async () => {
    await open();
    fireEvent.click(screen.getByRole('button', { name: 'Every week' }));
    fireEvent.change(screen.getByRole('spinbutton', { name: /Every/ }), { target: { value: '2' } });

    const href = decodeURIComponent(screen.getByRole('link', { name: 'Open in Google Calendar' }).getAttribute('href') ?? '');
    expect(href).toContain('FREQ=WEEKLY;INTERVAL=2');
  });

  it('asks for a start and a length, never an end time', async () => {
    await open();
    expect(screen.queryByText(/End \(optional\)/)).toBeNull();
    expect(screen.getByRole('spinbutton', { name: /Length/ })).toBeTruthy();
  });

  it('makes the event as long as the length typed', async () => {
    await open();
    fireEvent.change(screen.getByRole('spinbutton', { name: /Length/ }), { target: { value: '45' } });
    const href = decodeURIComponent(screen.getByRole('link', { name: 'Open in Google Calendar' }).getAttribute('href') ?? '');
    expect(href).toMatch(/20261112T2000\d*\/20261112T2045/);
  });

  it('puts a day with its own time into an event of its own, starting on that day', async () => {
    await open();
    fireEvent.click(screen.getByRole('button', { name: 'Every week' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'A different time on some days' }));
    // 2026-11-12 is a Thursday, the day "every week" starts on; add Sunday.
    fireEvent.click(screen.getByRole('button', { name: 'Sun' }));
    setTime('Sun', '09:30');

    const links = screen.getAllByRole('link').map((a) => decodeURIComponent(a.getAttribute('href') ?? ''));
    expect(links).toHaveLength(2);
    const sunday = links.find((l) => l.includes('T0930')) ?? '';
    const others = links.find((l) => l.includes('T2000')) ?? '';
    expect(sunday).toContain('BYDAY=SU');
    expect(sunday).toContain('20261115T0930');
    expect(others).toContain('BYDAY=TH');
    expect(others).toContain('20261112T2000');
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

    const href = decodeURIComponent(screen.getByRole('link', { name: 'Open in Google Calendar' }).getAttribute('href') ?? '');

    expect(href).toMatch(/20261112T2000\d*\/20261112T2020/);
  });
});
