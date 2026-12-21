// @vitest-environment happy-dom
import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { deviceLocale } from '../src/deviceLanguage';
import { TourDialog } from '../src/TourDialog';
import { renderWith, testServices } from './services';

describe('TourDialog language buttons', () => {
  beforeEach(() => {
    HTMLDialogElement.prototype.showModal = function showModal() {
      this.setAttribute('open', '');
    };
  });
  afterEach(cleanup);

  it('lets a first-time visitor change the language from the tour, and the screens follow', async () => {
    const services = await testServices();
    renderWith(services, <TourDialog onClose={() => undefined} />);
    const image = () => document.querySelector('dialog img')?.getAttribute('src');
    expect(image()).toBe('./tour/en/1.webp');

    await act(async () => void fireEvent.click(screen.getByRole('button', { name: 'עברית', hidden: true })));

    expect(deviceLocale(services.repo)).toBe('he');
    expect(image()).toBe('./tour/he/1.webp');
    expect(screen.getByRole('button', { name: 'עברית', hidden: true }).getAttribute('aria-pressed')).toBe('true');
  });

  it('offers all three languages by their own names', async () => {
    renderWith(await testServices(), <TourDialog onClose={() => undefined} />);

    const names = screen.getAllByRole('button', { hidden: true }).filter((b) => b.hasAttribute('lang')).map((b) => b.textContent);

    expect(names).toEqual(['English', 'עברית', 'Français']);
  });
});
