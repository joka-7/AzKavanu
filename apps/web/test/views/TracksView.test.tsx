// @vitest-environment happy-dom
import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import { SHARED_REVIEW_ORDER, getCurriculum, importPath, parsePathExport, toISODate } from '@kavanu/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TracksView } from '../../src/views/TracksView';
import type { Services } from '../../src/services';
import { answerConfirm, quietNotifier, renderWith, setTime, testServices } from '../services';

async function openNewTrackForm(overrides: Partial<Services> = {}) {
  const services = await testServices(overrides);
  renderWith(services, <TracksView />);
  fireEvent.click(screen.getByRole('button', { name: 'New track' }));
  fireEvent.click(screen.getByRole('button', { name: /Something else/ }));
  return services;
}

const submit = () => act(async () => void fireEvent.submit(document.querySelector('form') as HTMLFormElement));

describe('TracksView', () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it.each([
    { name: 'asks to allow notifications when the track has a reminder', timed: true, asked: 1 },
    { name: 'does not ask when it has none', timed: false, asked: 0 },
  ])('$name', async ({ timed, asked }) => {
    let calls = 0;
    const base = await testServices();
    const notifier = { ...quietNotifier, requestPermission: async () => (calls++, 'denied' as const) };
    renderWith({ ...base, notifier }, <TracksView />);
    fireEvent.click(screen.getByRole('button', { name: 'New track' }));
    fireEvent.click(screen.getByRole('button', { name: /Something else/ }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Title' }), { target: { value: 'Guitar' } });
    if (timed) fireEvent.change(screen.getByRole('combobox', { name: 'Time of day' }), { target: { value: 'fixed' } });

    await submit();

    expect(base.repo.tracks()).toHaveLength(1);
    expect(calls).toBe(asked);
  });

  describe('the Talmud with reviews', () => {
    async function openReviews() {
      const services = await testServices();
      renderWith(services, <TracksView />);
      fireEvent.click(screen.getByRole('button', { name: 'New track' }));
      fireEvent.click(screen.getByRole('button', { name: 'Judaism' }));
      fireEvent.click(screen.getByRole('button', { name: 'Gemara with reviews' }));
      return services;
    }

    it('joins the current order from today, with nothing else to choose', async () => {
      const { repo } = await openReviews();
      expect(screen.queryByRole('group', { name: 'When' })).toBeNull();

      await submit();

      const today = toISODate(new Date());
      expect(repo.tracks()[0]).toMatchObject({ title: 'Gemara with reviews', schedule: { kind: 'talmudReviews', startDate: today, order: SHARED_REVIEW_ORDER }, link: { provider: 'builtin' } });
    });

    it('starts a chosen tractate on the Sunday after a chosen date, and opens again as it was saved', async () => {
      const { repo } = await openReviews();
      fireEvent.click(screen.getByRole('radio', { name: /Start on a date of my own/ }));
      fireEvent.change(screen.getByRole('combobox', { name: 'Tractate' }), { target: { value: 'Makkot' } });
      fireEvent.change(screen.getByLabelText(/^Start date/), { target: { value: '2027-01-06' } });
      expect(screen.getByText(/always starts on a Sunday: 10 January 2027/)).toBeTruthy();

      await submit();

      const schedule = { kind: 'talmudReviews', startDate: '2027-01-10', order: { date: '2027-01-10', tractate: 'Makkot' } };
      expect(repo.tracks()[0]?.schedule).toEqual(schedule);
      fireEvent.click(screen.getByRole('button', { name: /^Edit/ }));
      expect(screen.getByRole<HTMLInputElement>('radio', { name: /Start on a date of my own/ }).checked).toBe(true);
      await submit();
      expect(repo.tracks()[0]?.schedule).toEqual(schedule);
    });

    it('keeps the day it was joined when only its name is edited', async () => {
      const services = await testServices();
      const schedule = { kind: 'talmudReviews' as const, startDate: '2026-12-31', order: SHARED_REVIEW_ORDER };
      await services.repo.saveTrack({ title: 'Gemara', color: '#27408b', schedule, link: { provider: 'builtin' }, reminders: [], archived: false });
      renderWith(services, <TracksView />);
      fireEvent.click(screen.getByRole('button', { name: /^Edit/ }));
      fireEvent.change(screen.getByRole('textbox', { name: 'Title' }), { target: { value: 'Mine' } });

      await submit();

      expect(services.repo.tracks()[0]).toMatchObject({ title: 'Mine', schedule });
    });

    it('is found by its name in the search', async () => {
      const services = await testServices();
      renderWith(services, <TracksView />);
      fireEvent.click(screen.getByRole('button', { name: 'New track' }));
      fireEvent.change(screen.getByRole('searchbox', { name: 'What do you want to study?' }), { target: { value: 'gemara with' } });
      fireEvent.click(screen.getByRole('button', { name: /Gemara with reviews/ }));

      await submit();

      expect(services.repo.tracks()[0]?.schedule.kind).toBe('talmudReviews');
    });
  });

  describe('searching for what to study', () => {
    async function search(text: string) {
      const services = await testServices();
      renderWith(services, <TracksView />);
      fireEvent.click(screen.getByRole('button', { name: 'New track' }));
      fireEvent.change(screen.getByRole('searchbox', { name: 'What do you want to study?' }), { target: { value: text } });
      return services;
    }

    it('starts a text from the middle: Psalms from chapter 23 saves where the person is up to', async () => {
      const { repo } = await search('psalms');
      fireEvent.click(screen.getByRole('button', { name: /Psalms · Tanakh/ }));

      expect(screen.getByRole<HTMLInputElement>('textbox', { name: 'Title' }).placeholder).toBe('Psalms');
      fireEvent.change(screen.getByRole('combobox', { name: 'Where are you up to?' }), { target: { value: '23' } });
      await submit();

      const track = repo.tracks()[0];
      const s = track?.schedule;
      expect(s?.kind === 'sequential' && s.curriculum).toBe('tanakh');
      const psalmsStart = getCurriculum('tanakh')?.sections.find((x) => x.name === 'Psalms')?.start ?? 0;
      expect(s?.kind === 'sequential' && s.startUnit).toBe(psalmsStart + 22);
      expect(s?.kind === 'sequential' && s.advance).toBe('completion');
    });

    it('finds a tractate whatever the spelling and lists it under the Talmud and the Mishnah', async () => {
      await search('bava metzia');

      expect(screen.getByRole('button', { name: /^Baba Metzia · Talmud/ })).toBeTruthy();
      expect(screen.getByRole('button', { name: /^Bava Metzia · Mishnah/ })).toBeTruthy();
    });

    it('starts an established cycle with nothing more to ask', async () => {
      const { repo } = await search('daf yomi');
      fireEvent.click(screen.getByRole('button', { name: /^Daf Yomi daily, with everyone/ }));
      await submit();

      expect(repo.tracks()[0]?.schedule).toMatchObject({ kind: 'fixedCycle', cycle: 'dafYomi' });
    });

    it('offers a plain track with the typed name when nothing matches', async () => {
      const { repo } = await search('Rabbi Cohen shiur');
      fireEvent.click(screen.getByRole('button', { name: /^A track called “Rabbi Cohen shiur”/ }));
      await submit();

      expect(repo.tracks()[0]).toMatchObject({ title: 'Rabbi Cohen shiur', schedule: { kind: 'freeform' } });
    });

    it('forgets what was typed when the person cancels', async () => {
      await search('psalms');
      fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
      fireEvent.click(screen.getByRole('button', { name: 'New track' }));

      expect(screen.getByRole<HTMLInputElement>('searchbox', { name: 'What do you want to study?' }).value).toBe('');
    });

    it('keeps where the person is up to when the track is opened again and saved', async () => {
      const { repo } = await search('psalms');
      fireEvent.click(screen.getByRole('button', { name: /Psalms · Tanakh/ }));
      fireEvent.change(screen.getByRole('combobox', { name: 'Where are you up to?' }), { target: { value: '23' } });
      await submit();
      const before = repo.tracks()[0]?.schedule;

      fireEvent.click(screen.getByRole('button', { name: 'Edit: Psalms' }));
      await submit();

      expect(repo.tracks()[0]?.schedule).toEqual(before);
    });

    it('shows no suggestions and keeps the field list while nothing is typed', async () => {
      renderWith(await testServices(), <TracksView />);
      fireEvent.click(screen.getByRole('button', { name: 'New track' }));

      expect(screen.queryByRole('list', { name: 'Suggestions' })).toBeNull();
      expect(screen.getByRole('button', { name: 'Judaism' })).toBeTruthy();
    });
  });

  it.each([
    ['no title', '', 'Give the track a title.'],
    ['only spaces', '   ', 'Give the track a title.'],
  ])('asks for a title instead of saving a track with %s', async (_name, title, message) => {
    const { repo } = await openNewTrackForm();
    fireEvent.change(screen.getByRole('textbox', { name: 'Title' }), { target: { value: title } });
    await submit();
    expect(screen.getByText(message)).toBeTruthy();
    expect(repo.tracks()).toHaveLength(0);
  });

  it.each([
    { name: 'a reminder or a calendar event in the Android app', notifier: quietNotifier, offered: 'Reminder or calendar' },
    { name: 'the calendar in a browser', notifier: null, offered: 'Add to calendar' },
  ])('offers $name from the row of a saved track, as the day page does', async ({ notifier, offered }) => {
    const services = await testServices({ notifier });
    await services.repo.saveTrack({ title: 'Daf Yomi', color: '#27408b', schedule: { kind: 'fixedCycle', cycle: 'dafYomi' }, link: { provider: 'builtin' }, reminders: [], archived: false });
    renderWith(services, <TracksView />);

    fireEvent.click(screen.getByRole('button', { name: offered }));

    expect(screen.getByRole('dialog', { name: offered })).toBeTruthy();
  });

  it('shows the saved hours on the calendar button in a browser', async () => {
    const services = await testServices();
    const reminders = ['20:00', '07:00'].map((time) => ({ id: time, time, onlyIfNotDone: true }));
    await services.repo.saveTrack({ title: 'Daf Yomi', color: '#27408b', schedule: { kind: 'fixedCycle', cycle: 'dafYomi' }, link: { provider: 'builtin' }, reminders, archived: false });
    renderWith(services, <TracksView />);

    expect(screen.getByRole('button', { name: 'Add to calendar · 07:00, 20:00' })).toBeTruthy();
  });

  it.each([
    { name: 'opens the calendar after saving a study at a fixed time', untick: false, dialogs: 1 },
    { name: 'leaves the calendar out when the person unticks it', untick: true, dialogs: 0 },
  ])('$name in a browser, with no reminder of the app', async ({ untick, dialogs }) => {
    const { repo } = await openNewTrackForm();
    fireEvent.change(screen.getByRole('textbox', { name: 'Title' }), { target: { value: 'Guitar' } });
    fireEvent.change(screen.getByRole('combobox', { name: 'Time of day' }), { target: { value: 'fixed' } });
    expect(screen.queryByRole('checkbox', { name: 'Remind me to study' })).toBeNull();
    if (untick) fireEvent.click(screen.getByRole('checkbox', { name: 'Add to calendar after saving' }));

    await submit();

    expect(repo.tracks()[0]).toMatchObject({ time: { start: '20:00' }, reminders: [] });
    expect(screen.queryAllByRole('dialog', { name: 'Add to calendar' })).toHaveLength(dialogs);
  });

  it('names what each Remove button removes, for a reminder and for an extra link', async () => {
    await openNewTrackForm({ notifier: quietNotifier });

    fireEvent.click(screen.getByRole('button', { name: 'Add reminder' }));
    fireEvent.click(screen.getByRole('button', { name: 'Add link' }));

    expect(screen.getByRole('button', { name: 'Remove this reminder' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Remove this link' })).toBeTruthy();
  });

  it('saves the colour the person picks and the days left selected', async () => {
    const { repo } = await openNewTrackForm();
    fireEvent.change(screen.getByRole('textbox', { name: 'Title' }), { target: { value: 'Mishna' } });

    fireEvent.click(screen.getByRole('button', { name: 'Terracotta' }));
    fireEvent.click(screen.getByRole('button', { name: 'Every week' }));
    fireEvent.click(screen.getByRole('button', { name: 'Mon' }));
    await submit();

    expect(screen.queryByRole('alert')).toBeNull();
    expect(repo.tracks()[0]?.color).toBe('#c05621');
    expect(repo.tracks()[0]?.schedule).toMatchObject({ kind: 'freeform', recurrence: { type: 'weekly', daysOfWeek: [0, 2, 3, 4] } });
  });

  it('gives a weekday its own start time, and reminds at that time on that day', async () => {
    const { repo } = await openNewTrackForm({ notifier: quietNotifier });
    fireEvent.change(screen.getByRole('textbox', { name: 'Title' }), { target: { value: 'Mishna' } });
    fireEvent.click(screen.getByRole('button', { name: 'Every week' }));
    fireEvent.change(screen.getByLabelText('Time of day'), { target: { value: 'fixed' } });
    fireEvent.click(screen.getByRole('checkbox', { name: 'A different time on some days' }));
    setTime('Sun', '08:00');
    await submit();

    const track = repo.tracks()[0]!;
    expect(track.time).toEqual({ start: '20:00', dayStarts: { 0: '08:00' } });
    expect(track.reminders).toEqual([
      { id: 'at-start', time: '20:00', onlyIfNotDone: true, days: [1, 2, 3, 4] },
      { id: 'at-start:08:00', time: '08:00', onlyIfNotDone: true, days: [0] },
    ]);
  });

  it('offers numbered units, not the Talmud, the Mishnah or cycles, for something that is not Jewish study', async () => {
    await openNewTrackForm();

    const options = Array.from(screen.getByRole('combobox', { name: 'Material' }).querySelectorAll('option')).map((o) => o.textContent);

    expect(options).toEqual(['My own list (lessons, topics, exercises, levels)', 'Just count my sessions']);
  });

  it('starts Shnayim mikra from the Torah list: every day, under its own name, linking to the weekly reading page', async () => {
    const { repo } = await (async () => {
      const services = await testServices();
      renderWith(services, <TracksView />);
      return services;
    })();
    fireEvent.click(screen.getByRole('button', { name: 'New track' }));
    fireEvent.click(screen.getByRole('button', { name: 'Judaism' }));
    fireEvent.click(screen.getByRole('tab', { name: 'Torah and Tanakh' }));
    fireEvent.click(screen.getByRole('button', { name: 'Shnayim mikra ve’echad targum' }));

    expect(screen.getByRole<HTMLInputElement>('textbox', { name: 'Title' }).placeholder).toBe('Shnayim mikra ve’echad targum');
    await submit();

    const track = repo.tracks()[0];
    expect(track?.title).toBe('Shnayim mikra ve’echad targum');
    expect(track?.schedule).toMatchObject({ kind: 'freeform', recurrence: { type: 'daily' } });
    expect(track?.link).toEqual({ provider: 'template', urlTemplate: 'https://ot-va-ot.vercel.app/#/week' });
  });

  it.each([
    ['Halachot of the Rambam, by the book I choose', 'rambam'],
    ['Shulchan Arukh, by the part I choose', 'shulchanArukh'],
  ])('starts "%s" from a book and a chapter the person picks', async (label, curriculum) => {
    const services = await testServices();
    renderWith(services, <TracksView />);
    fireEvent.click(screen.getByRole('button', { name: 'New track' }));
    fireEvent.click(screen.getByRole('button', { name: 'Judaism' }));
    fireEvent.click(screen.getByRole('tab', { name: 'Halacha' }));
    fireEvent.click(screen.getByRole('button', { name: label }));

    const section = screen.getByRole<HTMLSelectElement>('combobox', { name: 'Start from' });
    fireEvent.change(section, { target: { value: section.options[1]?.value ?? '' } });
    fireEvent.change(screen.getByRole('combobox', { name: 'Where are you up to?' }), { target: { value: '2' } });
    await submit();

    expect(services.repo.tracks()[0]?.schedule).toMatchObject({ kind: 'sequential', curriculum });
  });

  it('offers the Talmud, the Mishnah and cycles for Jewish study', async () => {
    renderWith(await testServices(), <TracksView />);
    fireEvent.click(screen.getByRole('button', { name: 'New track' }));
    fireEvent.click(screen.getByRole('button', { name: 'Judaism' }));
    fireEvent.click(screen.getByRole('button', { name: 'A daf at my own pace' }));

    const options = Array.from(screen.getByRole('combobox', { name: 'Material' }).querySelectorAll('option')).map((o) => o.textContent);

    expect(options).toEqual([
      'An established cycle',
      'Talmud, with reviews',
      'Talmud, daf by daf',
      'Mishnah, one by one',
      'Jerusalem Talmud, at my own pace',
      'Tanakh, at my own pace',
      'Mishneh Torah (Rambam), at my own pace',
      'Shulchan Arukh, at my own pace',
      'My own list (lessons, exercises, chapters you number yourself)',
      'Just count my sessions',
    ]);
  });

  it.each([
    ['a Jewish-study track', true, 'Talmud, daf by daf'],
    ['a track that is not Jewish study', false, 'My own list (lessons, topics, exercises, levels)'],
  ])('shows the options of its own kind when %s is edited', async (_name, judaism, expected) => {
    const services = await testServices();
    renderWith(services, <TracksView />);
    fireEvent.click(screen.getByRole('button', { name: 'New track' }));
    if (judaism) {
      fireEvent.click(screen.getByRole('button', { name: 'Judaism' }));
      fireEvent.click(screen.getByRole('button', { name: 'A daf at my own pace' }));
    } else {
      fireEvent.click(screen.getByRole('button', { name: /Something else/ }));
    }
    fireEvent.change(screen.getByRole('textbox', { name: 'Title' }), { target: { value: 'My track' } });
    await submit();

    fireEvent.click(screen.getByRole('button', { name: 'Edit: My track' }));

    const options = Array.from(screen.getByRole('combobox', { name: 'Material' }).querySelectorAll('option')).map((o) => o.textContent);
    expect(options).toContain(expected);
    expect(options.includes('Talmud, daf by daf')).toBe(judaism);
  });

  it('keeps the steps of an imported learning path when the track is edited and saved', async () => {
    const services = await testServices();
    const file = { format: 'stepbylearn-path', version: 1, path: { id: 'p1', title: 'Learn Python', steps: [{ title: 'Basics', url: 'https://example.com/1' }, { title: 'Loops' }] } };
    await importPath(services.repo, parsePathExport(file), { startDate: '2026-12-21', daysOfWeek: [], color: '#3f4eb5' });
    renderWith(services, <TracksView />);

    fireEvent.click(screen.getByRole('button', { name: 'Edit: Learn Python' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Title' }), { target: { value: 'Python course' } });
    await submit();

    const track = services.repo.tracks()[0];
    expect(track?.title).toBe('Python course');
    expect(track?.steps).toEqual([{ title: 'Basics', url: 'https://example.com/1' }, { title: 'Loops' }]);
  });

  it('shows a track\'s note on its card in the list', async () => {
    const { repo } = await openNewTrackForm();
    fireEvent.change(screen.getByRole('textbox', { name: 'Title' }), { target: { value: 'Psalms' } });
    fireEvent.change(screen.getByRole('textbox', { name: 'Notes (optional)' }), { target: { value: 'One chapter before work' } });
    await submit();
    expect(repo.tracks()[0]!.notes).toBe('One chapter before work');
    expect(screen.getByText('One chapter before work')).toBeTruthy();
  });

  it('offers to undo a deleted track, and brings it back with one tap', async () => {
    const { repo } = await openNewTrackForm();
    fireEvent.change(screen.getByRole('textbox', { name: 'Title' }), { target: { value: 'Psalms' } });
    await submit();
    fireEvent.click(screen.getByRole('button', { name: 'Edit: Psalms' }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    await answerConfirm(true);
    expect(repo.tracks()).toEqual([]);
    expect(screen.getByText('Deleted "Psalms".')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    await act(async () => {});

    expect(repo.tracks().map((t) => t.title)).toEqual(['Psalms']);
    expect(screen.queryByText('Deleted "Psalms".')).toBeNull();
  });

  it('puts a track away and brings it back with its days', async () => {
    const { repo } = await openNewTrackForm();
    fireEvent.change(screen.getByRole('textbox', { name: 'Title' }), { target: { value: 'Psalms' } });
    await submit();
    const id = repo.tracks()[0]!.id;
    await act(() => repo.setDone(id, '2026-11-12', true));
    fireEvent.click(screen.getByRole('button', { name: 'Edit: Psalms' }));

    await act(async () => void fireEvent.click(screen.getByRole('button', { name: 'Archive' })));
    expect(repo.track(id)?.archived).toBe(true);
    expect(screen.queryByRole('button', { name: 'Edit: Psalms' })).toBeNull();

    await act(async () => void fireEvent.click(screen.getByRole('button', { name: 'Bring back: Psalms', hidden: true })));
    expect(screen.getByRole('button', { name: 'Edit: Psalms' })).toBeTruthy();
    expect(repo.isDone(id, '2026-11-12')).toBe(true);
  });

  it('saves a track with a title and lists it', async () => {
    const { repo } = await openNewTrackForm();
    fireEvent.change(screen.getByRole('textbox', { name: 'Title' }), { target: { value: 'Psalms' } });
    await submit();
    expect(repo.tracks().map((t) => t.title)).toEqual(['Psalms']);
    expect(screen.getByText('Psalms')).toBeTruthy();
  });

  it('asks before deleting a track, and says nothing about groups when it has none', async () => {
    const { repo } = await openNewTrackForm();
    fireEvent.change(screen.getByRole('textbox', { name: 'Title' }), { target: { value: 'Psalms' } });
    await submit();
    fireEvent.click(screen.getByRole('button', { name: /Edit: Psalms/ }));
    await act(async () => void fireEvent.click(screen.getByRole('button', { name: 'Delete' })));
    expect((await screen.findByRole('alertdialog')).textContent).toMatch(/^Delete this track\? Its history/);
    await answerConfirm(true);
    expect(repo.tracks()).toHaveLength(0);
  });

  describe('for something that is not Jewish study', () => {
    async function openPreset(category: string, preset: string) {
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(new Date(2026, 10, 12, 12));
      const services = await testServices();
      renderWith(services, <TracksView />);
      fireEvent.click(screen.getByRole('button', { name: 'New track' }));
      fireEvent.click(screen.getByRole('button', { name: category }));
      fireEvent.click(screen.getByRole('button', { name: preset }));
      return services;
    }
    afterEach(() => vi.useRealTimers());

    it('offers skills and practice as a field of its own', async () => {
      renderWith(await testServices(), <TracksView />);
      fireEvent.click(screen.getByRole('button', { name: 'New track' }));
      fireEvent.click(screen.getByRole('button', { name: 'Skills and practice' }));

      expect(screen.getAllByRole('button', { name: /instrument|Coding|Drawing|Exercise|Meditation/ })).toHaveLength(5);
    });

    it('asks for a date to finish a book by once the total is known', async () => {
      await openPreset('Reading', 'A book, by pages');
      expect(screen.queryByLabelText(/Finish by/)).toBeNull();

      fireEvent.change(screen.getByRole('spinbutton', { name: 'Total units (optional)' }), { target: { value: '100' } });

      expect(screen.getByLabelText(/Finish by/)).toBeTruthy();
    });

    it('asks for the exam date straight away for exam preparation', async () => {
      await openPreset('Studies and exams', 'Exam preparation');

      expect(screen.getByLabelText(/Exam date/)).toBeTruthy();
    });

    it('spreads the units over the days until the finish date', async () => {
      const { repo } = await openPreset('Reading', 'A book, by pages');
      fireEvent.change(screen.getByRole('spinbutton', { name: 'Total units (optional)' }), { target: { value: '100' } });
      fireEvent.change(screen.getByLabelText(/Finish by/), { target: { value: '2026-12-01' } });

      expect(screen.getByText('That is 5 per session.')).toBeTruthy();
      await submit();

      const schedule = repo.tracks()[0]?.schedule;
      expect(schedule).toMatchObject({ kind: 'sequential', unitLabel: 'Page', unitsPerSession: 5, totalUnits: 100 });
    });

    it('refuses a finish date before any session falls', async () => {
      const { repo } = await openPreset('Reading', 'A book, by pages');
      fireEvent.change(screen.getByRole('spinbutton', { name: 'Total units (optional)' }), { target: { value: '100' } });
      fireEvent.change(screen.getByLabelText(/Finish by/), { target: { value: '2026-11-01' } });
      await submit();

      expect(screen.getByText('No session falls before that date.')).toBeTruthy();
      expect(repo.tracks()).toHaveLength(0);
    });

    it('lets a unit name be picked instead of typed', async () => {
      await openPreset('Reading', 'A book, by pages');

      fireEvent.click(screen.getByRole('button', { name: 'Episode' }));

      expect(screen.getByRole('textbox', { name: 'Unit name' })).toHaveProperty('value', 'Episode');
    });

    it('keeps a session length and an exam date, and shows how long until the exam', async () => {
      const { repo } = await openPreset('Studies and exams', 'Exam preparation');
      fireEvent.change(screen.getByRole('spinbutton', { name: 'Minutes per session (optional)' }), { target: { value: '45' } });
      fireEvent.change(screen.getByLabelText(/Exam date/), { target: { value: '2026-11-20' } });
      await submit();

      expect(repo.tracks()[0]).toMatchObject({ sessionMinutes: 45, goal: { date: '2026-11-20', kind: 'exam' } });
      expect(screen.getByText('45 min')).toBeTruthy();
      expect(screen.getByText('Exam in 8 days')).toBeTruthy();
    });

    it('shows a saved goal date again when the track is edited', async () => {
      const { repo } = await openPreset('Reading', 'A book, by pages');
      fireEvent.change(screen.getByRole('spinbutton', { name: 'Total units (optional)' }), { target: { value: '100' } });
      fireEvent.change(screen.getByLabelText(/Finish by/), { target: { value: '2026-12-01' } });
      await submit();

      fireEvent.click(screen.getByRole('button', { name: /^Edit: / }));

      expect(screen.getByLabelText(/Finish by/)).toHaveProperty('value', '2026-12-01');
      expect(repo.tracks()[0]?.goal).toEqual({ date: '2026-12-01', kind: 'finish' });
    });

    it('stores neither field when they are left empty', async () => {
      const { repo } = await openPreset('Reading', 'A book, by pages');
      await submit();

      expect(repo.tracks()[0]).not.toHaveProperty('sessionMinutes');
      expect(repo.tracks()[0]).not.toHaveProperty('goal');
    });
  });
});
