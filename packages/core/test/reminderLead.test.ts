import { describe, expect, it } from 'vitest';
import { momentBefore, reminderLeadSchema } from '../src';

describe('momentBefore', () => {
  it.each([
    [1, 'minutes', new Date(2027, 2, 31, 19, 29)],
    [2, 'hours', new Date(2027, 2, 31, 17, 30)],
    [1, 'days', new Date(2027, 2, 30, 19, 30)],
    [1, 'weeks', new Date(2027, 2, 24, 19, 30)],
    [1, 'months', new Date(2027, 1, 28, 19, 30)],
    [12, 'months', new Date(2026, 2, 31, 19, 30)],
  ] as const)('%i %s before 31 March 19:30', (amount, unit, expected) => {
    expect(momentBefore(new Date(2027, 2, 31, 19, 30).getTime(), { amount, unit })).toEqual(expected);
  });
});

describe('reminderLeadSchema', () => {
  it.each([
    [{ amount: 1, unit: 'minutes' }, true],
    [{ amount: 12, unit: 'months' }, true],
    [{ amount: 13, unit: 'months' }, false],
    [{ amount: -1, unit: 'days' }, false],
    [{ amount: 1.5, unit: 'hours' }, false],
    [{ amount: 1, unit: 'years' }, false],
    [15, false],
  ])('%o is a lead: %s', (value, valid) => {
    expect(reminderLeadSchema.safeParse(value).success).toBe(valid);
  });
});
