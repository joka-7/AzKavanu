// @vitest-environment happy-dom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { StartupError } from '../src/StartupError';

describe('StartupError', () => {
  afterEach(cleanup);

  it('shows what went wrong and offers a way forward', () => {
    render(<StartupError error={new Error('storage denied')} />);
    expect(screen.getByRole('alert')).toBeTruthy();
    expect(screen.getByText('storage denied')).toBeTruthy();
    for (const name of ['Try again', 'Save a copy of the stored data', 'Delete local data and start over']) {
      expect(screen.getByRole('button', { name })).toBeTruthy();
    }
  });
});
