// @vitest-environment happy-dom
import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import { formatHlc } from '@kavanu/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SettingsView } from '../../src/views/SettingsView';
import { renderWith, testServices } from '../services';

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

  it('keeps the language on screen as a choice when Outside Israel is picked and no language was chosen', async () => {
    const services = await testServices();
    renderWith(services, <SettingsView onOpenTour={() => undefined} />);

    await act(async () => void fireEvent.click(screen.getByRole('radio', { name: 'Outside Israel' })));

    expect(services.repo.setting('israel', null)).toBe(false);
    expect(services.repo.setting('locale', null)).not.toBeNull();
  });

  it('does not touch a language that was already chosen when the Israel setting changes', async () => {
    const services = await testServices();
    await services.repo.setSetting('locale', 'he');
    renderWith(services, <SettingsView onOpenTour={() => undefined} />);

    await act(async () => void fireEvent.click(screen.getByRole('radio', { name: 'חוץ לארץ' })));

    expect(services.repo.setting('locale', null)).toBe('he');
  });

  it.each([
    ['English', 'en'],
    ['עברית', 'he'],
    ['Français', 'fr'],
  ])('switches the interface to %s', async (label, locale) => {
    const services = await testServices();
    renderWith(services, <SettingsView onOpenTour={() => undefined} />);

    await act(async () => void fireEvent.click(screen.getByRole('button', { name: label })));

    expect(services.repo.setting('locale', 'none')).toBe(locale);
  });

  it('lets the person make all text larger, and remembers the choice', async () => {
    const services = await testServices();
    renderWith(services, <SettingsView onOpenTour={() => undefined} />);
    expect(screen.getByRole('button', { name: 'Normal' }).getAttribute('aria-pressed')).toBe('true');

    await act(async () => void fireEvent.click(screen.getByRole('button', { name: 'Larger' })));

    expect(services.repo.setting('textSize', 'normal')).toBe('larger');
    expect(screen.getByRole('button', { name: 'Larger' }).getAttribute('aria-pressed')).toBe('true');
  });

  it('introduces the app and says where the data lives', async () => {
    renderWith(await testServices(), <SettingsView onOpenTour={() => undefined} />);

    expect(screen.getByRole('heading', { name: 'About Az Kavanu' })).toBeTruthy();
    expect(screen.getByText(/there is no server of ours that can read it/)).toBeTruthy();
  });

  it('offers the tour of the app', async () => {
    const onOpenTour = vi.fn();
    renderWith(await testServices(), <SettingsView onOpenTour={onOpenTour} />);
    fireEvent.click(screen.getByRole('button', { name: 'Tour of the app' }));
    expect(onOpenTour).toHaveBeenCalledOnce();
  });

  it.each([
    ['an export', JSON.stringify({ tracks: { schemaVersion: 1, records: { t_x: track } } }), 'Imported. 1 part of your data was updated.', 1],
    ['a file that is not JSON', '{nope', 'That file could not be imported, and nothing was changed. Choose a file made by Export as JSON.', 0],
    ['JSON that is not an export', JSON.stringify({ passwords: {} }), 'That file could not be imported, and nothing was changed. Choose a file made by Export as JSON.', 0],
  ])('importing %s says what happened', async (_name, text, message, tracks) => {
    const services = await testServices();
    renderWith(services, <SettingsView onOpenTour={() => undefined} />);
    await chooseFile(text);
    expect(screen.getByText(message)).toBeTruthy();
    expect(services.repo.tracks()).toHaveLength(tracks);
  });
});
