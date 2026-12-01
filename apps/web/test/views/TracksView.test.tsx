// @vitest-environment happy-dom
import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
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
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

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

  it('shows a track\'s note on its card in the list', async () => {
    const { repo } = await openNewTrackForm();
    fireEvent.change(screen.getByRole('textbox', { name: 'Title' }), { target: { value: 'Psalms' } });
    fireEvent.change(screen.getByRole('textbox', { name: 'Notes (optional)' }), { target: { value: 'One chapter before work' } });
    await submit();
    expect(repo.tracks()[0]!.notes).toBe('One chapter before work');
    expect(screen.getByText('One chapter before work')).toBeTruthy();
  });

  it('offers to undo a deleted track, and brings it back with one tap', async () => {
    vi.stubGlobal('confirm', vi.fn(() => true));
    const { repo } = await openNewTrackForm();
    fireEvent.change(screen.getByRole('textbox', { name: 'Title' }), { target: { value: 'Psalms' } });
    await submit();
    fireEvent.click(screen.getByRole('button', { name: 'Edit: Psalms' }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    await act(async () => {});
    expect(repo.tracks()).toEqual([]);
    expect(screen.getByText('Deleted "Psalms".')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    await act(async () => {});

    expect(repo.tracks().map((t) => t.title)).toEqual(['Psalms']);
    expect(screen.queryByText('Deleted "Psalms".')).toBeNull();
  });

  it('saves a track with a title and lists it', async () => {
    const { repo } = await openNewTrackForm();
    fireEvent.change(screen.getByRole('textbox', { name: 'Title' }), { target: { value: 'Psalms' } });
    await submit();
    expect(repo.tracks().map((t) => t.title)).toEqual(['Psalms']);
    expect(screen.getByText('Psalms')).toBeTruthy();
  });

  it('asks before deleting a track, and says nothing about groups when it has none', async () => {
    const { repo } = await openNewTrackForm();
    fireEvent.change(screen.getByRole('textbox', { name: 'Title' }), { target: { value: 'Psalms' } });
    await submit();
    const confirm = vi.fn(() => true);
    vi.stubGlobal('confirm', confirm);
    fireEvent.click(screen.getByRole('button', { name: /Edit: Psalms/ }));
    await act(async () => void fireEvent.click(screen.getByRole('button', { name: 'Delete' })));
    expect(confirm).toHaveBeenCalledWith(expect.stringMatching(/^Delete this track\? Its history/));
    expect(repo.tracks()).toHaveLength(0);
  });
});
