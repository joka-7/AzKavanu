// @vitest-environment happy-dom
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { TimeField } from '../../src/views/TimeField';
import { renderWith, testServices } from '../services';

function Harness({ initial, optional }: { initial: string; optional?: boolean }) {
  const [value, setValue] = useState(initial);
  return (
    <>
      <TimeField label="Start" value={value} onChange={setValue} {...(optional ? { optional: true } : {})} />
      <output>{value}</output>
    </>
  );
}

async function show(initial: string, optional?: boolean) {
  renderWith(await testServices(), <Harness initial={initial} {...(optional ? { optional } : {})} />);
}
const hours = () => screen.getByLabelText<HTMLSelectElement>('Start, hour');
const minutes = () => screen.getByLabelText<HTMLSelectElement>('Start, minute');

describe('TimeField', () => {
  afterEach(cleanup);

  it('shows an afternoon time on the 24-hour clock, not as pm', async () => {
    await show('19:00');
    expect(hours().value).toBe('19');
    expect(minutes().value).toBe('00');
    expect(Array.from(hours().options).map((o) => o.textContent)).toEqual(Array.from({ length: 24 }, (_, h) => String(h).padStart(2, '0')));
  });

  it.each([
    { name: 'the hour', pick: () => fireEvent.change(hours(), { target: { value: '07' } }), expected: '07:30' },
    { name: 'the minutes', pick: () => fireEvent.change(minutes(), { target: { value: '45' } }), expected: '19:45' },
  ])('changes $name and keeps the other part', async ({ pick, expected }) => {
    await show(expected === '07:30' ? '19:30' : '19:00');
    pick();
    expect(screen.getByRole('status').textContent).toBe(expected);
  });

  it('keeps a minute that is not a multiple of five, so a loaded time is never altered', async () => {
    await show('19:07');
    expect(minutes().value).toBe('07');
  });

  it('lets an optional time be empty, and fills the other part when one is chosen', async () => {
    await show('', true);
    expect(hours().value).toBe('');
    fireEvent.change(hours(), { target: { value: '20' } });
    expect(screen.getByRole('status').textContent).toBe('20:00');
  });
});
