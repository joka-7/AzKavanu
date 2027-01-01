// @vitest-environment happy-dom
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { InstallBanner } from '../src/InstallBanner';
import { renderWith, testServices } from './services';

/** A touch screen or not, as the browser reports it. */
function onTouchScreen(touch: boolean) {
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: touch && query === '(pointer: coarse)', addEventListener() {}, removeEventListener() {} }));
}

async function renderBanner() {
  renderWith(await testServices(), <InstallBanner />);
}

describe('InstallBanner', () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    localStorage.clear();
  });

  it('offers an install button, which says where the menu item is when the browser cannot install itself', async () => {
    onTouchScreen(true);
    await renderBanner();

    fireEvent.click(screen.getByRole('button', { name: 'Install' }));

    expect(screen.getByRole('status').textContent).toMatch(/Open its menu/);
  });

  it('says how to install only after the button was pressed and could not', async () => {
    onTouchScreen(true);
    await renderBanner();

    expect(screen.queryByRole('status')).toBeNull();
  });

  it('shows on a phone, and stays away once dismissed', async () => {
    onTouchScreen(true);
    await renderBanner();
    expect(screen.getByText('Use Az Kavanu as an app on this phone')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Not now' }));
    expect(screen.queryByText('Use Az Kavanu as an app on this phone')).toBeNull();
    cleanup();
    await renderBanner();
    expect(screen.queryByText('Use Az Kavanu as an app on this phone')).toBeNull();
  });

  it('does not show on a computer', async () => {
    onTouchScreen(false);
    await renderBanner();
    expect(screen.queryByText('Use Az Kavanu as an app on this phone')).toBeNull();
  });
});
