// @vitest-environment happy-dom
import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import { MemoryStore, Repository, formatHlc } from '@kavanu/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { deviceLocale } from '../../src/deviceLanguage';
import { SettingsView } from '../../src/views/SettingsView';
import { aiChats, saveAiConfig, isAiReady, loadAiChat, loadAiConfig } from '../../src/platform/ai';
import { answerConfirm, quietNotifier, renderWith, testServices } from '../services';

const track = {
  id: 't_x',
  title: 'Imported track',
  color: '#27408b',
  schedule: { kind: 'fixedCycle', cycle: 'dafYomi' },
  link: { provider: 'builtin' },
  reminders: [],
  archived: false,
  deleted: false,
  hlc: formatHlc(Date.now(), 0, 'other'),
};

async function chooseFile(text: string) {
  const input = document.querySelector('input[type=file]') as HTMLInputElement;
  const file = new File([text], 'export.json', { type: 'application/json' });
  Object.defineProperty(input, 'files', { value: [file], configurable: true });
  await act(async () => {
    fireEvent.change(input);
    await new Promise((resolve) => setTimeout(resolve, 20)); // file.text() and the import are async
  });
}

describe('SettingsView', () => {
  afterEach(cleanup);

  it.each([
    ['English', 'en'],
    ['עברית', 'he'],
    ['Français', 'fr'],
  ])('switches the interface to %s', async (label, locale) => {
    const services = await testServices();
    renderWith(services, <SettingsView onOpenIntro={() => undefined} />);

    await act(async () => void fireEvent.click(screen.getByRole('button', { name: label })));

    expect(deviceLocale(services.repo)).toBe(locale);
  });

  it.each([
    { name: 'the state of its reminders in the Android app', notifier: quietNotifier, calendar: 0, quiet: 1 },
    { name: 'that the calendar reminds in a browser', notifier: null, calendar: 1, quiet: 0 },
  ])('says $name', async ({ notifier, calendar, quiet }) => {
    const services = await testServices({ notifier });
    await act(async () => void renderWith(services, <SettingsView onOpenIntro={() => undefined} />));

    expect(screen.queryAllByText(/In a browser your calendar reminds you/)).toHaveLength(calendar);
    expect(screen.queryAllByRole('switch', { name: /No reminders on Shabbat/ })).toHaveLength(quiet);
  });

  it('forgets the AI keys with the rest of the local data, and never puts them in an export', async () => {
    const services = await testServices();
    renderWith(services, <SettingsView onOpenIntro={() => undefined} />);
    vi.spyOn(location, 'reload').mockImplementation(() => undefined);
    saveAiConfig({ providers: [{ provider: 'openai', model: 'gpt', apiKeys: ['test-key'] }], ollamaUrl: '' });
    expect(JSON.stringify(services.repo.exportAll())).not.toContain('test-key');

    fireEvent.click(screen.getByRole('button', { name: 'Delete local data' }));
    await answerConfirm(true);

    expect(isAiReady(loadAiConfig())).toBe(false);
  });

  it('lets the person make all text smaller, and remembers the choice', async () => {
    const services = await testServices();
    renderWith(services, <SettingsView onOpenIntro={() => undefined} />);

    await act(async () => void fireEvent.click(screen.getByRole('button', { name: 'Small' })));

    expect(services.repo.setting('textSize', 'normal')).toBe('small');
  });

  it('lets the person make all text larger, and remembers the choice', async () => {
    const services = await testServices();
    renderWith(services, <SettingsView onOpenIntro={() => undefined} />);
    expect(screen.getByRole('button', { name: 'Normal' }).getAttribute('aria-pressed')).toBe('true');

    await act(async () => void fireEvent.click(screen.getByRole('button', { name: 'Larger' })));

    expect(services.repo.setting('textSize', 'normal')).toBe('larger');
    expect(screen.getByRole('button', { name: 'Larger' }).getAttribute('aria-pressed')).toBe('true');
  });

  it('introduces the app and says where the data lives', async () => {
    renderWith(await testServices(), <SettingsView onOpenIntro={() => undefined} />);

    expect(screen.getByRole('heading', { name: 'About Az Kavanu' })).toBeTruthy();
    expect(screen.getByText(/there is no server of ours that can read it/)).toBeTruthy();
  });

  it('tells the person when data on this device could not be read, and says nothing otherwise', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const clean = await testServices();
    const { unmount } = renderWith(clean, <SettingsView onOpenIntro={() => undefined} />);
    expect(screen.queryByText(/could not be read, so it was left untouched/)).toBeNull();
    unmount();

    const store = new MemoryStore();
    await store.set('doc:settings', { schemaVersion: 99, records: {} });
    const repo = new Repository(store, 'test_device');
    await repo.load();
    renderWith(await testServices({ repo }), <SettingsView onOpenIntro={() => undefined} />);

    expect(screen.getByRole('alert').textContent).toContain('could not be read, so it was left untouched');
  });

  it('explains data saved with a wrong clock, and dates it anew only once the person confirms the time', async () => {
    const services = await testServices();
    const errors = [{ name: 'tracks', message: '', needsClientUpdate: false, clockAhead: true }];
    const status = { state: 'synced' as const, at: 0, report: { pulled: [], pushed: [], errors } };
    services.sync.getStatus = () => status;
    const fixDates = vi.spyOn(services.sync, 'fixDates').mockResolvedValue(undefined);
    renderWith(services, <SettingsView onOpenIntro={() => undefined} />);
    expect(screen.getByRole('alert').textContent).toContain('while its clock was ahead');

    fireEvent.click(screen.getByRole('button', { name: 'Fix the dates' }));
    await answerConfirm(false);
    expect(fixDates).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Fix the dates' }));
    await answerConfirm(true);
    expect(fixDates).toHaveBeenCalledOnce();
  });

  it('keeps the longer explanations hidden until they are asked for', async () => {
    const { container } = renderWith(await testServices(), <SettingsView onOpenIntro={() => undefined} />);
    const screenClasses = () => container.querySelector('.settings')!.classList;
    expect(screenClasses().contains('show-explain')).toBe(false);

    fireEvent.click(screen.getByRole('switch', { name: 'Show explanations of the settings' }));

    expect(screenClasses().contains('show-explain')).toBe(true);
  });

  it('lets the person choose the dark colours', async () => {
    renderWith(await testServices(), <SettingsView onOpenIntro={() => undefined} />);
    fireEvent.click(screen.getByRole('button', { name: 'Dark' }));
    expect(screen.getByRole('button', { name: 'Dark' }).getAttribute('aria-pressed')).toBe('true');
    expect(document.documentElement.style.colorScheme).toBe('dark');
    fireEvent.click(screen.getByRole('button', { name: 'As on this device' }));
  });

  it('turns the Hebrew date on, and remembers it', async () => {
    const services = await testServices();
    renderWith(services, <SettingsView onOpenIntro={() => undefined} />);
    const toggle = screen.getByRole<HTMLInputElement>('switch', { name: /Also show the Hebrew date/ });
    expect(toggle.checked).toBe(false);

    await act(async () => void fireEvent.click(toggle));

    expect(services.repo.setting('hebrewDates', false)).toBe(true);
  });

  it.each([
    { name: 'no key', apiKeys: [], says: 'No key saved', form: true },
    { name: 'two keys', apiKeys: ['test-key-1', 'test-key-2'], says: '2 keys saved', form: false },
  ])('with $name, says so and folds the steps for another key away: $form', async ({ apiKeys, says, form }) => {
    saveAiConfig({ providers: apiKeys.length ? [{ provider: 'openai', model: 'gpt', apiKeys }] : [], ollamaUrl: '' });
    const { container } = renderWith(await testServices(), <SettingsView onOpenIntro={() => undefined} />);
    expect(screen.getByText(says)).toBeTruthy();
    expect(container.querySelector('.key-form-hidden') === null).toBe(form);

    if (!form) fireEvent.click(screen.getByRole('button', { name: 'Add a key' }));
    expect(container.querySelector('.key-form-hidden')).toBeNull();
  });

  it('remembers the free chat to offer first', async () => {
    renderWith(await testServices(), <SettingsView onOpenIntro={() => undefined} />);
    fireEvent.click(screen.getByRole('button', { name: 'Claude' }));
    expect(aiChats(loadAiChat())[0]!.id).toBe('claude');
  });

  it('offers the introduction', async () => {
    const onOpenIntro = vi.fn();
    renderWith(await testServices(), <SettingsView onOpenIntro={onOpenIntro} />);
    fireEvent.click(screen.getByRole('button', { name: 'How the app works' }));
    expect(onOpenIntro).toHaveBeenCalledOnce();
  });

  it.each([
    ['an export', JSON.stringify({ tracks: { schemaVersion: 1, records: { t_x: track } } }), 'Imported. 1 part of your data was updated.', 1],
    ['a file that is not JSON', '{nope', 'That file could not be imported, and nothing was changed. Choose a file made by Export as JSON.', 0],
    ['JSON that is not an export', JSON.stringify({ passwords: {} }), 'That file could not be imported, and nothing was changed. Choose a file made by Export as JSON.', 0],
  ])('importing %s says what happened', async (_name, text, message, tracks) => {
    const services = await testServices();
    renderWith(services, <SettingsView onOpenIntro={() => undefined} />);
    await chooseFile(text);
    expect(screen.getByText(message)).toBeTruthy();
    expect(services.repo.tracks()).toHaveLength(tracks);
  });
});
