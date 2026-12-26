// @vitest-environment happy-dom
import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import { pathTrackId, resolveLink } from '@kavanu/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { setDeviceLocale } from '../../src/deviceLanguage';
import { PathImport } from '../../src/views/PathImport';
import { renderWith, testServices } from '../services';

const exported = {
  format: 'stepbylearn-path',
  version: 1,
  path: { id: 'p1', title: 'Learn Python', steps: [{ title: 'Basics', url: 'https://example.com/1' }, { title: 'Loops' }] },
};

async function chooseFile(text: string) {
  const input = document.querySelector('input[type=file]') as HTMLInputElement;
  Object.defineProperty(input, 'files', { value: [new File([text], 'path.json', { type: 'application/json' })], configurable: true });
  await act(async () => {
    fireEvent.change(input);
    await new Promise((resolve) => setTimeout(resolve, 20)); // file.text() is async
  });
}

describe('PathImport', () => {
  afterEach(cleanup);

  it('adds the path to the plan after the person confirms, with each step\u2019s link', async () => {
    const services = await testServices();
    renderWith(services, <PathImport />);

    await chooseFile(JSON.stringify(exported));
    expect(screen.getByText('Learn Python: 2 steps, one per session.')).toBeTruthy();
    expect(services.repo.tracks()).toHaveLength(0);
    fireEvent.change(screen.getByLabelText('Start date'), { target: { value: '2026-12-21' } });
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Add to my plan' })));

    const track = services.repo.track(pathTrackId('p1'));
    expect(track?.title).toBe('Learn Python');
    const session = services.repo.session(track!, '2026-12-21');
    expect(session?.label).toBe('Basics');
    expect(resolveLink(track!, session!)).toBe('https://example.com/1');
    expect(screen.getByRole('status').textContent).toBe('Added “Learn Python” to your plan.');
  });

  it('says a path imported before is updated, and hides the schedule fields', async () => {
    const services = await testServices();
    renderWith(services, <PathImport />);
    await chooseFile(JSON.stringify(exported));
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Add to my plan' })));

    await chooseFile(JSON.stringify({ ...exported, path: { ...exported.path, title: 'Other', steps: [{ title: 'Basics', url: 'https://example.org/1' }] } }));

    expect(screen.getByText('This updates “Learn Python”: 1 changed, 0 added, 1 removed.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Update the path' })).toBeTruthy();
    expect(screen.getByText(/already in your plan/)).toBeTruthy();
    expect(screen.queryByLabelText('Start date')).toBeNull();
  });

  it.each([
    ['a file that is not JSON', '{nope'],
    ['JSON that is not a path', JSON.stringify({ passwords: {} })],
    ['a path with an unsafe link', JSON.stringify({ ...exported, path: { ...exported.path, steps: [{ title: 'x', url: 'javascript:alert(1)' }] } })],
  ])('refuses %s and changes nothing', async (_name, text) => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const services = await testServices();
    renderWith(services, <PathImport />);

    await chooseFile(text);

    expect(screen.getByRole('status').textContent).toContain('could not be imported');
    expect(screen.queryByRole('button', { name: 'Add to my plan' })).toBeNull();
    expect(services.repo.tracks()).toHaveLength(0);
  });

  it('keeps a live region on screen from the start, so the result of an import is announced', async () => {
    const services = await testServices();
    renderWith(services, <PathImport />);

    expect(screen.getByRole('status').textContent).toBe('');
  });

  it('shows the date and weekday fields again when the earlier track is no longer a sequential plan', async () => {
    const services = await testServices();
    renderWith(services, <PathImport />);
    await chooseFile(JSON.stringify(exported));
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Add to my plan' })));
    const first = services.repo.track(pathTrackId('p1'))!;
    await services.repo.saveTrack({ ...first, schedule: { kind: 'freeform', startDate: '2026-12-21', recurrence: { type: 'daily' } } });

    await chooseFile(JSON.stringify(exported));

    expect(screen.getByLabelText('Start date')).toBeTruthy();
    expect(screen.queryByText(/already in your plan/)).toBeNull();
  });

  it('speaks Hebrew when the device language is Hebrew', async () => {
    const services = await testServices();
    await setDeviceLocale(services.repo, 'he');
    renderWith(services, <PathImport />);

    await chooseFile(JSON.stringify(exported));

    expect(screen.getByText('Learn Python: 2 שלבים, שלב אחד בכל יום לימוד.')).toBeTruthy();
    expect(screen.getByRole('group').getAttribute('aria-describedby')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'הוספה לתוכנית' })).toBeTruthy();
  });
});
