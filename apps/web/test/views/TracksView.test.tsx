// @vitest-environment happy-dom
import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { TracksView } from '../../src/views/TracksView';
import { renderWith, testServices } from '../services';

async function openNewTrackForm() {
  const services = await testServices();
  renderWith(services, <TracksView />);
  fireEvent.click(screen.getByRole('button', { name: 'New track' }));
  fireEvent.click(screen.getByRole('button', { name: /Something else/ }));
  return services;
}

const submit = () => act(async () => void fireEvent.submit(document.querySelector('form') as HTMLFormElement));

describe('TracksView', () => {
  afterEach(cleanup);

  it.each([
    ['no title', '', 'Give the track a title.'],
    ['only spaces', '   ', 'Give the track a title.'],
  ])('asks for a title instead of saving a track with %s', async (_name, title, message) => {
    const { repo } = await openNewTrackForm();
    fireEvent.change(screen.getByRole('textbox', { name: 'Title' }), { target: { value: title } });
    await submit();
    expect(screen.getByText(message)).toBeTruthy();
    expect(repo.tracks()).toHaveLength(0);
  });

  it('saves a track with a title and lists it', async () => {
    const { repo } = await openNewTrackForm();
    fireEvent.change(screen.getByRole('textbox', { name: 'Title' }), { target: { value: 'Psalms' } });
    await submit();
    expect(repo.tracks().map((t) => t.title)).toEqual(['Psalms']);
    expect(screen.getByText('Psalms')).toBeTruthy();
  });
});
