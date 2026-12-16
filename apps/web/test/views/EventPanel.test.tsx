// @vitest-environment happy-dom
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { EventPanel } from '../../src/views/EventPanel';
import { renderWith, testServices } from '../services';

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
    fireEvent.change(screen.getByLabelText('Start 2, hour'), { target: { value: '21' } });
    fireEvent.change(screen.getByLabelText('Start 2, minute'), { target: { value: '00' } });

    const links = screen.getAllByRole('link').map((a) => decodeURIComponent(a.getAttribute('href') ?? ''));
    expect(links).toHaveLength(2);
    for (const href of links) expect(href).toContain('FREQ=WEEKLY;INTERVAL=2');
    expect(links[1]).toContain('T2100');
    expect(screen.getByRole('combobox', { name: 'Each lasts' })).toBeTruthy();
  });

  it('lets separate daily events be limited to chosen weekdays', async () => {
    await open();
    fireEvent.click(screen.getByLabelText(/A separate event for each day/));
    expect(screen.getByRole('group', { name: 'Only on these days (none selected = every study day)' })).toBeTruthy();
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
