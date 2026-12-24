// @vitest-environment happy-dom
import { WrongPassphraseError, type GroupManager, type KeyLock } from '@kavanu/core';
import { act, cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { SigningKeyLock } from '../../src/views/SigningKeyLock';
import { answerConfirm, renderWith, testServices } from '../services';

const GOOD = 'four quiet green lamps';

async function show(lock: KeyLock) {
  const calls: string[] = [];
  const groups = {
    subscribe: () => () => {},
    keyLock: async () => lock,
    protectKeys: async (passphrase: string) => void calls.push(`protect ${passphrase}`),
    unlockKeys: async (passphrase: string) => {
      if (passphrase !== GOOD) throw new WrongPassphraseError();
      calls.push('unlock');
    },
  } as unknown as GroupManager;
  await act(async () => void renderWith(await testServices(), <SigningKeyLock groups={groups} />));
  return calls;
}

function fill(form: HTMLElement, ...values: string[]) {
  const inputs = form.querySelectorAll('input');
  values.forEach((value, i) => fireEvent.change(inputs[i]!, { target: { value } }));
}
const press = (form: HTMLElement, name: string) => act(async () => void fireEvent.click(within(form).getByRole('button', { name })));
const forms = () => [...document.querySelectorAll('form')];

describe('SigningKeyLock', () => {
  afterEach(cleanup);

  it.each([
    { lock: 'none' as const, says: 'Lock your group keys with a passphrase' },
    { lock: 'open' as const, says: 'Your group keys are locked with a passphrase' },
  ])('offers to choose a passphrase when the keys are $lock', async ({ lock, says }) => {
    const calls = await show(lock);
    expect(screen.getByText(says)).toBeDefined();

    fill(forms()[0]!, GOOD, GOOD);
    await press(forms()[0]!, 'Lock with this passphrase');

    expect(calls).toEqual([`protect ${GOOD}`]);
  });

  it('asks a device without the passphrase for it, and says when it is wrong', async () => {
    const calls = await show('locked');

    fill(forms()[0]!, 'four quiet green lights');
    await press(forms()[0]!, 'Open');
    expect(within(forms()[0]!).getByRole('alert').textContent).toContain('does not open');
    fill(forms()[0]!, GOOD);
    await press(forms()[0]!, 'Open');

    expect(calls).toEqual(['unlock']);
  });

  it.each([
    { yes: true, calls: ['protect five loud orange boats'] },
    { yes: false, calls: [] },
  ])('gives up the old keys only after a yes: $yes', async ({ yes, calls: expected }) => {
    const calls = await show('locked');

    fill(forms()[1]!, 'five loud orange boats', 'five loud orange boats');
    await press(forms()[1]!, 'Lock with this passphrase');
    await answerConfirm(yes);

    expect(calls).toEqual(expected);
  });
});
