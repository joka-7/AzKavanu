// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';
import { chosenTheme, darkCondition, setTheme } from '../src/theme';

afterEach(() => setTheme('device'));

describe('darkCondition', () => {
  const written = '(prefers-color-scheme: dark)';
  it.each([
    ['dark', 'all'],
    ['light', 'not all'],
    ['device', written],
  ] as const)('for %s is %s', (theme, expected) => {
    expect(darkCondition(theme, written)).toBe(expected);
  });
});

describe('setTheme', () => {
  it('remembers a choice and tells the browser, and forgets it for the device\'s own', () => {
    expect(chosenTheme()).toBe('device');
    setTheme('dark');
    expect([chosenTheme(), document.documentElement.style.colorScheme]).toEqual(['dark', 'dark']);
    setTheme('device');
    expect([chosenTheme(), document.documentElement.style.colorScheme]).toEqual(['device', '']);
  });
});
