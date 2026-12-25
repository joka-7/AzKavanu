// @vitest-environment happy-dom
import { PROVIDERS } from 'modeldispatcher-browser-agent';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { aiChats, askAi, isAiReady, loadAiChat, loadAiConfig, saveAiChat, saveAiConfig } from '../../src/platform/ai';
import { AiUnavailableError, clearAi } from '../../src/platform/aiStore';
import vercel from '../../vercel.json';

const KEY = 'test-key';
const use = (...providers: ('openai' | 'groq' | 'gemini')[]) =>
  saveAiConfig({ providers: providers.map((provider) => ({ provider, model: PROVIDERS[provider].defaultModel, apiKeys: [KEY] })), ollamaUrl: '' });
const answer = (content: string) => new Response(JSON.stringify({ choices: [{ message: { content }, finish_reason: 'stop' }] }));

afterEach(() => {
  vi.unstubAllGlobals();
  clearAi();
});

describe('askAi', () => {
  it('sends the request straight to the company whose key was entered, and to nobody else', async () => {
    use('openai');
    const fetch = vi.fn(async (_url: string, _init: RequestInit) => answer('hello'));
    vi.stubGlobal('fetch', fetch);

    expect(await askAi('My wish', new AbortController().signal)).toBe('hello');

    expect(fetch.mock.calls.map(([url]) => new URL(url).origin)).toEqual(['https://api.openai.com']);
    expect(fetch.mock.calls[0]![1].body).toContain('My wish');
  });

  it('asks the next company when the first refuses', async () => {
    use('openai', 'groq');
    vi.stubGlobal('fetch', async (url: string) => (new URL(url).origin === 'https://api.openai.com' ? new Response('{}', { status: 401 }) : answer('from groq')));

    expect(await askAi('x', new AbortController().signal)).toBe('from groq');
  });

  it('reports that none answered without passing on what a company said, which can quote the key', async () => {
    use('openai');
    vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ error: { message: `Incorrect API key: ${KEY}` } }), { status: 401 }));

    const err = await askAi('x', new AbortController().signal).catch((e: unknown) => e);

    expect(err).toBeInstanceOf(AiUnavailableError);
    expect(JSON.stringify([String(err), (err as Error).cause])).not.toContain(KEY);
  });
});

describe('what is kept on the device', () => {
  it('is empty at first, holds a key and a chat app once chosen, and is empty again after clearing', () => {
    expect(isAiReady(loadAiConfig())).toBe(false);
    use('gemini');
    saveAiChat('claude');
    expect(isAiReady(loadAiConfig())).toBe(true);
    expect(aiChats(loadAiChat()).map((c) => c.id)).toEqual(['claude', 'chatgpt', 'geminiApp']);

    clearAi();

    expect(isAiReady(loadAiConfig())).toBe(false);
    expect(loadAiChat()).toBeNull();
    expect(Array.from({ length: localStorage.length }, (_, i) => localStorage.getItem(localStorage.key(i)!)).join()).not.toContain(KEY);
  });
});

describe('the site’s security policy', () => {
  // The browser blocks a company that is missing here, and the person would only see that the AI did not answer.
  const ORIGINS: Record<keyof typeof PROVIDERS, string> = {
    gemini: 'https://generativelanguage.googleapis.com',
    openai: 'https://api.openai.com',
    anthropic: 'https://api.anthropic.com',
    groq: 'https://api.groq.com',
    ollama: 'http://localhost:11434',
  };

  it.each(Object.entries(ORIGINS))('lets the page reach %s', (_provider, origin) => {
    const policy = vercel.headers[0]!.headers.find((h) => h.key === 'Content-Security-Policy')!.value;
    expect(policy.split('; ').find((d) => d.startsWith('connect-src'))!.split(' ')).toContain(origin);
  });
});
