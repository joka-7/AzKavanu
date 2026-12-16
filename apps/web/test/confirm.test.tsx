// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { ServicesContext } from '../src/context';
import { ConfirmProvider, useConfirm } from '../src/confirm';
import { testServices } from './services';

function Ask({ onAnswer, label }: { onAnswer: (answer: boolean) => void; label?: string | undefined }) {
  const confirm = useConfirm();
  return <button onClick={() => void confirm('Delete this group?', label ? { confirmLabel: label } : {}).then(onAnswer)}>ask</button>;
}

async function show(label?: string) {
  const answers: boolean[] = [];
  const services = await testServices();
  render(
    <ServicesContext.Provider value={services}>
      <ConfirmProvider>
        <Ask label={label} onAnswer={(a) => answers.push(a)} />
      </ConfirmProvider>
    </ServicesContext.Provider>,
  );
  fireEvent.click(screen.getByRole('button', { name: 'ask' }));
  return answers;
}

describe('useConfirm', () => {
  afterEach(cleanup);

  it.each([
    { how: 'taps the action button', act: () => fireEvent.click(screen.getByRole('button', { name: 'Delete group' })), expected: true },
    { how: 'taps Cancel', act: () => fireEvent.click(screen.getByRole('button', { name: 'Cancel' })), expected: false },
    { how: 'presses Escape', act: () => fireEvent.keyDown(screen.getByRole('alertdialog'), { key: 'Escape' }), expected: false },
    { how: 'taps outside the box', act: () => fireEvent.click(screen.getByTestId('confirm-backdrop')), expected: false },
  ])('answers $expected when the person $how, and closes', async ({ act: respond, expected }) => {
    const answers = await show('Delete group');
    expect(screen.getByRole('alertdialog').textContent).toContain('Delete this group?');

    await act(async () => respond());

    expect(answers).toEqual([expected]);
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it('puts the focus on Cancel, so a stray Enter does not delete anything', async () => {
    await show('Delete group');
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Cancel' }));
  });

  it('names the action button "Confirm" when the caller gives no label', async () => {
    await show();
    expect(screen.getByRole('button', { name: 'Confirm' })).toBeTruthy();
  });
});
