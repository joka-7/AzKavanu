// @vitest-environment happy-dom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { ServicesContext } from '../src/context';
import { SyncStartNotice } from '../src/SyncStartNotice';
import { testServices } from './services';

describe('SyncStartNotice', () => {
  afterEach(cleanup);

  it.each([
    { renewing: true, shown: true },
    { renewing: false, shown: false },
  ])('shows that sync is starting only while the sign-in is being renewed (renewing: $renewing)', async ({ renewing, shown }) => {
    const services = await testServices();
    services.sync.isRenewing = () => renewing;
    render(
      <ServicesContext.Provider value={services}>
        <SyncStartNotice />
      </ServicesContext.Provider>,
    );

    const note = screen.queryByRole('status');
    expect(Boolean(note)).toBe(shown);
    if (note) expect(note.textContent).toContain('Syncing with Drive');
  });
});
