// @vitest-environment happy-dom
import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { LearnedBefore } from '../../src/views/LearnedBefore';
import { renderWith, testServices } from '../services';

const TODAY = '2026-11-12';

async function show() {
  const services = await testServices();
  const track = await services.repo.saveTrack({ title: 'Daf', color: '#27408b', schedule: { kind: 'fixedCycle', cycle: 'dafYomi', recurrence: { type: 'weekly', daysOfWeek: [0, 1, 2, 3, 4] } }, link: { provider: 'none' }, reminders: [], archived: false });
  renderWith(services, <LearnedBefore track={track} today={TODAY} />);
  return () => services.repo.doneDates(track.id);
}
const fill = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const submit = () => act(async () => void fireEvent.submit(document.querySelector('form') as HTMLFormElement));

describe('LearnedBefore', () => {
  afterEach(cleanup);

  it('marks only the study days in the range, and undoes them', async () => {
    const done = await show();
    fill('From', '2026-11-05'); // a Thursday; Friday and Saturday have no session
    fill('Until', '2026-11-08');

    await submit();
    expect(done()).toEqual(['2026-11-05', '2026-11-08']);
    expect(screen.getByRole('status').textContent).toContain('2 days marked.');

    await act(async () => void fireEvent.click(screen.getByRole('button', { name: 'Undo' })));
    expect(done()).toEqual([]);
  });

  it.each([
    ['the wrong way round', '2026-11-08', '2026-11-05'],
    ['ending in the future', '2026-11-08', '2026-11-13'],
    ['of many years', '2010-01-01', '2026-11-05'],
  ])('refuses a range %s', async (_name, from, to) => {
    const done = await show();
    fill('From', from);
    fill('Until', to);

    await submit();

    expect(screen.getByRole('alert')).toBeTruthy();
    expect(done()).toEqual([]);
  });
});
