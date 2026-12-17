// @vitest-environment happy-dom
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { TimeField } from '../../src/views/TimeField';
import { renderWith, testServices } from '../services';

function Harness({ initial }: { initial: string }) {
  const [value, setValue] = useState(initial);
  return (
    <>
      <TimeField label="Start" value={value} onChange={setValue} />
      <output>{value}</output>
    </>
  );
}

async function show(initial: string) {
  renderWith(await testServices(), <Harness initial={initial} />);
}
const hours = () => screen.getByLabelText<HTMLInputElement>('Start, hour');
const minutes = () => screen.getByLabelText<HTMLInputElement>('Start, minute');
const value = () => screen.getByRole('status').textContent;

describe('TimeField', () => {
  afterEach(cleanup);

  it('shows an afternoon time on the 24-hour clock, not as pm', async () => {
    await show('19:00');
    expect(hours().value).toBe('19');
    expect(minutes().value).toBe('00');
  });

  it.each([
    { name: 'the hour', initial: '19:30', type: () => fireEvent.change(hours(), { target: { value: '07' } }), expected: '07:30' },
    { name: 'the minutes', initial: '19:00', type: () => fireEvent.change(minutes(), { target: { value: '45' } }), expected: '19:45' },
    { name: 'a one-digit hour, padded', initial: '19:00', type: () => fireEvent.change(hours(), { target: { value: '7' } }), expected: '07:00' },
    { name: 'an hour past 23, held at 23', initial: '19:00', type: () => fireEvent.change(hours(), { target: { value: '45' } }), expected: '23:00' },
    { name: 'minutes past 59, held at 59', initial: '19:00', type: () => fireEvent.change(minutes(), { target: { value: '90' } }), expected: '19:59' },
    { name: 'letters, ignored', initial: '19:00', type: () => fireEvent.change(hours(), { target: { value: 'ab' } }), expected: '19:00' },
  ])('types $name and keeps the other part', async ({ initial, type, expected }) => {
    await show(initial);
    type();
    expect(value()).toBe(expected);
  });

  it('lets the minute be typed as one digit without jumping while typing', async () => {
    await show('19:00');
    fireEvent.change(minutes(), { target: { value: '5' } });
    expect(minutes().value).toBe('5');
    expect(value()).toBe('19:05');
    fireEvent.blur(minutes());
    expect(minutes().value).toBe('05');
  });

  it('takes the time picked on the phone\'s own clock', async () => {
    await show('19:00');
    const native = document.querySelector<HTMLInputElement>('input[type="time"]');
    expect(native).not.toBeNull();
    if (native) fireEvent.change(native, { target: { value: '21:15' } });
    expect(value()).toBe('21:15');
  });

  it('has a button for the phone\'s clock', async () => {
    await show('19:00');
    expect(screen.getByRole('button', { name: 'Start, open the clock' })).toBeTruthy();
  });
});
