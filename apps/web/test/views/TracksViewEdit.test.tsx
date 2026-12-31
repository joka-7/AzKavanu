// @vitest-environment happy-dom
import { addDays, getCurriculum, siyumSchedule, toISODate, type TrackInput } from '@kavanu/core';
import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TracksView } from '../../src/views/TracksView';
import { answerConfirm, quietNotifier, renderWith, setTime, testServices } from '../services';

const today = toISODate(new Date());
const tractate = getCurriculum('talmud')!.sections.find((s) => s.nameHe === 'בבא מציעא')!;
const base = { title: 'Study', color: '#3f4eb5', link: { provider: 'builtin' as const }, reminders: [], archived: false };
const bavaMetzia: TrackInput['schedule'] = { kind: 'sequential', startDate: addDays(today, -7), curriculum: 'talmud', unitLabel: '', startUnit: tractate.start, unitsPerSession: 1, recurrence: { type: 'daily' }, advance: 'completion' };

const submit = () => act(async () => void fireEvent.submit(document.querySelector('form') as HTMLFormElement));

/** A saved track with its first `done` days marked, open in the edit form. */
async function editing(track: TrackInput, done: number, overrides = {}) {
  const services = await testServices(overrides);
  const { repo } = services;
  const { id } = await repo.saveTrack(track);
  for (let i = 0; i < done; i++) await repo.setDone(id, addDays(today, i - 7), true);
  renderWith(services, <TracksView />);
  fireEvent.click(screen.getByRole('button', { name: `Edit: ${track.title}` }));
  return { repo, id, label: () => repo.session(repo.track(id)!, today)?.label };
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('editing a track under way', () => {
  it('shows the daf it is up to, and a new pace goes on from there', async () => {
    const { label } = await editing({ ...base, schedule: bavaMetzia }, 7);
    expect(label()).toBe('Baba Metzia 9');
    const where = screen.getByRole<HTMLSelectElement>('combobox', { name: 'Where are you up to?' });
    expect(where.selectedOptions[0]!.textContent).toBe('9');

    fireEvent.change(screen.getByRole('spinbutton', { name: 'Amount per session' }), { target: { value: '2' } });
    await submit();

    expect(label()).toBe('Baba Metzia 9–10');
  });

  it('goes on from the daf the person says they are at', async () => {
    const { label } = await editing({ ...base, schedule: bavaMetzia }, 7);
    fireEvent.change(screen.getByRole('combobox', { name: 'Where are you up to?' }), { target: { value: '20' } });
    await submit();
    expect(label()).toBe('Baba Metzia 21');
  });

  it('leaves the plan as it was when only the colour changes', async () => {
    const { repo, id } = await editing({ ...base, schedule: bavaMetzia }, 7);
    const before = repo.track(id)!.schedule;
    fireEvent.click(screen.getByRole('button', { name: 'Terracotta' }));
    await submit();
    expect(repo.track(id)).toMatchObject({ color: '#c05621', schedule: before });
  });

  it('keeps the end of a part taken in a group, until the person lifts it', async () => {
    const schedule = siyumSchedule('mishnah', { from: 1, to: 3 }, 1, addDays(today, -7));
    const { repo, id } = await editing({ ...base, schedule }, 2);
    expect(screen.getByRole<HTMLInputElement>('checkbox', { name: 'Only up to Berakhot 3:6' }).checked).toBe(true);
    fireEvent.change(screen.getByRole('spinbutton', { name: 'Amount per session' }), { target: { value: '3' } });
    await submit();
    expect(repo.track(id)!.schedule).toMatchObject({ totalUnits: 19, startUnit: 3 });

    fireEvent.click(screen.getByRole('button', { name: 'Edit: Study' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Only up to Berakhot 3:6' }));
    expect(screen.getByRole('checkbox', { name: 'Only this tractate' })).toBeTruthy();
    await submit();
    expect(repo.track(id)!.schedule).not.toHaveProperty('totalUnits');
  });

  it('works out the pace to a finish date from what is left', async () => {
    const schedule: TrackInput['schedule'] = { kind: 'sequential', startDate: addDays(today, -7), curriculum: 'custom', unitLabel: 'Lesson', startUnit: 1, totalUnits: 27, unitsPerSession: 1, recurrence: { type: 'daily' }, advance: 'completion' };
    const { label } = await editing({ ...base, link: { provider: 'none' }, schedule }, 7);
    expect(screen.getByRole<HTMLInputElement>('spinbutton', { name: 'Where are you up to?' }).value).toBe('8');
    fireEvent.change(screen.getByLabelText(/Finish by/), { target: { value: addDays(today, 9) } });
    expect(screen.getByText('That is 2 per session.')).toBeTruthy();
    await submit();
    expect(label()).toBe('Lesson 8–9');
  });

  it('says that a track studies a part taken in a group before deleting it', async () => {
    const schedule = siyumSchedule('mishnah', { from: 1, to: 3 }, 1, today);
    const groups = { groups: () => [], groupsDividedBy: () => ['For Grandpa'], subscribe: () => () => {}, getRevision: () => 0 };
    const services = await testServices();
    Object.assign(services.sync, { groups });
    const { repo } = await editing({ ...base, schedule }, 0, { repo: services.repo, sync: services.sync });
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    expect((await screen.findByRole('alertdialog')).textContent).toContain('It studies a part you took in: For Grandpa.');
    await answerConfirm(false);
    expect(repo.tracks()).toHaveLength(1);
  });
});

describe('the reminder before a study', () => {
  it('comes the chosen time before each start, and is shown as chosen when the track is opened again', async () => {
    const { repo, id } = await editing({ ...base, schedule: bavaMetzia, time: { start: '20:00' }, reminders: [{ id: 'at-start', time: '20:00', onlyIfNotDone: true }] }, 0, { notifier: quietNotifier });
    fireEvent.change(screen.getByRole('combobox', { name: 'When to remind' }), { target: { value: 'before' } });
    fireEvent.change(screen.getByRole('spinbutton', { name: 'How many' }), { target: { value: '7' } });
    await submit();
    expect(repo.track(id)!.reminders).toMatchObject([{ id: 'at-start', time: '19:53' }]);
    expect(screen.queryByRole('spinbutton', { name: 'How many' })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Edit: Study' }));
    expect(screen.getByRole<HTMLInputElement>('spinbutton', { name: 'How many' }).value).toBe('7');
  });
});

describe('a new track', () => {
  it('starts at the chooser when asked to', async () => {
    renderWith(await testServices(), <TracksView startNew />);
    expect(screen.getByRole('searchbox')).toBeTruthy();
  });

  it('studies only the tractate that was searched for', async () => {
    const services = await testServices();
    renderWith(services, <TracksView startNew />);
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'Baba Metzia' } });
    fireEvent.click(screen.getAllByRole('button', { name: /Baba Metzia/ })[0]!);
    expect(screen.getByRole<HTMLInputElement>('checkbox', { name: /^Only this/ }).checked).toBe(true);
    await submit();
    expect(services.repo.tracks()[0]!.schedule).toMatchObject({ totalUnits: expect.any(Number) });
  });
});

describe('the saved reminders of a track edited in a browser, which only the Android app uses', () => {
  const reminders = [
    { id: 'at-start', time: '19:45', onlyIfNotDone: false },
    { id: 'r_1', time: '07:00', onlyIfNotDone: true, days: [5] },
  ];

  it('stay as they are through any other change', async () => {
    const { repo, id } = await editing({ ...base, schedule: bavaMetzia, time: { start: '20:00' }, reminders }, 0);
    fireEvent.change(screen.getByRole('textbox', { name: 'Title' }), { target: { value: 'Gemara' } });
    await submit();

    expect(repo.track(id)).toMatchObject({ title: 'Gemara', reminders });
  });

  it('stay on a study that has no time, and gets one', async () => {
    const { repo, id } = await editing({ ...base, schedule: bavaMetzia, reminders: reminders.slice(1) }, 0);
    fireEvent.change(screen.getByRole('combobox', { name: 'Time of day' }), { target: { value: 'fixed' } });
    await submit();

    expect(repo.track(id)!.reminders).toEqual(reminders.slice(1));
  });

  it('follow the start of the study when it moves, and only the one tied to it', async () => {
    const { repo, id } = await editing({ ...base, schedule: bavaMetzia, time: { start: '20:00' }, reminders }, 0);
    setTime('From', '21:00');
    await submit();

    expect(repo.track(id)!.reminders).toMatchObject([{ id: 'at-start', time: '20:45' }, reminders[1]]);
  });
});
