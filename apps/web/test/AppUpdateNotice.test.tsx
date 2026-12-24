// @vitest-environment happy-dom
import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppUpdateNotice } from '../src/AppUpdateNotice';
import { renderWith, testServices } from './services';

const TITLE = 'A new version of the app is ready.';
async function show(check: () => Promise<string | null>) {
  cleanup();
  await act(async () => void renderWith(await testServices(), <AppUpdateNotice check={check} />));
}

describe('AppUpdateNotice', () => {
  beforeEach(() => localStorage.clear());
  afterEach(cleanup);

  it('links to a newer version, and does not mention it again once dismissed', async () => {
    await show(async () => '1.0.9');
    expect(screen.getByRole('link', { name: 'Download' }).getAttribute('href')).toContain('/releases/latest/download/AzKavanu.apk');

    fireEvent.click(screen.getByRole('button', { name: 'Not now' }));
    localStorage.removeItem('azk.updateCheckedAt');
    await show(async () => '1.0.9');

    expect(screen.queryByText(TITLE)).toBeNull();
  });

  it('asks at most once a day when there is nothing new', async () => {
    const check = vi.fn(async () => null);

    await show(check);
    await show(check);

    expect(check).toHaveBeenCalledTimes(1);
  });

  it('stays quiet when the check fails, and asks again next time', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const check = vi.fn(async () => Promise.reject(new Error('offline')));

    await show(check);
    await show(check);

    expect(screen.queryByText(TITLE)).toBeNull();
    expect(check).toHaveBeenCalledTimes(2);
  });
});
