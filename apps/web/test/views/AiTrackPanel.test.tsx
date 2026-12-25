// @vitest-environment happy-dom
import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { saveAiConfig } from '../../src/platform/ai';
import { clearAi } from '../../src/platform/aiStore';
import { TracksView } from '../../src/views/TracksView';
import { renderWith, testServices } from '../services';

const PLAN = JSON.stringify({
  title: 'Python',
  study: { kind: 'steps', steps: [{ title: 'Variables', url: 'https://docs.python.org/3/' }, { title: 'Loops', url: 'https://example.com/loops' }] },
  when: { type: 'perWeek', times: 3 },
  minutes: 30,
});

const click = (name: string | RegExp) => act(async () => void fireEvent.click(screen.getByRole('button', { name })));
const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
/** Taps a link without letting the test leave for the site. */
const follow = (link: HTMLElement) => {
  link.addEventListener('click', (e) => e.preventDefault());
  return act(async () => void fireEvent.click(link));
};
const WISH = 'What do you want to study, when and for how long?';

async function openPanel() {
  const services = await testServices();
  renderWith(services, <TracksView />);
  await click('New track');
  await click('Create a track with AI');
  return services;
}

const useKey = () => saveAiConfig({ providers: [{ provider: 'openai', model: 'gpt', apiKeys: ['k'] }], ollamaUrl: '' });
const modelSays = (content: string) =>
  vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ choices: [{ message: { content }, finish_reason: 'stop' }] })));

describe('AiTrackPanel', () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    clearAi();
  });

  it('shows the track the model made for review, and saves it with its links only when the person says so', async () => {
    useKey();
    modelSays(PLAN);
    const { repo } = await openPanel();
    type(WISH, 'Python, 3 times a week');

    await click('Create a track');

    expect(screen.getByText(/nothing is saved yet/)).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Open the link of step 1' }).getAttribute('href')).toBe('https://docs.python.org/3/');
    expect(repo.tracks()).toHaveLength(0);

    type('Link of step 2', '');
    await click('Save');

    expect(repo.tracks()[0]).toMatchObject({
      title: 'Python',
      steps: [{ title: 'Variables', url: 'https://docs.python.org/3/' }, { title: 'Loops' }],
      schedule: { totalUnits: 2, recurrence: { type: 'flexible', times: 3, per: 'week' } },
      sessionMinutes: 30,
    });
    expect(repo.tracks()[0]!.steps![1]).not.toHaveProperty('url');
    expect(screen.getByText(/^2 steps · /)).toBeTruthy();
  });

  it('saves one session fewer when a step is removed', async () => {
    useKey();
    modelSays(PLAN);
    const { repo } = await openPanel();
    type(WISH, 'Python');
    await click('Create a track');

    await click('Remove step 1');
    await click('Save');

    expect(repo.tracks()[0]).toMatchObject({ steps: [{ title: 'Loops' }], schedule: { totalUnits: 1 } });
  });

  it.each([
    ['an answer that is no track', () => modelSays('Sorry!'), /No track could be made/],
    ['a company that refuses', () => vi.stubGlobal('fetch', async () => new Response('{}', { status: 401 })), /The AI did not answer/],
  ])('keeps what was typed and says what went wrong after %s', async (_name, arrange, message) => {
    useKey();
    arrange();
    await openPanel();
    type(WISH, 'Python');

    await click('Create a track');

    expect(screen.getByRole('alert').textContent).toMatch(message);
    expect(screen.getByLabelText<HTMLTextAreaElement>(WISH).value).toBe('Python');
  });

  it('without a key, copies the request for a chat app and reads the answer that is pasted back', async () => {
    const writeText = vi.fn(async (_text: string) => undefined);
    vi.spyOn(navigator, 'clipboard', 'get').mockReturnValue({ writeText } as unknown as Clipboard);
    await openPanel();
    expect(screen.queryByRole('link', { name: 'ChatGPT' })).toBeNull();
    type(WISH, 'Python for beginners');

    const chat = screen.getByRole('link', { name: 'ChatGPT' });
    await follow(chat);

    expect(writeText.mock.calls[0]![0]).toContain('Python for beginners');
    expect(chat.getAttribute('href')).toBe('https://chatgpt.com/');

    type('Paste the answer here', `Here you go:\n\`\`\`json\n${PLAN}\n\`\`\``);
    await click('Show the track');
    expect(screen.getByLabelText<HTMLInputElement>('Name of step 2').value).toBe('Loops');
  });

  it('shows the request to copy by hand when the clipboard is blocked', async () => {
    const writeText = async () => Promise.reject(new Error('blocked'));
    vi.spyOn(navigator, 'clipboard', 'get').mockReturnValue({ writeText } as unknown as Clipboard);
    await openPanel();
    type(WISH, 'Python');

    await follow(screen.getByRole('link', { name: 'Claude' }));

    expect(screen.getByLabelText<HTMLTextAreaElement>('The request for the AI').value).toContain('Python');
  });

  it('stops waiting when the person cancels', async () => {
    useKey();
    let signal: AbortSignal | undefined;
    vi.stubGlobal('fetch', (_url: string, init: RequestInit) => {
      signal = init.signal ?? undefined;
      return new Promise((_resolve, reject) => signal?.addEventListener('abort', () => reject(new DOMException('', 'AbortError'))));
    });
    await openPanel();
    type(WISH, 'Python');
    await click('Create a track');

    const cancels = screen.getAllByRole('button', { name: 'Cancel' });
    await act(async () => void fireEvent.click(cancels.at(-1)!));

    expect(signal?.aborted).toBe(true);
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Create a track' }).disabled).toBe(false);
  });
});
