import { describe, expect, it } from 'vitest';
import { minutesBefore, minutesBetween } from '../src/reminderLead';

describe('minutesBefore', () => {
  it.each([
    ['20:00', 0, '20:00'],
    ['20:00', 15, '19:45'],
    ['09:05', 10, '08:55'],
    ['00:20', 30, '00:00'],
  ])('%s less %i minutes is %s, never the day before', (start, lead, expected) => {
    expect(minutesBefore(start, lead)).toBe(expected);
  });
});

describe('minutesBetween', () => {
  it.each([
    ['19:45', '20:00', 15],
    ['20:00', '20:00', 0],
    ['20:30', '20:00', 0],
  ])('%s is %s less %i minutes', (earlier, start, expected) => {
    expect(minutesBetween(earlier, start)).toBe(expected);
  });
});
