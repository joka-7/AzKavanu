// @vitest-environment happy-dom
import { WrongPassphraseError, type GroupManager, type GroupView } from '@kavanu/core';
import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { SealKeyBackup } from '../../src/views/SealKeyBackup';
import { renderWith, testServices } from '../services';

const GOOD = 'four quiet green lamps';

async function show(view: Partial<GroupView>) {
  const calls: string[] = [];
  const groups = {
    backUpSealingKey: async (_id: string, passphrase: string) => void calls.push(`backup ${passphrase}`),
    unlockSealingKey: async (_id: string, passphrase: string) => {
      if (passphrase !== GOOD) throw new WrongPassphraseError();
      calls.push('unlock');
    },
  } as unknown as GroupManager;
  renderWith(await testServices(), <SealKeyBackup group={{ id: 'g', role: 'owner', visibility: 'owner-only', ...view } as GroupView} groups={groups} />);
  return calls;
}

const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const press = (name: string) => act(async () => void fireEvent.click(screen.getByRole('button', { name })));

describe('SealKeyBackup', () => {
  afterEach(cleanup);

  it.each([{ role: 'member' as const }, { visibility: 'members' as const }])('shows nothing where there is no key to back up: %o', async (view) => {
    await show(view);

    expect(screen.queryByText(/key/i)).toBeNull();
  });

  it.each([
    { name: 'too short', first: 'short', second: 'short', says: 'A passphrase has at least 12 characters.' },
    { name: 'typed differently', first: GOOD, second: 'four quiet green lights', says: 'The two passphrases are not the same.' },
  ])('refuses a passphrase that is $name', async ({ first, second, says }) => {
    const calls = await show({});

    type('Passphrase', first);
    type('Passphrase again', second);
    await press('Back up with this passphrase');

    expect(screen.getByRole('alert').textContent).toBe(says);
    expect(calls).toEqual([]);
  });

  it('backs the key up and clears the fields', async () => {
    const calls = await show({});

    type('Passphrase', GOOD);
    type('Passphrase again', GOOD);
    await press('Back up with this passphrase');

    expect(calls).toEqual([`backup ${GOOD}`]);
    expect(screen.getByLabelText<HTMLInputElement>('Passphrase').value).toBe('');
  });

  it('asks for the passphrase on another device, and says when it is wrong', async () => {
    const calls = await show({ sealKeyLost: true, sealKeyBackedUp: true });

    type('Passphrase', 'something else');
    await press('Open');
    expect(screen.getByText("That passphrase does not open this group's key.")).toBeTruthy();
    type('Passphrase', GOOD);
    await press('Open');

    expect(calls).toEqual(['unlock']);
  });
});
