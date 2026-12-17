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

  it('repeats every N weeks, and gives Google Calendar one link per time when there are several', async () => {
    await open();
    fireEvent.change(screen.getByRole('combobox', { name: 'Repeat' }), { target: { value: 'weekly' } });
    fireEvent.change(screen.getByRole('spinbutton', { name: /Every/ }), { target: { value: '2' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add another time' }));
    setTime('Start 2', '21:00');

    const links = screen.getAllByRole('link').map((a) => decodeURIComponent(a.getAttribute('href') ?? ''));
    expect(links).toHaveLength(2);
    for (const href of links) expect(href).toContain('FREQ=WEEKLY;INTERVAL=2');
    expect(links[1]).toContain('T2100');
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
    fireEvent.change(screen.getByRole('combobox', { name: 'Repeat' }), { target: { value: 'weekly' } });
    // 2026-11-12 is a Thursday, the day chosen at first; add Sunday.
    fireEvent.click(screen.getByRole('button', { name: 'Sun' }));
    fireEvent.click(screen.getByLabelText('A different time on some days'));
    setTime('Sun', '09:30');

    const links = screen.getAllByRole('link').map((a) => decodeURIComponent(a.getAttribute('href') ?? ''));
    expect(links).toHaveLength(2);
    expect(links.find((l) => l.includes('T0930'))).toContain('BYDAY=SU');
    expect(links.find((l) => l.includes('T0930'))).toContain('20261115T0930');
    expect(links.find((l) => l.includes('T2000'))).toContain('BYDAY=TH');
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
