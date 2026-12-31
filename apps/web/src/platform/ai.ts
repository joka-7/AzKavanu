/**
 * The person's own AI models, reached straight from this device with their own key. Keys live in this
 * browser's `localStorage` only: they are not part of the synced data or of an export, and never logged.
 */
import {
  applyModelReplacement,
  complete,
  EXTERNAL_CHAT_PROVIDERS,
  isConfigReady,
  loadConfig,
  loadExternalChatFavorite,
  saveConfig,
  saveExternalChatFavorite,
  type AgentConfig,
  type ExternalChatProviderId,
  type ExternalChatProviderInfo,
} from 'modeldispatcher-browser-agent';
import { AI_CHAT_KEY, AI_CONFIG_KEY, AiUnavailableError } from './aiStore';
import { prefs } from './prefs';

const CONFIG_KEYS = { config: AI_CONFIG_KEY };
const storage = {
  getItem: (key: string) => prefs.get(key),
  setItem: (key: string, value: string) => prefs.set(key, value),
  removeItem: (key: string) => prefs.remove(key),
};

/** Room for a plan of a few dozen steps, the thinking of a reasoning model included. */
const MAX_REPLY_TOKENS = 16_000;
/** Groq's free plan counts the whole allowance against its limit per minute. */
const MAX_REPLY_TOKENS_WITH_GROQ = 4_096;

export type AiConfig = AgentConfig;
export type AiChatId = ExternalChatProviderId;

export const loadAiConfig = (): AiConfig => loadConfig(storage, CONFIG_KEYS);
export const saveAiConfig = (config: AiConfig): void => saveConfig(config, storage, CONFIG_KEYS);
export const isAiReady = (config: AiConfig): boolean => isConfigReady(config);
/** How many saved keys there are; a model on the person's own computer needs none and counts as one. */
export const aiKeyCount = (config: AiConfig): number => config.providers.reduce((sum, p) => sum + (p.provider === 'ollama' ? 1 : p.apiKeys.length), 0);
export const loadAiChat = (): AiChatId | null => loadExternalChatFavorite(storage, AI_CHAT_KEY);
export const saveAiChat = (id: AiChatId | null): void => saveExternalChatFavorite(id, storage, AI_CHAT_KEY);

/**
 * The chat apps to offer for a request copied by hand, the preferred one first. Left out are Google's AI Mode,
 * which takes a question only in its address, and Groq, whose page is not a chat.
 */
export function aiChats(preferred: AiChatId | null): ExternalChatProviderInfo[] {
  const { chatgpt, claude, geminiApp } = EXTERNAL_CHAT_PROVIDERS;
  return [chatgpt, claude, geminiApp].sort((a, b) => Number(b.id === preferred) - Number(a.id === preferred));
}

/** Sends `prompt` to the first of the person's models that answers. */
export async function askAi(prompt: string, signal: AbortSignal): Promise<string> {
  const config = loadAiConfig();
  const hasGroq = config.providers.some((p) => p.provider === 'groq' && p.apiKeys.length > 0);
  try {
    return await complete(config, prompt, {
      jsonMode: true,
      maxTokens: hasGroq ? MAX_REPLY_TOKENS_WITH_GROQ : MAX_REPLY_TOKENS,
      signal,
      onModelReplaced: (replacement) => saveAiConfig(applyModelReplacement(loadAiConfig(), replacement)),
    });
  } catch {
    signal.throwIfAborted();
    throw new AiUnavailableError();
  }
}
