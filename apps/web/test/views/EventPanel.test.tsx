// @vitest-environment happy-dom
import { cleanup, screen } from '@testing-library/react';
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

    const buttons = screen.getAllByRole('button').map((b) => b.textContent);
    expect(buttons[0]).toBe('Add to my calendar');
    expect(screen.getByRole('link', { name: 'Open in Google Calendar' }).getAttribute('href')).toContain('calendar.google.com');
  });
});
