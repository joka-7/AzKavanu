// @vitest-environment happy-dom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { Linkified } from '../../src/views/Linkified';

describe('Linkified', () => {
  afterEach(cleanup);

  it.each([
    { name: 'plain text has no link', text: 'Study together', links: [] },
    { name: 'a web address becomes a link and the words around it stay', text: 'Call https://meet.google.com/abc-defg now', links: ['https://meet.google.com/abc-defg'] },
    { name: 'two addresses become two links', text: 'https://a.example/x and http://b.example/y', links: ['https://a.example/x', 'http://b.example/y'] },
    { name: 'a javascript address stays text', text: 'javascript:alert(1)', links: [] },
  ])('$name', ({ text, links }) => {
    render(<Linkified text={text} />);

    expect(screen.queryAllByRole('link').map((a) => a.getAttribute('href'))).toEqual(links);
    expect(document.body.textContent).toBe(text);
  });

  it('opens a link in a new tab without handing over the opener', () => {
    render(<Linkified text="https://meet.google.com/abc" />);

    const a = screen.getByRole('link');
    expect(a.getAttribute('target')).toBe('_blank');
    expect(a.getAttribute('rel')).toBe('noopener noreferrer');
  });
});
