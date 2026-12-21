// @vitest-environment happy-dom
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { Icon, type IconName } from '../../src/views/Icon';

describe('Icon', () => {
  afterEach(cleanup);

  it.each<IconName>(['calendar', 'trash', 'gear', 'userPlus', 'bell', 'link', 'copy', 'leave', 'edit', 'plus', 'check', 'close'])('draws the %s icon hidden from screen readers', (name) => {
    const { container } = render(<Icon name={name} />);

    const svg = container.querySelector('svg');
    expect(svg?.getAttribute('aria-hidden')).toBe('true');
    expect(svg?.childElementCount).toBeGreaterThan(0);
  });
});
