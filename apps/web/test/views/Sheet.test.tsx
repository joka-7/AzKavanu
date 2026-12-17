// @vitest-environment happy-dom
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Sheet } from '../../src/views/Sheet';
import { renderWith, testServices } from '../services';

async function show(onClose: () => void) {
  renderWith(
    await testServices(),
    <Sheet title="Invite people" onClose={onClose}>
      <button>Inside</button>
    </Sheet>,
  );
}

describe('Sheet', () => {
  afterEach(cleanup);

  it('shows its title and content in a dialog, with the close button focused', async () => {
    await show(() => {});

    const dialog = screen.getByRole('dialog', { name: 'Invite people' });
    expect(dialog.textContent).toContain('Inside');
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Close' }));
  });

  it.each([
    ['the Close button', () => fireEvent.click(screen.getByRole('button', { name: 'Close' }))],
    ['Escape', () => fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })],
    ['the dimmed area', () => fireEvent.click(screen.getByTestId('sheet-backdrop'))],
  ])('closes on %s', async (_name, act) => {
    const onClose = vi.fn();
    await show(onClose);

    act();

    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('stays open when the content is clicked', async () => {
    const onClose = vi.fn();
    await show(onClose);

    fireEvent.click(screen.getByRole('button', { name: 'Inside' }));

    expect(onClose).not.toHaveBeenCalled();
  });
});
