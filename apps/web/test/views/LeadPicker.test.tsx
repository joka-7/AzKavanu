// @vitest-environment happy-dom
import { LEAD_UNITS } from '@kavanu/core';
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LeadPicker } from '../../src/views/LeadPicker';
import { renderWith, testServices } from '../services';

describe('LeadPicker', () => {
  afterEach(cleanup);

  it('reports none, the start, and any number of any unit', async () => {
    const onChange = vi.fn();
    renderWith(await testServices(), <LeadPicker label="When" noneLabel="Never" units={LEAD_UNITS} initial={null} onChange={onChange} />);
    const mode = screen.getByRole('combobox', { name: 'When' });

    fireEvent.change(mode, { target: { value: 'start' } });
    expect(onChange).toHaveBeenLastCalledWith({ amount: 0, unit: 'minutes' });
    fireEvent.change(mode, { target: { value: 'before' } });
    fireEvent.change(screen.getByRole('spinbutton'), { target: { value: '1' } });
    fireEvent.change(screen.getByRole('combobox', { name: 'Unit of time' }), { target: { value: 'months' } });
    expect(onChange).toHaveBeenLastCalledWith({ amount: 1, unit: 'months' });
    fireEvent.change(mode, { target: { value: 'none' } });
    expect(onChange).toHaveBeenLastCalledWith(null);
  });

  it.each(['', '0', '13'])('says what is allowed and reports nothing for "%s" months', async (typed) => {
    const onChange = vi.fn();
    renderWith(await testServices(), <LeadPicker label="When" units={LEAD_UNITS} initial={{ amount: 2, unit: 'months' }} onChange={onChange} />);
    fireEvent.change(screen.getByRole('spinbutton'), { target: { value: typed } });
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByRole('alert').textContent).toBe('Enter a number from 1 to 12.');
  });
});
