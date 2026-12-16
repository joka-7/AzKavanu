// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ServicesContext } from '../src/context';
import { ViewBoundary } from '../src/ViewBoundary';
import { testServices } from './services';

function Broken({ message }: { message: string }): never {
  throw new Error(message);
}

async function show(message: string | null, reload: () => void) {
  const services = await testServices();
  render(
    <ServicesContext.Provider value={services}>
      <ViewBoundary reload={reload}>{message === null ? <p>fine</p> : <Broken message={message} />}</ViewBoundary>
    </ServicesContext.Provider>,
  );
}

describe('ViewBoundary', () => {
  beforeEach(() => {
    sessionStorage.clear();
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('shows its children when nothing fails', async () => {
    const reload = vi.fn();
    await show(null, reload);
    expect(screen.getByText('fine')).toBeTruthy();
    expect(reload).not.toHaveBeenCalled();
  });

  it.each([
    'Failed to fetch dynamically imported module: https://x/assets/TracksView-abc.js',
    'error loading dynamically imported module',
    'Importing a module script failed.',
  ])('reloads once when a screen file is gone after an update (%s)', async (message) => {
    const reload = vi.fn();
    await show(message, reload);
    expect(reload).toHaveBeenCalledOnce();
  });

  it('does not reload a second time in the same visit, and offers a button instead', async () => {
    const reload = vi.fn();
    sessionStorage.setItem('kavanu.chunkReload', '1');
    await show('Failed to fetch dynamically imported module', reload);

    expect(reload).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Reload' }));
    expect(reload).toHaveBeenCalledOnce();
  });

  it('shows a way forward instead of a blank page for any other error, without reloading', async () => {
    const reload = vi.fn();
    await show('boom', reload);

    expect(screen.getByRole('alert').textContent).toContain('Something went wrong');
    expect(reload).not.toHaveBeenCalled();
  });
});
