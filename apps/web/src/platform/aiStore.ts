/**
 * Where the AI keys and choices are kept on this device, and the error for when no model answers.
 * Apart from `ai.ts`, so that code which runs at startup does not load the AI library.
 */
import { prefs } from './prefs';

export const AI_CONFIG_KEY = 'azk.ai';
export const AI_CHAT_KEY = 'azk.aiChat';

/** Forgets the keys and choices kept on this device. */
export function clearAi(): void {
  prefs.remove(AI_CONFIG_KEY);
  prefs.remove(AI_CHAT_KEY);
}

/** Every model the person set up was asked and none answered. */
export class AiUnavailableError extends Error {
  constructor() {
    // The providers' own messages can quote part of a key, so they are not passed on.
    super('No AI model answered');
    this.name = 'AiUnavailableError';
  }
}
